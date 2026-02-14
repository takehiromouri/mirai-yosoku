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

describe('end-to-end journeys', () => {
  let ctx;

  beforeEach(() => {
    ctx = createTestApp();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('AC-01 + AC-04 user onboarding to trade journey', async () => {
    const user = await signInUser(ctx.app, 'e2e-user-1');
    const onboarding = await completeOnboarding(ctx.app, user.access_token, 'e2e-device-1');
    const phone = await verifyPhone(ctx.app, user.access_token);

    expect(onboarding.status).toBe(200);
    expect(phone.status).toBe(200);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token);

    const quote = await tradeQuote(ctx.app, user.access_token, market.options[0].option_id, 'buy', 5);
    const trade = await executeTrade(ctx.app, user.access_token, market.options[0].option_id, 'buy', 5, quote.body);

    expect(quote.status).toBe(200);
    expect(trade.status).toBe(200);
    expect(trade.body.trade.side).toBe('buy');
  });

  it('AC-07 + AC-10 settlement then correction journey', async () => {
    const user = await signInUser(ctx.app, 'e2e-user-2');
    await completeOnboarding(ctx.app, user.access_token, 'e2e-device-2');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token, {
      closeAt: new Date(Date.now() + 2_000).toISOString(),
      resolutionDate: new Date(Date.now() + 4_000).toISOString()
    });

    const optionA = market.options[0].option_id;
    const optionB = market.options[1].option_id;

    const quote = await tradeQuote(ctx.app, user.access_token, optionA, 'buy', 5);
    await executeTrade(ctx.app, user.access_token, optionA, 'buy', 5, quote.body);

    ctx.engine.setNowProvider(() => new Date(Date.now() + 5_000));
    ctx.engine.closeDueMarkets();
    ctx.persistence.persistEngine(ctx.engine);

    const resolve = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionA,
        resolution_note: 'resolved',
        reason: 'e2e resolve',
        evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'A wins' }]
      });

    expect(resolve.status).toBe(200);
    await drainWorkerJobs(ctx);

    await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: -400,
        reason: 'e2e correction prep',
        incident_reference_id: 'INC-E2E-1'
      });

    const correct = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/correct`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionB,
        reason: 'e2e correct',
        evidence: [{ source_url: 'https://news.web.nhk/articles/correct', extracted_fact: 'B wins' }]
      });

    expect(correct.status).toBe(200);
    await drainWorkerJobs(ctx);

    const me = await request(ctx.app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(me.body.balances.points_debt).toBeGreaterThan(0);

    const results = await request(ctx.app)
      .get('/api/positions/results')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(results.status).toBe(200);
    expect(Array.isArray(results.body.items)).toBe(true);
  });

  it('AC-14 + AC-08 admin RBAC and candidate review journey', async () => {
    const superAdmin = await loginAdmin(ctx.app, 'super@example.com', 'super-pass');

    const ingested = await request(ctx.app)
      .post('/api/admin/candidates/ingest')
      .set('Authorization', `Bearer ${superAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        source_id: 'source:nhk:top',
        title: '候補イベント',
        url: 'https://news.web.nhk/newsweb/na/na-k10015052001000',
        published_at: new Date().toISOString(),
        summary: 'candidate summary',
        category: 'top'
      });

    expect(ingested.status).toBe(200);
    const candidateId = ingested.body.candidate.id;

    const startReview = await request(ctx.app)
      .post(`/api/admin/candidates/${candidateId}/start-review`)
      .set('Authorization', `Bearer ${superAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ reason: 'start review' });

    const approve = await request(ctx.app)
      .post(`/api/admin/candidates/${candidateId}/approve`)
      .set('Authorization', `Bearer ${superAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ reason: 'approve candidate' });

    const convert = await request(ctx.app)
      .post(`/api/admin/candidates/${candidateId}/convert`)
      .set('Authorization', `Bearer ${superAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ status: 'draft' });

    expect(startReview.status).toBe(200);
    expect(approve.status).toBe(200);
    expect(convert.status).toBe(200);

    const user = await signInUser(ctx.app, 'e2e-rbac-user');
    await completeOnboarding(ctx.app, user.access_token, 'e2e-rbac-device');

    const marketAdmin = await loginAdmin(ctx.app, 'market@example.com', 'market-pass');
    const denied = await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${marketAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: 10,
        reason: 'rbac denied test',
        incident_reference_id: 'INC-E2E-RBAC'
      });

    expect(denied.status).toBe(403);
    expect(denied.body.error.code).toBe('UNAUTHORIZED');
  });
});
