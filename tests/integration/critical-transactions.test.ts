import { describe, expect, test } from 'vitest';
import { createHarness, socialSignIn, completeOnboarding, verifyPhone, adminLogin, createOpenMarket, findOptionId, quoteAndTradeBuy, closeDueMarkets, type UserSession, type AdminSession } from '../helpers/harness.js';

function userLedgerEntryCount(engine: ReturnType<typeof createHarness>['engine'], userId: string, type: string): number {
  return [...engine.state.ledgerEntries.values()].filter((entry) => {
    const account = engine.state.ledgerAccounts.get(entry.accountId);
    return account?.userId === userId && entry.type === type;
  }).length;
}

async function readyUser(
  client: any,
  providerUserId: string,
  deviceId: string
): Promise<UserSession> {
  const session = await socialSignIn(client, {
    providerUserId,
    email: `${providerUserId}@example.com`
  });
  await completeOnboarding(client, session, { deviceId }).expect(200);
  const suffix = providerUserId
    .split('')
    .reduce((accumulator, value) => accumulator + value.charCodeAt(0), 0)
    .toString()
    .slice(-4)
    .padStart(4, '0');
  await verifyPhone(client, session, `+81901111${suffix}`);
  return session;
}

async function adminSessions(client: any): Promise<{
  superAdmin: AdminSession;
  marketAdmin: AdminSession;
  supportAdmin: AdminSession;
}> {
  const superAdmin = await adminLogin(client, 'super@example.com', 'super-pass');
  const marketAdmin = await adminLogin(client, 'market@example.com', 'market-pass');
  const supportAdmin = await adminLogin(client, 'support@example.com', 'support-pass');
  return { superAdmin, marketAdmin, supportAdmin };
}

