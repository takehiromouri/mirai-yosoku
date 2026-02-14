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
  display_name: 'テストユーザー',
  gender: 'no_answer',
  birth_date: '1995-01-01'
};

function phoneForUser(providerUserId) {
  const hash = [...providerUserId].reduce((acc, char) => (acc * 33 + char.charCodeAt(0)) % 100_000_000, 0);
  return `+8190${String(hash).padStart(8, '0')}`;
}

async function setupTradeReadyUser(
  client,
  providerUserId,
  deviceId = `device-${providerUserId}`,
  phone = phoneForUser(providerUserId)
) {
  const signedIn = await signInUser(client, providerUserId);
  await completeOnboarding(client, signedIn.accessToken, onboardingBody, deviceId);
  await verifyPhone(client, signedIn.accessToken, phone);
  return signedIn;
}

describe('T1 onboarding initial grant', () => {
  it('enforces age gate failure for under-18 onboarding (AC-02)', async () => {
    const { client, engine } = createHarness();
    const signedIn = await signInUser(client, 't1-underage-user');

    const onboarding = await client
      .post('/api/onboarding/complete')
      .set('Authorization', authHeader(signedIn.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .set('X-Device-Id', 'underage-device')
      .send({
        display_name: '未成年ユーザー',
        gender: 'no_answer',
        birth_date: '2010-01-01'
      });

    expect(onboarding.status).toBe(400);
    expect(onboarding.body.error.code).toBe('AGE_GATE_FAILED');
    const grantEntries = [...engine.state.ledgerEntries.values()].filter(
      (entry) => entry.type === 'onboarding_grant' && entry.referenceId === signedIn.userId
    );
    expect(grantEntries).toHaveLength(0);
  });

  it('grants once and is idempotent on replay', async () => {
    const { client, engine } = createHarness();
    const signedIn = await signInUser(client, 't1-user-a');

    const key = idempotencyKey();
    const first = await client
      .post('/api/onboarding/complete')
      .set('Authorization', authHeader(signedIn.accessToken))
      .set('Idempotency-Key', key)
      .set('X-Device-Id', 't1-device')
      .send(onboardingBody);
    const second = await client
      .post('/api/onboarding/complete')
      .set('Authorization', authHeader(signedIn.accessToken))
      .set('Idempotency-Key', key)
      .set('X-Device-Id', 't1-device')
      .send(onboardingBody);

    expect(first.status).toBe(200);
    expect(first.body.initial_grant.applied).toBe(true);
    expect(second.body.initial_grant).toEqual(first.body.initial_grant);

    const grantEntries = [...engine.state.ledgerEntries.values()].filter(
      (entry) => entry.type === 'onboarding_grant' && entry.referenceId === signedIn.userId
    );
    expect(grantEntries).toHaveLength(2);
  });

  it('rejects device-level repeat grants and handles missing device id', async () => {
    const { client, engine } = createHarness();
    const first = await signInUser(client, 't1-user-b');
    await completeOnboarding(client, first.accessToken, onboardingBody, 'shared-device');

    const second = await signInUser(client, 't1-user-c');
    const secondOnboarding = await completeOnboarding(client, second.accessToken, onboardingBody, 'shared-device');
    expect(secondOnboarding.body.initial_grant.reason_code).toBe('INITIAL_GRANT_NOT_ELIGIBLE_DEVICE');
    expect(secondOnboarding.body.initial_grant.applied).toBe(false);

    const third = await signInUser(client, 't1-user-d');
    const thirdOnboarding = await client
      .post('/api/onboarding/complete')
      .set('Authorization', authHeader(third.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send(onboardingBody);
    expect(thirdOnboarding.body.initial_grant.reason_code).toBe('INITIAL_GRANT_DEVICE_ID_REQUIRED');
    expect(thirdOnboarding.body.initial_grant.applied).toBe(false);

    const thirdGrantEntries = [...engine.state.ledgerEntries.values()].filter(
      (entry) => entry.type === 'onboarding_grant' && entry.referenceId === third.userId
    );
    expect(thirdGrantEntries).toHaveLength(0);
  });
});

describe('T2 trade execution invariants', () => {
  it('executes buy and enforces phone gate/single-sided/slippage/insufficient guards', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const market = await createMarket(client, admin.accessToken);
    const optionA = market.options[0].option_id;
    const optionB = market.options[1].option_id;

    const user = await signInUser(client, 't2-user-a');
    await completeOnboarding(client, user.accessToken, onboardingBody, 't2-device-a');

    const blockedByPhone = await executeTrade(client, user.accessToken, {
      option_id: optionA,
      side: 'buy',
      shares: 5
    });
    expect(blockedByPhone.status).toBe(400);
    expect(blockedByPhone.body.error.code).toBe('PHONE_NOT_VERIFIED');

    await verifyPhone(client, user.accessToken);

    const quote = await quoteTrade(client, user.accessToken, optionA, 'buy', 5);
    const buy = await executeTrade(client, user.accessToken, {
      option_id: optionA,
      side: 'buy',
      shares: 5,
      max_cost_points: quote.body.quote.cost_points + 10
    });
    expect(buy.status).toBe(200);
    expect(buy.body.trade.side).toBe('buy');
    expect(buy.body.balance.points).toBeLessThan(500);

    const sideConflict = await executeTrade(client, user.accessToken, {
      option_id: optionB,
      side: 'buy',
      shares: 1
    });
    expect(sideConflict.status).toBe(400);
    expect(sideConflict.body.error.code).toBe('POSITION_SIDE_CONFLICT');

    const insufficient = await executeTrade(client, user.accessToken, {
      option_id: optionA,
      side: 'buy',
      shares: 20
    });
    expect(insufficient.status).toBe(400);
    expect(insufficient.body.error.code).toBe('INSUFFICIENT_BALANCE');

    const sellWithoutShares = await executeTrade(client, user.accessToken, {
      option_id: optionB,
      side: 'sell',
      shares: 1
    });
    expect(sellWithoutShares.status).toBe(400);
    expect(sellWithoutShares.body.error.code).toBe('INSUFFICIENT_SHARES');

    const staleQuote = await quoteTrade(client, user.accessToken, optionA, 'buy', 1);
    const mover = await setupTradeReadyUser(client, 't2-user-b');
    await executeTrade(client, mover.accessToken, {
      option_id: optionA,
      side: 'buy',
      shares: 5
    });
    const slippage = await executeTrade(client, user.accessToken, {
      option_id: optionA,
      side: 'buy',
      shares: 1,
      max_cost_points: staleQuote.body.quote.cost_points
    });
    expect(slippage.status).toBe(400);
    expect(slippage.body.error.code).toBe('SLIPPAGE_EXCEEDED');

    const trades = [...engine.state.trades.values()].filter((trade) => trade.userId === user.userId);
    expect(trades.some((trade) => trade.side === 'buy')).toBe(true);
  });

  it('enforces trading closed even before scheduler transition', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const user = await setupTradeReadyUser(client, 't2-user-c');

    const base = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => base);
    const market = await createMarket(client, admin.accessToken, {
      close_at: new Date(base.getTime() - 60_000).toISOString(),
      resolution_date: new Date(base.getTime() + 60 * 60_000).toISOString()
    });
    const option = market.options[0].option_id;

    const trade = await executeTrade(client, user.accessToken, {
      option_id: option,
      side: 'buy',
      shares: 1
    });
    expect(trade.status).toBe(400);
    expect(trade.body.error.code).toBe('TRADING_CLOSED');
  });

  it('handles concurrent attempts without overspend and without lost AMM updates', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const market = await createMarket(client, admin.accessToken);
    const optionA = market.options[0].option_id;

    const user = await setupTradeReadyUser(client, 't2-user-d');
    let selectedShares = 5;
    let selectedCost = 0;
    for (let shares = 1; shares <= 20; shares += 1) {
      const quote = await quoteTrade(client, user.accessToken, optionA, 'buy', shares);
      const cost = quote.body.quote.cost_points;
      if (cost > 250 && cost < 500) {
        selectedShares = shares;
        selectedCost = cost;
      }
    }
    expect(selectedCost).toBeGreaterThan(250);

    const [left, right] = await Promise.all([
      executeTrade(client, user.accessToken, {
        option_id: optionA,
        side: 'buy',
        shares: selectedShares,
        max_cost_points: selectedCost + 10
      }),
      executeTrade(client, user.accessToken, {
        option_id: optionA,
        side: 'buy',
        shares: selectedShares,
        max_cost_points: selectedCost + 10
      })
    ]);
    const statuses = [left.status, right.status];
    expect(statuses.filter((status) => status === 200)).toHaveLength(1);
    expect(statuses.filter((status) => status === 400)).toHaveLength(1);

    const userA = await setupTradeReadyUser(client, 't2-user-e');
    const userB = await setupTradeReadyUser(client, 't2-user-f');
    const beforeQ = engine.state.marketOptions.get(optionA).qPoints;
    await Promise.all([
      executeTrade(client, userA.accessToken, { option_id: optionA, side: 'buy', shares: 1 }),
      executeTrade(client, userB.accessToken, { option_id: optionA, side: 'buy', shares: 1 })
    ]);
    const afterQ = engine.state.marketOptions.get(optionA).qPoints;
    expect(afterQ - beforeQ).toBe(200);
  });
});

