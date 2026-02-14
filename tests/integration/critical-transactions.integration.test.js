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

describe('critical transactions (T1-T7)', () => {
  let ctx;

  beforeEach(() => {
    ctx = createTestApp();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('T1 onboarding grant is one-time and idempotent', async () => {
    const signed = await signInUser(ctx.app, 'grant-user-1');
    const key = idempotencyKey();

    const first = await request(ctx.app)
      .post('/api/onboarding/complete')
      .set('Authorization', `Bearer ${signed.access_token}`)
      .set('Idempotency-Key', key)
      .set('X-Device-Id', 'device-grant-1')
      .send({
        display_name: 'A',
        gender: 'no_answer',
        birth_date: '1995-01-01'
      });

    const replay = await request(ctx.app)
      .post('/api/onboarding/complete')
      .set('Authorization', `Bearer ${signed.access_token}`)
      .set('Idempotency-Key', key)
      .set('X-Device-Id', 'device-grant-1')
      .send({
        display_name: 'A',
        gender: 'no_answer',
        birth_date: '1995-01-01'
      });

    expect(first.status).toBe(200);
    expect(first.body.initial_grant.applied).toBe(true);
    expect(first.body.initial_grant.amount_points).toBe(500);

    expect(replay.status).toBe(200);
    expect(replay.body.initial_grant.applied).toBe(true);
    expect(replay.body.balances.points).toBe(500);

    const secondUser = await signInUser(ctx.app, 'grant-user-2');
    const denied = await request(ctx.app)
      .post('/api/onboarding/complete')
      .set('Authorization', `Bearer ${secondUser.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .set('X-Device-Id', 'device-grant-1')
      .send({
        display_name: 'B',
        gender: 'no_answer',
        birth_date: '1990-01-01'
      });

    expect(denied.status).toBe(200);
    expect(denied.body.initial_grant.applied).toBe(false);
    expect(denied.body.initial_grant.reason_code).toBe('INITIAL_GRANT_NOT_ELIGIBLE_DEVICE');
  });

  it('T2 trade flow enforces phone gate, side conflicts, and slippage', async () => {
    const user = await signInUser(ctx.app, 'trade-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'trade-device-1');

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token);
    const optionA = market.options[0].option_id;
    const optionB = market.options[1].option_id;

    const blocked = await request(ctx.app)
      .post('/api/trades')
      .set('Authorization', `Bearer ${user.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ option_id: optionA, side: 'buy', shares: 5, max_cost_points: 10_000 });

    expect(blocked.status).toBe(400);
    expect(blocked.body.error.code).toBe('PHONE_NOT_VERIFIED');

    await verifyPhone(ctx.app, user.access_token);

    const quote = await tradeQuote(ctx.app, user.access_token, optionA, 'buy', 1);
    expect(quote.status).toBe(200);

    const traded = await executeTrade(ctx.app, user.access_token, optionA, 'buy', 1, quote.body);
    expect(traded.status).toBe(200);

    const sideConflict = await request(ctx.app)
      .post('/api/trades')
      .set('Authorization', `Bearer ${user.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ option_id: optionB, side: 'buy', shares: 1, max_cost_points: 10_000 });

    expect(sideConflict.status).toBe(400);
    expect(sideConflict.body.error.code).toBe('POSITION_SIDE_CONFLICT');

    const slippage = await request(ctx.app)
      .post('/api/trades')
      .set('Authorization', `Bearer ${user.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ option_id: optionA, side: 'buy', shares: 1, max_cost_points: 1 });

    expect(slippage.status).toBe(400);
    expect(slippage.body.error.code).toBe('SLIPPAGE_EXCEEDED');
  });

  it('T2 concurrency prevents overspend', async () => {
    const user = await signInUser(ctx.app, 'concurrency-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'concurrency-device-1');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token);
    const optionA = market.options[0].option_id;
    let selectedShares = 5;
    let selectedQuote = null;
    for (let shares = 1; shares <= 20; shares += 1) {
      const quote = await tradeQuote(ctx.app, user.access_token, optionA, 'buy', shares);
      if (quote.status !== 200) {
        continue;
      }
      const cost = quote.body.quote.cost_points;
      if (cost > 250 && cost < 500) {
        selectedShares = shares;
        selectedQuote = quote;
      }
    }
    const quote = selectedQuote ?? (await tradeQuote(ctx.app, user.access_token, optionA, 'buy', selectedShares));
    expect(quote.status).toBe(200);

    const requests = [1, 2].map(() =>
      executeTrade(ctx.app, user.access_token, optionA, 'buy', selectedShares, quote.body)
    );

    const results = await Promise.all(requests);
    const successCount = results.filter((result) => result.status === 200).length;
    const failureCodes = results
      .filter((result) => result.status !== 200)
      .map((result) => result.body?.error?.code)
      .filter(Boolean);

    expect(successCount).toBe(1);
    expect(failureCodes.some((code) => code === 'INSUFFICIENT_BALANCE' || code === 'SLIPPAGE_EXCEEDED')).toBe(true);
  });

  it('T3/T4 close + resolve settlement are deterministic', async () => {
    const user = await signInUser(ctx.app, 'settle-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'settle-device-1');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const closeAt = new Date(Date.now() + 2_000).toISOString();
    const resolutionDate = new Date(Date.now() + 4_000).toISOString();
    const market = await createPublishedMarket(ctx.app, admin.access_token, { closeAt, resolutionDate });
    const winnerOptionId = market.options[0].option_id;

    const quote = await tradeQuote(ctx.app, user.access_token, winnerOptionId, 'buy', 5);
    const trade = await executeTrade(ctx.app, user.access_token, winnerOptionId, 'buy', 5, quote.body);
    expect(trade.status).toBe(200);

    ctx.engine.setNowProvider(() => new Date(Date.now() + 5_000));
    const closed = ctx.engine.closeDueMarkets();
    ctx.persistence.persistEngine(ctx.engine);
    expect(closed.closed_market_ids).toContain(market.marketId);

    const idem = idempotencyKey();
    const resolve = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idem)
      .send({
        winning_option_id: winnerOptionId,
        resolution_note: 'official result',
        reason: 'resolve for test',
        evidence: [
          {
            source_url: 'https://news.web.nhk/articles/result',
            extracted_fact: 'winner confirmed'
          }
        ]
      });

    const resolveReplay = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idem)
      .send({
        winning_option_id: winnerOptionId,
        resolution_note: 'official result',
        reason: 'resolve for test',
        evidence: [
          {
            source_url: 'https://news.web.nhk/articles/result',
            extracted_fact: 'winner confirmed'
          }
        ]
      });

    expect(resolve.status).toBe(200);
    expect(resolveReplay.status).toBe(200);
    expect(resolveReplay.body.settlement_run_id).toBe(resolve.body.settlement_run_id);
    await drainWorkerJobs(ctx);

    const results = await request(ctx.app)
      .get('/api/positions/results')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(results.status).toBe(200);
    expect(results.body.items.length).toBeGreaterThan(0);
    expect(results.body.items[0].settlement_payout_points).toBe(500);
  });

  it('T5 void is idempotent', async () => {
    const user = await signInUser(ctx.app, 'void-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'void-device-1');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token, {
      closeAt: new Date(Date.now() + 60_000).toISOString(),
      resolutionDate: new Date(Date.now() + 120_000).toISOString()
    });

    const optionA = market.options[0].option_id;
    const quote = await tradeQuote(ctx.app, user.access_token, optionA, 'buy', 5);
    await executeTrade(ctx.app, user.access_token, optionA, 'buy', 5, quote.body);

    const key = idempotencyKey();
    const first = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/void`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', key)
      .send({ reason: 'void test' });

    const replay = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/void`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', key)
      .send({ reason: 'void test' });

    expect(first.status).toBe(200);
    expect(replay.status).toBe(200);
    expect(replay.body.settlement_run_id).toBe(first.body.settlement_run_id);
  });

  it('T6 correction can create points_debt and blocks trading', async () => {
    const user = await signInUser(ctx.app, 'correct-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'correct-device-1');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const closeAt = new Date(Date.now() + 2_000).toISOString();
    const resolutionDate = new Date(Date.now() + 4_000).toISOString();
    const market = await createPublishedMarket(ctx.app, admin.access_token, { closeAt, resolutionDate });

    const winnerOption = market.options[0].option_id;
    const correctedWinner = market.options[1].option_id;

    const quote = await tradeQuote(ctx.app, user.access_token, winnerOption, 'buy', 5);
    await executeTrade(ctx.app, user.access_token, winnerOption, 'buy', 5, quote.body);

    ctx.engine.setNowProvider(() => new Date(Date.now() + 5_000));
    ctx.engine.closeDueMarkets();
    ctx.persistence.persistEngine(ctx.engine);

    await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: winnerOption,
        resolution_note: 'first outcome',
        reason: 'resolve before correction',
        evidence: [
          {
            source_url: 'https://news.web.nhk/articles/resolve',
            extracted_fact: 'first winner'
          }
        ]
      });
    await drainWorkerJobs(ctx);

    await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: -400,
        reason: 'prepare correction overdraft',
        incident_reference_id: 'INC-CORRECT-1'
      });

    const corrected = await request(ctx.app)
      .post(`/api/admin/markets/${market.marketId}/correct`)
      .set('Authorization', `Bearer ${admin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: correctedWinner,
        reason: 'correction test',
        evidence: [
          {
            source_url: 'https://news.web.nhk/articles/corrected',
            extracted_fact: 'winner changed'
          }
        ]
      });

    expect(corrected.status).toBe(200);
    await drainWorkerJobs(ctx);

    const me = await request(ctx.app)
      .get('/api/users/me')
      .set('Authorization', `Bearer ${user.access_token}`);

    expect(me.status).toBe(200);
    expect(me.body.balances.points_debt).toBeGreaterThan(0);

    const blockedTrade = await request(ctx.app)
      .post('/api/trades')
      .set('Authorization', `Bearer ${user.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({ option_id: correctedWinner, side: 'buy', shares: 1, max_cost_points: 1000 });

    expect(blockedTrade.status).toBe(400);
    expect(blockedTrade.body.error.code).toBe('POINTS_DEBT_PRESENT');
  });

  it('T7 only super_admin can adjust balances', async () => {
    const user = await signInUser(ctx.app, 'rbac-user-1');
    await completeOnboarding(ctx.app, user.access_token, 'rbac-device-1');

    const marketAdmin = await loginAdmin(ctx.app, 'market@example.com', 'market-pass');
    const supportAdmin = await loginAdmin(ctx.app, 'support@example.com', 'support-pass');

    const attemptByMarketAdmin = await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${marketAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: 10,
        reason: 'rbac check',
        incident_reference_id: 'INC-RBAC-1'
      });

    const attemptBySupport = await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${supportAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: 10,
        reason: 'rbac check',
        incident_reference_id: 'INC-RBAC-2'
      });

    const superAdmin = await loginAdmin(ctx.app, 'super@example.com', 'super-pass');
    const attemptBySuper = await request(ctx.app)
      .post(`/api/admin/users/${user.user.id}/adjust-balance`)
      .set('Authorization', `Bearer ${superAdmin.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: 10,
        reason: 'rbac check',
        incident_reference_id: 'INC-RBAC-3'
      });

    expect(attemptByMarketAdmin.status).toBe(403);
    expect(attemptByMarketAdmin.body.error.code).toBe('UNAUTHORIZED');
    expect(attemptBySupport.status).toBe(403);
    expect(attemptBySupport.body.error.code).toBe('UNAUTHORIZED');
    expect(attemptBySuper.status).toBe(200);
  });
});
