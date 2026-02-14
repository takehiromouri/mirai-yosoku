import { existsSync, readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import {
  authHeader,
  completeOnboarding,
  createHarness,
  createMarket,
  executeTrade,
  idempotencyKey,
  loginAdmin,
  quoteTrade,
  signInUser,
  verifyPhone
} from '../helpers/harness.js';
import { drainWorkerJobsForEngine } from '../helpers/run-worker-jobs.js';

const onboardingBody = {
  display_name: 'E2Eユーザー',
  gender: 'no_answer',
  birth_date: '1995-01-01'
};

describe('AC-01/03/04/12/13 user critical journey', () => {
  it('completes onboarding, phone gate, trade flow, history segmentation, and my-page fetch', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const base = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => base);
    const market = await createMarket(client, admin.accessToken, {
      close_at: new Date(base.getTime() + 60 * 1000).toISOString(),
      resolution_date: new Date(base.getTime() + 120 * 1000).toISOString()
    });
    const option = market.options[0].option_id;

    const user = await signInUser(client, 'e2e-user-1');
    const onboarding = await completeOnboarding(client, user.accessToken, onboardingBody, 'e2e-device-1');
    expect(onboarding.body.initial_grant.applied).toBe(true);

    const blocked = await executeTrade(client, user.accessToken, {
      option_id: option,
      side: 'buy',
      shares: 1
    });
    expect(blocked.status).toBe(400);
    expect(blocked.body.error.code).toBe('PHONE_NOT_VERIFIED');

    await verifyPhone(client, user.accessToken);
    const quote = await quoteTrade(client, user.accessToken, option, 'buy', 5);
    const trade = await executeTrade(client, user.accessToken, {
      option_id: option,
      side: 'buy',
      shares: 5,
      max_cost_points: quote.body.quote.cost_points + 10
    });
    expect(trade.status).toBe(200);

    const participating = await client
      .get('/api/positions/participating')
      .set('Authorization', authHeader(user.accessToken));
    expect(participating.status).toBe(200);
    expect(participating.body.items.length).toBeGreaterThan(0);

    engine.setNowProvider(() => new Date(base.getTime() + 70 * 1000));
    engine.closeDueMarkets();
    engine.setNowProvider(() => new Date(base.getTime() + 190 * 1000));
    const resolved = await client
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: option,
        resolution_note: 'done',
        reason: 'official',
        evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'resolved result' }]
      });
    expect(resolved.status).toBe(200);
    await drainWorkerJobsForEngine(engine);

    const results = await client.get('/api/positions/results').set('Authorization', authHeader(user.accessToken));
    expect(results.status).toBe(200);
    expect(results.body.items.length).toBeGreaterThan(0);

    const me = await client.get('/api/users/me').set('Authorization', authHeader(user.accessToken));
    expect(me.status).toBe(200);
    expect(me.body).toHaveProperty('rank_summary.monthly');
  });
});