describe('T3/T4/T5 lifecycle settlement/void', () => {
  it('closes markets, settles payouts deterministically, and supports idempotent resolve replay', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const user = await setupTradeReadyUser(client, 't4-user-a');

    const base = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => base);
    const market = await createMarket(client, admin.accessToken, {
      close_at: new Date(base.getTime() + 5 * 60_000).toISOString(),
      resolution_date: new Date(base.getTime() + 10 * 60_000).toISOString()
    });
    const winnerOption = market.options[0].option_id;
    await executeTrade(client, user.accessToken, { option_id: winnerOption, side: 'buy', shares: 5 });

    engine.setNowProvider(() => new Date(base.getTime() + 6 * 60_000));
    const closed = engine.closeDueMarkets();
    expect(closed.closed_market_ids).toContain(market.marketId);

    engine.setNowProvider(() => new Date(base.getTime() + 11 * 60_000));
    const key = idempotencyKey();
    const resolvePayload = {
      winning_option_id: winnerOption,
      resolution_note: 'official result',
      reason: 'official confirmation',
      evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'winner fixed' }]
    };
    const firstResolve = await client
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', key)
      .send(resolvePayload);
    const secondResolve = await client
      .post(`/api/admin/markets/${market.marketId}/resolve`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', key)
      .send(resolvePayload);

    expect(firstResolve.status).toBe(200);
    expect(secondResolve.body.settlement_run_id).toBe(firstResolve.body.settlement_run_id);
    await drainWorkerJobsForEngine(engine);

    const results = await client
      .get('/api/positions/results')
      .set('Authorization', authHeader(user.accessToken));
    expect(results.status).toBe(200);
    expect(results.body.items[0].settlement_payout_points).toBe(500);

    const payoutEntries = [...engine.state.ledgerEntries.values()].filter(
      (entry) => entry.type === 'amm_settlement_payout_credit' && entry.referenceId === market.marketId
    );
    expect(payoutEntries).toHaveLength(2);
  });

  it('voids market with neutral payout formula and closes positions', async () => {
    const { client } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const user = await setupTradeReadyUser(client, 't5-user-a');
    const market = await createMarket(client, admin.accessToken);
    const option = market.options[0].option_id;
    await executeTrade(client, user.accessToken, { option_id: option, side: 'buy', shares: 5 });

    const key = idempotencyKey();
    const firstVoid = await client
      .post(`/api/admin/markets/${market.marketId}/void`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', key)
      .send({ reason: 'void by test' });
    const secondVoid = await client
      .post(`/api/admin/markets/${market.marketId}/void`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', key)
      .send({ reason: 'void by test' });
    expect(firstVoid.status).toBe(200);
    expect(secondVoid.body.settlement_run_id).toBe(firstVoid.body.settlement_run_id);

    const results = await client
      .get('/api/positions/results')
      .set('Authorization', authHeader(user.accessToken));
    expect(results.body.items[0].void_payout_points).toBe(250);
  });
});

