import { mkdtempSync, rmSync } from 'node:fs';
import path from 'node:path';
import { tmpdir } from 'node:os';
import { afterEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createApiApp } from '../../apps/api/src/app.js';
import { createApiPersistence } from '../../apps/api/src/persistence.js';
import { Phase1Engine } from '../../packages/core/src/engine.js';
import { idempotencyKey } from '../helpers/harness.js';

const teardownPaths = [];

function createPersistentHarness(databasePath) {
  process.env.DATABASE_URL = databasePath;
  const persistence = createApiPersistence();
  const engine = new Phase1Engine({ allowlistStrictMode: false });
  const app = createApiApp(engine, {
    beforeEachRequest: ({ request: req, engine: activeEngine }) => {
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      if (isWrite) {
        persistence.beginWriteTransaction();
      }
      try {
        persistence.hydrateEngine(activeEngine);
      } catch (error) {
        persistence.rollbackWriteTransaction();
        throw error;
      }
    },
    afterEachRequest: ({ request: req, response: res, engine: activeEngine }) => {
      const isWrite = !['GET', 'HEAD', 'OPTIONS'].includes(req.method);
      try {
        if (isWrite) {
          const canCommit = res.writableEnded && res.statusCode < 500;
          if (!canCommit) {
            persistence.rollbackWriteTransaction();
            persistence.hydrateEngine(activeEngine, { force: true });
          } else {
            persistence.persistEngine(activeEngine);
            persistence.commitWriteTransaction();
          }
        }
      } catch {
        persistence.rollbackWriteTransaction();
        persistence.hydrateEngine(activeEngine, { force: true });
      }
      if (activeEngine.config.requestTraceEnabled) {
        persistence.appendRequestTrace(req, res);
      }
    },
    analyticsSink: (events) => {
      persistence.appendAnalyticsEvents(events);
    }
  });
  return { persistence, engine, client: request(app) };
}

afterEach(() => {
  for (const pathToCleanup of teardownPaths.splice(0, teardownPaths.length)) {
    rmSync(pathToCleanup, { recursive: true, force: true });
  }
});

describe('DB-backed runtime persistence', () => {
  it('persists state across runtime restarts and stores request/analytics traces', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'mirai-persist-'));
    teardownPaths.push(tempDir);
    const dbPath = path.join(tempDir, 'phase1.sqlite');

    const first = createPersistentHarness(dbPath);
    const signIn = await first.client
      .post('/api/auth/social')
      .set('Idempotency-Key', idempotencyKey())
      .send({
        provider: 'google',
        provider_token: JSON.stringify({
          provider_user_id: 'persist-user',
          email: 'persist-user@example.com'
        })
      });
    const userId = signIn.body.user.id;
    const accessToken = signIn.body.access_token;

    const onboarding = await first.client
      .post('/api/onboarding/complete')
      .set('Authorization', `Bearer ${accessToken}`)
      .set('Idempotency-Key', idempotencyKey())
      .set('X-Device-Id', 'persist-device')
      .send({
        display_name: 'Persist User',
        gender: 'no_answer',
        birth_date: '1995-01-01'
      });
    expect(onboarding.status).toBe(200);

    const analyticsEvent = {
      event_id: 'persist-event-1',
      session_id: 'persist-session',
      screen_id: 'home',
      event_name: 'screen_view_home',
      timestamp_utc: new Date().toISOString(),
      platform: 'ios',
      app_version: '0.1.0',
      auth_state: 'authenticated',
      user_id: userId
    };
    const analytics = await first.client
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${accessToken}`)
      .send({ events: [analyticsEvent] });
    expect(analytics.status).toBe(200);
    first.persistence.close();

    const second = createPersistentHarness(dbPath);
    const secondSignIn = await second.client
      .post('/api/auth/social')
      .set('Idempotency-Key', idempotencyKey())
      .send({
        provider: 'google',
        provider_token: JSON.stringify({
          provider_user_id: 'persist-user',
          email: 'persist-user@example.com'
        })
      });
    expect(secondSignIn.status).toBe(200);
    expect(secondSignIn.body.user.id).toBe(userId);

    const me = await second.client
      .get('/api/users/me')
      .set('Authorization', `Bearer ${secondSignIn.body.access_token}`);
    expect(me.status).toBe(200);
    expect(me.body.balances.points).toBeGreaterThan(0);

    const traceRows = second.persistence.recentTraces(50);
    expect(traceRows.length).toBeGreaterThan(0);

    const analyticsCount = second.persistence.db
      .prepare('SELECT COUNT(*) AS count FROM analytics_events')
      .get().count;
    expect(Number(analyticsCount)).toBeGreaterThan(0);
    second.persistence.close();
  });

  it('serializes concurrent writers across app instances and preserves both writes', async () => {
    const tempDir = mkdtempSync(path.join(tmpdir(), 'mirai-persist-'));
    teardownPaths.push(tempDir);
    const dbPath = path.join(tempDir, 'phase1.sqlite');

    const left = createPersistentHarness(dbPath);
    const right = createPersistentHarness(dbPath);

    const [leftSignIn, rightSignIn] = await Promise.all([
      left.client
        .post('/api/auth/social')
        .set('Idempotency-Key', idempotencyKey())
        .send({
          provider: 'google',
          provider_token: JSON.stringify({
            provider_user_id: 'concurrent-user-a',
            email: 'concurrent-user-a@example.com'
          })
        }),
      right.client
        .post('/api/auth/social')
        .set('Idempotency-Key', idempotencyKey())
        .send({
          provider: 'google',
          provider_token: JSON.stringify({
            provider_user_id: 'concurrent-user-b',
            email: 'concurrent-user-b@example.com'
          })
        })
    ]);

    expect(leftSignIn.status).toBe(200);
    expect(rightSignIn.status).toBe(200);
    left.persistence.close();
    right.persistence.close();

    const verify = createPersistentHarness(dbPath);
    verify.persistence.hydrateEngine(verify.engine);
    const providerIds = [...verify.engine.state.authProviders.values()].map((row) => row.providerUserId);
    expect(providerIds).toContain('concurrent-user-a');
    expect(providerIds).toContain('concurrent-user-b');
    verify.persistence.close();
  });
});