describe('AC-08/14 admin operations and RBAC', () => {
  it('supports candidate review lifecycle and enforces role permissions', async () => {
    const { client, engine } = createHarness();
    const marketAdmin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const supportAdmin = await loginAdmin(client, 'support@example.com', 'support-pass');

    const candidate = engine.ingestCandidate({
      sourceId: 'source:nhk:top',
      title: 'Candidate title',
      url: 'https://news.web.nhk/newsweb/na/na-k10015052001000',
      publishedAt: new Date().toISOString(),
      summary: 'Candidate summary',
      category: 'sports'
    });

    const start = await client
      .post(`/api/admin/candidates/${candidate.id}/start-review`)
      .set('Authorization', authHeader(marketAdmin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({});
    expect(start.status).toBe(200);

    const approve = await client
      .post(`/api/admin/candidates/${candidate.id}/approve`)
      .set('Authorization', authHeader(marketAdmin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({});
    expect(approve.status).toBe(200);

    const convert = await client
      .post(`/api/admin/candidates/${candidate.id}/convert`)
      .set('Authorization', authHeader(marketAdmin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({ status: 'draft' });
    expect(convert.status).toBe(200);
    expect(convert.body).toHaveProperty('market_id');

    const denied = await client
      .post('/api/admin/markets')
      .set('Authorization', authHeader(supportAdmin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        title: 'denied market',
        description: 'denied',
        category: 'sports',
        options: [{ label: 'A', display_order: 1 }, { label: 'B', display_order: 2 }],
        close_at: new Date(Date.now() + 60 * 60 * 1000).toISOString(),
        resolution_date: new Date(Date.now() + 2 * 60 * 60 * 1000).toISOString(),
        resolution_criteria: 'official',
        resolution_source_hint: 'https://example.com',
        status: 'draft'
      });
    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('UNAUTHORIZED');
  });
});

describe('AC-09/10 and AC-15 operational readiness checks', () => {
  it('supports void/correct admin paths and runbook artifacts', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const userA = await signInUser(client, 'e2e-user-a');
    const userB = await signInUser(client, 'e2e-user-b');
    await completeOnboarding(client, userA.accessToken, onboardingBody, 'e2e-device-a');
    await completeOnboarding(client, userB.accessToken, onboardingBody, 'e2e-device-b');
    await verifyPhone(client, userA.accessToken);
    await verifyPhone(client, userB.accessToken);

    const voidMarket = await createMarket(client, admin.accessToken);
    await executeTrade(client, userA.accessToken, {
      option_id: voidMarket.options[0].option_id,
      side: 'buy',
      shares: 2
    });
    const voided = await client
      .post(`/api/admin/markets/${voidMarket.marketId}/void`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({ reason: 'void test' });
    expect(voided.status).toBe(200);

    const correctionBase = new Date('2026-02-15T00:00:00.000Z');
    engine.setNowProvider(() => correctionBase);
    const correctionMarket = await createMarket(client, admin.accessToken, {
      close_at: new Date(correctionBase.getTime() + 60 * 1000).toISOString(),
      resolution_date: new Date(correctionBase.getTime() + 120 * 1000).toISOString()
    });
    const optionA = correctionMarket.options[0].option_id;
    const optionB = correctionMarket.options[1].option_id;
    await executeTrade(client, userA.accessToken, { option_id: optionA, side: 'buy', shares: 3 });
    await executeTrade(client, userB.accessToken, { option_id: optionB, side: 'buy', shares: 3 });
    engine.setNowProvider(() => new Date(correctionBase.getTime() + 70 * 1000));
    engine.closeDueMarkets();
    engine.setNowProvider(() => new Date(correctionBase.getTime() + 190 * 1000));

    const resolved = await client
      .post(`/api/admin/markets/${correctionMarket.marketId}/resolve`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionA,
        resolution_note: 'initial',
        reason: 'initial',
        evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'initial winner A' }]
      });
    expect(resolved.status).toBe(200);
    await drainWorkerJobsForEngine(engine);

    const corrected = await client
      .post(`/api/admin/markets/${correctionMarket.marketId}/correct`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionB,
        reason: 'correction',
        evidence: [{ source_url: 'https://news.web.nhk/articles/correction', extracted_fact: 'winner changed to B' }]
      });
    expect(corrected.status).toBe(200);
    await drainWorkerJobsForEngine(engine);

    const analyticsEvent = {
      event_id: 'e2e-analytics-1',
      session_id: 'e2e-session',
      screen_id: 'home',
      event_name: 'screen_view_home',
      timestamp_utc: new Date().toISOString(),
      platform: 'ios',
      app_version: '0.1.0',
      auth_state: 'authenticated',
      user_id: userA.userId
    };
    const analytics = await client.post('/api/analytics/events').send({ events: [analyticsEvent] });
    expect(analytics.status).toBe(200);

    const runbookPaths = [
      '/Users/tank/Code/mirai-yosoku/docs/operations/runbook-settlement-incident.md',
      '/Users/tank/Code/mirai-yosoku/docs/operations/runbook-balance-drift.md',
      '/Users/tank/Code/mirai-yosoku/docs/operations/runbook-ingestion-source-failure.md',
      '/Users/tank/Code/mirai-yosoku/docs/operations/runbook-deploy-and-rollback.md'
    ];
    for (const path of runbookPaths) {
      expect(existsSync(path)).toBe(true);
      const content = readFileSync(path, 'utf8');
      expect(content.length).toBeGreaterThan(50);
    }
  });
});