describe('T6 correction and points_debt guard', () => {
  it('reverses prior settlement and blocks trading when correction causes debt', async () => {
    const { client, engine } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const userA = await setupTradeReadyUser(client, 't6-user-a');
    const userB = await setupTradeReadyUser(client, 't6-user-b');

    const base = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => base);
    const market1 = await createMarket(client, admin.accessToken, {
      close_at: new Date(base.getTime() + 5 * 60_000).toISOString(),
      resolution_date: new Date(base.getTime() + 10 * 60_000).toISOString()
    });
    const optionA = market1.options[0].option_id;
    const optionB = market1.options[1].option_id;
    await executeTrade(client, userA.accessToken, { option_id: optionA, side: 'buy', shares: 5 });
    await executeTrade(client, userB.accessToken, { option_id: optionB, side: 'buy', shares: 5 });

    engine.setNowProvider(() => new Date(base.getTime() + 6 * 60_000));
    engine.closeDueMarkets();
    engine.setNowProvider(() => new Date(base.getTime() + 11 * 60_000));
    await client
      .post(`/api/admin/markets/${market1.marketId}/resolve`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionA,
        resolution_note: 'initial resolve',
        reason: 'initial resolve',
        evidence: [{ source_url: 'https://news.web.nhk/articles/result', extracted_fact: 'A won first' }]
      });
    await drainWorkerJobsForEngine(engine);

    const market2 = await createMarket(client, admin.accessToken);
    const market2Option = market2.options[0].option_id;
    for (let attempt = 0; attempt < 10; attempt += 1) {
      const me = await client.get('/api/users/me').set('Authorization', authHeader(userA.accessToken));
      if (me.body.balances.points <= 80) {
        break;
      }
      const quote = await quoteTrade(client, userA.accessToken, market2Option, 'buy', 1);
      const spend = await executeTrade(client, userA.accessToken, {
        option_id: market2Option,
        side: 'buy',
        shares: 1,
        max_cost_points: quote.body.quote.cost_points + 5
      });
      if (spend.status !== 200) {
        break;
      }
    }

    const correction = await client
      .post(`/api/admin/markets/${market1.marketId}/correct`)
      .set('Authorization', authHeader(admin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        winning_option_id: optionB,
        reason: 'official correction',
        evidence: [{ source_url: 'https://news.web.nhk/articles/correction', extracted_fact: 'B is the winner' }]
      });
    expect(correction.status).toBe(200);
    await drainWorkerJobsForEngine(engine);

    const meAfter = await client.get('/api/users/me').set('Authorization', authHeader(userA.accessToken));
    expect(meAfter.body.balances.points).toBe(0);
    expect(meAfter.body.balances.points_debt).toBeGreaterThan(0);

    const blockedTrade = await executeTrade(client, userA.accessToken, {
      option_id: market2Option,
      side: 'buy',
      shares: 1
    });
    expect(blockedTrade.status).toBe(400);
    expect(blockedTrade.body.error.code).toBe('POINTS_DEBT_PRESENT');
  });
});