describe('Critical transaction matrix T1-T7', () => {
  test('T1 first onboarding grant applies once and idempotent replay does not duplicate', async () => {
    const harness = createHarness();
    const { client, engine } = harness;

    const session = await socialSignIn(client, {
      providerUserId: 'u-t1-first',
      email: 'u-t1-first@example.com'
    });

    const first = await completeOnboarding(client, session, { deviceId: 'device-t1-1' }).expect(200);
    const second = await completeOnboarding(client, session, { deviceId: 'device-t1-1' }).expect(200);

    expect(first.body.initial_grant.applied).toBe(true);
    expect(first.body.initial_grant.reason_code).toBe('APPLIED');
    expect(second.body.initial_grant.applied).toBe(true);

    expect(userLedgerEntryCount(engine, session.userId, 'onboarding_grant')).toBe(1);
  });

  test('T1 device grant ineligible and missing device id paths', async () => {
    const { client } = createHarness();

    const primary = await socialSignIn(client, {
      providerUserId: 'u-device-primary',
      email: 'u-device-primary@example.com'
    });
    await completeOnboarding(client, primary, { deviceId: 'shared-device' }).expect(200);

    const secondary = await socialSignIn(client, {
      providerUserId: 'u-device-secondary',
      email: 'u-device-secondary@example.com'
    });

    const denied = await completeOnboarding(client, secondary, { deviceId: 'shared-device' }).expect(200);
    expect(denied.body.initial_grant.applied).toBe(false);
    expect(denied.body.initial_grant.reason_code).toBe('INITIAL_GRANT_NOT_ELIGIBLE_DEVICE');

    const missingDeviceUser = await socialSignIn(client, {
      providerUserId: 'u-device-missing',
      email: 'u-device-missing@example.com'
    });
    const missing = await completeOnboarding(client, missingDeviceUser).expect(200);
    expect(missing.body.initial_grant.applied).toBe(false);
    expect(missing.body.initial_grant.reason_code).toBe('INITIAL_GRANT_DEVICE_ID_REQUIRED');
  });

  test('T2 buy happy path, guards, slippage, concurrency and close-at checks', async () => {
    const harness = createHarness();
    const { client, engine } = harness;

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const { superAdmin } = await adminSessions(client);
    const userA = await readyUser(client, 'u-trade-a', 'device-trade-a');
    const userB = await readyUser(client, 'u-trade-b', 'device-trade-b');

    const marketId = await createOpenMarket(client, superAdmin, {
      closeAt: '2026-02-14T02:00:00.000Z',
      resolutionDate: '2026-02-14T04:00:00.000Z',
      options: [
        { label: 'A', display_order: 1 },
        { label: 'B', display_order: 2 }
      ]
    });

    const optionA = await findOptionId(client, marketId, 'A');
    const optionB = await findOptionId(client, marketId, 'B');

    const buy = await quoteAndTradeBuy(client, userA, optionA, 5, 'idem-trade-buy-1').expect(200);
    expect(buy.body.trade.side).toBe('buy');
    expect(buy.body.position.shares).toBe(5);
    expect(buy.body.balance.points).toBeGreaterThanOrEqual(0);

    const sideConflict = await quoteAndTradeBuy(client, userA, optionB, 1, 'idem-trade-side-conflict').expect(400);
    expect(sideConflict.body.error.code).toBe('POSITION_SIDE_CONFLICT');

    const lowBalanceUser = await readyUser(client, 'u-trade-low', 'device-trade-low');
    const lowBalance = await client
      .post('/api/trades')
      .set('Authorization', `Bearer ${lowBalanceUser.accessToken}`)
      .set('Idempotency-Key', 'idem-trade-insufficient')
      .send({ option_id: optionA, side: 'buy', shares: 20, max_cost_points: 1 })
      .expect(400);
    expect(['SLIPPAGE_EXCEEDED', 'INSUFFICIENT_BALANCE']).toContain(lowBalance.body.error.code);

    const sellWithoutShares = await client
      .post('/api/trades')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .set('Idempotency-Key', 'idem-trade-sell-none')
      .send({ option_id: optionA, side: 'sell', shares: 1, min_proceeds_points: 1 })
      .expect(400);
    expect(sellWithoutShares.body.error.code).toBe('INSUFFICIENT_SHARES');

    const quoteForSlippage = await client
      .post('/api/trades/quote')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .send({ option_id: optionA, side: 'buy', shares: 1 })
      .expect(200);

    await quoteAndTradeBuy(client, userA, optionA, 1, 'idem-trade-price-move').expect(200);

    const slippage = await client
      .post('/api/trades')
      .set('Authorization', `Bearer ${userB.accessToken}`)
      .set('Idempotency-Key', 'idem-trade-slippage')
      .send({
        option_id: optionA,
        side: 'buy',
        shares: 1,
        max_cost_points: (quoteForSlippage.body.quote.cost_points as number) - 1
      })
      .expect(400);
    expect(slippage.body.error.code).toBe('SLIPPAGE_EXCEEDED');

    const raceUser = await readyUser(client, 'u-trade-race', 'device-trade-race');
    const raceRequests = await Promise.all([
      quoteAndTradeBuy(client, raceUser, optionA, 5, 'idem-race-1'),
      quoteAndTradeBuy(client, raceUser, optionA, 5, 'idem-race-2')
    ]);
    const statuses = raceRequests.map((response) => response.status).sort();
    expect(statuses).toEqual([200, 400]);

    const concurrentUsers = await Promise.all([
      readyUser(client, 'u-concurrent-1', 'device-concurrent-1'),
      readyUser(client, 'u-concurrent-2', 'device-concurrent-2')
    ]);
    const tradeResponses = await Promise.all(
      concurrentUsers.map((session, index) =>
        quoteAndTradeBuy(client, session, optionA, 2, `idem-concurrent-${index}`)
      )
    );
    tradeResponses.forEach((response) => expect(response.status).toBe(200));

    now = new Date('2026-02-14T03:00:00.000Z');
    const afterClose = await quoteAndTradeBuy(client, userA, optionA, 1, 'idem-trade-after-close').expect(400);
    expect(afterClose.body.error.code).toBe('TRADING_CLOSED');
  });

  test('T3 close scheduler transitions open -> betting_closed', async () => {
    const harness = createHarness();
    const { client, engine } = harness;

    const { superAdmin } = await adminSessions(client);
    let now = new Date('2026-02-14T01:00:00.000Z');
    engine.setNowProvider(() => now);

    const marketId = await createOpenMarket(client, superAdmin, {
      closeAt: '2026-02-14T01:30:00.000Z',
      resolutionDate: '2026-02-14T03:00:00.000Z'
    });

    now = new Date('2026-02-14T01:31:00.000Z');
    closeDueMarkets(engine);

    const detail = await client.get(`/api/markets/${marketId}`).expect(200);
    expect(detail.body.status).toBe('betting_closed');
  });

  test('T4 settlement payout and idempotent rerun', async () => {
    const harness = createHarness();
    const { client, engine } = harness;
    const { superAdmin } = await adminSessions(client);

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const user = await readyUser(client, 'u-settle-1', 'device-settle-1');
    const marketId = await createOpenMarket(client, superAdmin, {
      closeAt: '2026-02-14T01:00:00.000Z',
      resolutionDate: '2026-02-14T02:00:00.000Z'
    });
    const optionA = await findOptionId(client, marketId, 'A');

    await quoteAndTradeBuy(client, user, optionA, 3, 'idem-settle-buy').expect(200);

    now = new Date('2026-02-14T01:01:00.000Z');
    closeDueMarkets(engine);

    now = new Date('2026-02-14T02:10:00.000Z');
    const resolveBody = {
      winning_option_id: optionA,
      resolution_note: 'official result',
      reason: 'resolved by admin',
      evidence: [{ source_url: 'https://example.com/result', extracted_fact: 'A won' }]
    };

    await client
      .post(`/api/admin/markets/${marketId}/resolve`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-resolve-1')
      .send(resolveBody)
      .expect(200);

    const projection = engine.state.balanceProjections.get(user.userId);
    expect(projection?.pointsBalance).toBeGreaterThan(0);

    const rerun = await client
      .post(`/api/admin/markets/${marketId}/resolve`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-resolve-1')
      .send(resolveBody)
      .expect(200);

    expect(rerun.body.market_id).toBe(marketId);
  });

  test('T5 void flow payout and idempotency', async () => {
    const harness = createHarness();
    const { client, engine } = harness;
    const { superAdmin } = await adminSessions(client);

    const user = await readyUser(client, 'u-void-1', 'device-void-1');
    const marketId = await createOpenMarket(client, superAdmin, {
      closeAt: '2026-02-14T05:00:00.000Z',
      resolutionDate: '2026-02-14T06:00:00.000Z',
      options: [
        { label: 'A', display_order: 1 },
        { label: 'B', display_order: 2 },
        { label: 'C', display_order: 3 }
      ]
    });
    const optionA = await findOptionId(client, marketId, 'A');

    await quoteAndTradeBuy(client, user, optionA, 3, 'idem-void-buy').expect(200);

    const firstVoid = await client
      .post(`/api/admin/markets/${marketId}/void`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-void-1')
      .send({ reason: 'source unavailable' })
      .expect(200);

    expect(firstVoid.body.status).toBe('voided');

    const secondVoid = await client
      .post(`/api/admin/markets/${marketId}/void`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-void-1')
      .send({ reason: 'source unavailable' })
      .expect(200);

    expect(secondVoid.body.market_id).toBe(marketId);

    const projection = engine.state.balanceProjections.get(user.userId);
    expect(projection?.pointsBalance).toBeGreaterThanOrEqual(0);
  });

  test('T6 correction creates reversal, can produce debt, and blocks trading', async () => {
    const harness = createHarness();
    const { client, engine } = harness;
    const { superAdmin } = await adminSessions(client);

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const user = await readyUser(client, 'u-correct-1', 'device-correct-1');
    const marketId = await createOpenMarket(client, superAdmin, {
      closeAt: '2026-02-14T01:00:00.000Z',
      resolutionDate: '2026-02-14T02:00:00.000Z'
    });
    const optionA = await findOptionId(client, marketId, 'A');
    const optionB = await findOptionId(client, marketId, 'B');

    await quoteAndTradeBuy(client, user, optionA, 5, 'idem-correct-buy').expect(200);

    now = new Date('2026-02-14T01:01:00.000Z');
    closeDueMarkets(engine);

    now = new Date('2026-02-14T02:01:00.000Z');
    await client
      .post(`/api/admin/markets/${marketId}/resolve`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-correct-resolve')
      .send({
        winning_option_id: optionA,
        resolution_note: 'A won',
        reason: 'initial resolution',
        evidence: [{ source_url: 'https://example.com/result', extracted_fact: 'A won' }]
      })
      .expect(200);

    await client
      .post('/api/admin/users/' + user.userId + '/adjust-balance')
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-correct-spend')
      .send({
        amount_points: -500,
        reason: 'simulate user spent payout',
        incident_reference_id: 'INC-100'
      })
      .expect(200);

    const correction = await client
      .post(`/api/admin/markets/${marketId}/correct`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-correct-run')
      .send({
        winning_option_id: optionB,
        reason: 'score corrected',
        evidence: [{ source_url: 'https://example.com/result', extracted_fact: 'B was winner' }]
      })
      .expect(200);

    expect(correction.body.status).toBe('resolved');

    const projection = engine.state.balanceProjections.get(user.userId);
    expect(projection?.pointsBalance).toBeGreaterThanOrEqual(0);
    expect(projection?.pointsDebt).toBeGreaterThan(0);

    const blockedTrade = await quoteAndTradeBuy(client, user, optionA, 1, 'idem-correct-debt-trade').expect(400);
    expect(blockedTrade.body.error.code).toBe('POINTS_DEBT_PRESENT');
  });

  test('T7 admin adjustment RBAC', async () => {
    const { client } = createHarness();
    const { superAdmin, marketAdmin, supportAdmin } = await adminSessions(client);

    const user = await socialSignIn(client, {
      providerUserId: 'u-adjust-target',
      email: 'u-adjust-target@example.com'
    });

    await completeOnboarding(client, user, { deviceId: 'device-adjust-target' }).expect(200);

    const superAdjustment = await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-adjust-super')
      .send({
        amount_points: 25,
        reason: 'incident correction',
        incident_reference_id: 'INC-200'
      })
      .expect(200);

    expect(superAdjustment.body.adjusted).toBe(true);

    await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${marketAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-adjust-market-admin')
      .send({
        amount_points: 10,
        reason: 'should fail',
        incident_reference_id: 'INC-201'
      })
      .expect(403);

    await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${supportAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-adjust-support')
      .send({
        amount_points: 10,
        reason: 'should fail',
        incident_reference_id: 'INC-202'
      })
      .expect(403);
  });
});
