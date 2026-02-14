import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp, idempotencyKey } from '../helpers/create-test-app.js';
import {
  completeOnboarding,
  createPublishedMarket,
  executeTrade,
  loginAdmin,
  signInUser,
  tradeQuote,
  verifyPhone
} from '../helpers/flows.js';
import { drainWorkerJobs } from '../helpers/run-worker-jobs.js';

describe('mobile/admin integration and observability', () => {
  let ctx;

  beforeEach(() => {
    ctx = createTestApp();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('history segments load independently and my-page payload is complete', async () => {
    const user = await signInUser(ctx.app, 'history-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'history-device-1');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token, {
      closeAt: new Date(Date.now() + 2_000).toISOString(),
      resolutionDate: new Date(Date.now() + 4_000).toISOString()
    });

    const optionId = market.options[0].option_id;
    const quote = await tradeQuote(ctx.app, user.access_token, optionId, 'buy', 5);
    await executeTrade(ctx.app, user.access_token, optionId, 'buy', 5, quote.body);

    const participating = await request(ctx.app)
      .get('/api/positions/participating')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(participating.status).toBe(200);
    expect(participating.body.items.length).toBeGreaterThan(0);

    ctx.engine.setNowProvider(() => new Date(Date.now() + 5_000));
    ctx.engine.closeDueMarkets();
    ctx.persistence.persistEngine(ctx.engine);

    await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionId,
        resolution_note: 'history resolve',
        reason: 'resolve for history test',
        evidence: [{ source_url: 'https://news.web.nhk/articles/history', extracted_fact: 'resolved' }]
      });
    await drainWorkerJobs(ctx);

    const results = await request(ctx.app)
      .get('/api/positions/results')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(results.status).toBe(200);
    expect(results.body.items.length).toBeGreaterThan(0);

    const me = await request(ctx.app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(me.status).toBe(200);
    expect(typeof me.body.balances.points).toBe('number');
    expect(typeof me.body.rank_summary.daily).toBe('number');
    expect(typeof me.body.phone_verified).toBe('boolean');
  });

  it('zero-point user is blocked from additional buy and analytics events persist', async () => {
    const user = await signInUser(ctx.app, 'zero-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'zero-device-1');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token);

    await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: -500,
        reason: 'drive zero state',
        incident_reference_id: 'INC-ZERO-1'
      });

    const me = await request(ctx.app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(me.status).toBe(200);
    expect(me.body.balances.points).toBe(0);

    const optionId = market.options[0].option_id;
    const quote = await tradeQuote(ctx.app, user.access_token, optionId, 'buy', 5);
    const blocked = await request(ctx.app)
      .post('/api/trades')
      .set('Authorization', `Bearer ${user.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        option_id: optionId,
        side: 'buy',
        shares: 5,
        max_cost_points: quote.body.quote.cost_points + 10
      });

    expect(blocked.status).toBe(400);
    expect(blocked.body.error.code).toBe('INSUFFICIENT_BALANCE');

    const analytics = await request(ctx.app)
      .post('/api/analytics/events')
      .set('Authorization', `Bearer ${user.access_token}`)
      .send({
        events: [
          {
            event_id: crypto.randomUUID(),
            session_id: crypto.randomUUID(),
            screen_id: 'home',
            event_name: 'screen_view_home',
            timestamp_utc: new Date().toISOString(),
            platform: 'ios',
            app_version: '0.1.0',
            auth_state: 'authenticated',
            user_id: user.user.id
          }
        ]
      });

    expect(analytics.status).toBe(200);

    const analyticsRows = ctx.persistence.db
      .prepare('SELECT COUNT(*) AS count FROM analytics_events')
      .get();

    expect(Number(analyticsRows.count)).toBeGreaterThan(0);
  });

  it('request traces are recorded for runbook evidence', async () => {
    await request(ctx.app).get('/api/markets');
    await request(ctx.app).get('/api/markets');

    const traces = ctx.persistence.recentTraces(10);
    expect(traces.length).toBeGreaterThan(0);
    expect(traces[0].method).toBeDefined();
    expect(traces[0].status_code).toBeDefined();
  });
});