describe('T7 admin balance adjustment RBAC', () => {
  it('allows super_admin adjustment and denies non-super roles', async () => {
    const { client, engine } = createHarness();
    const user = await signInUser(client, 't7-user-a');
    await completeOnboarding(client, user.accessToken, onboardingBody, 't7-device');

    const marketAdmin = await loginAdmin(client, 'market@example.com', 'market-pass');
    const forbidden = await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', authHeader(marketAdmin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: 50,
        reason: 'not allowed',
        incident_reference_id: 'INC-101'
      });
    expect(forbidden.status).toBe(403);
    expect(forbidden.body.error.code).toBe('UNAUTHORIZED');

    const superAdmin = await loginAdmin(client, 'super@example.com', 'super-pass');
    const adjusted = await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', authHeader(superAdmin.accessToken))
      .set('Idempotency-Key', idempotencyKey())
      .send({
        amount_points: 50,
        reason: 'incident recovery',
        incident_reference_id: 'INC-102'
      });
    expect(adjusted.status).toBe(200);
    expect(adjusted.body.adjusted).toBe(true);

    const adminAdjustEntries = [...engine.state.ledgerEntries.values()].filter(
      (entry) => entry.type === 'admin_adjustment'
    );
    expect(adminAdjustEntries.length).toBeGreaterThan(0);
  });
});
