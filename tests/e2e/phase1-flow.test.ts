import { describe, expect, test } from 'vitest';
import { createHarness, socialSignIn, completeOnboarding, verifyPhone, adminLogin, createOpenMarket, findOptionId, quoteAndTradeBuy, closeDueMarkets } from '../helpers/harness.js';

describe('Phase 1 end-to-end scenarios', () => {
  test('AC-01 + AC-04 + AC-07 onboarding to settlement results', async () => {
    const harness = createHarness();
    const { client, engine } = harness;

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const admin = await adminLogin(client, 'super@example.com', 'super-pass');
    const user = await socialSignIn(client, {
      providerUserId: 'e2e-user-1',
      email: 'e2e-user-1@example.com'
    });

    const onboarding = await completeOnboarding(client, user, { deviceId: 'device-e2e-user-1' }).expect(200);
    expect(onboarding.body.onboarding_completed).toBe(true);
    expect(onboarding.body.initial_grant.applied).toBe(true);

    await verifyPhone(client, user);

    const marketId = await createOpenMarket(client, admin, {
      closeAt: '2026-02-14T01:00:00.000Z',
      resolutionDate: '2026-02-14T02:00:00.000Z'
    });
    const optionA = await findOptionId(client, marketId, 'A');

    const trade = await quoteAndTradeBuy(client, user, optionA, 4, 'idem-e2e-trade').expect(200);
    expect(trade.body.trade.side).toBe('buy');

    now = new Date('2026-02-14T01:10:00.000Z');
    closeDueMarkets(engine);

    now = new Date('2026-02-14T02:10:00.000Z');
    await client
      .post(`/api/admin/markets/${marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-resolve')
      .send({
        winning_option_id: optionA,
        resolution_note: 'official result',
        reason: 'normal settlement',
        evidence: [{ source_url: 'https://example.com/result', extracted_fact: 'A won by score' }]
      })
      .expect(200);

    const results = await client
      .get('/api/positions/results')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .expect(200);

    expect(results.body.items.length).toBeGreaterThan(0);
    expect(results.body.items[0].result_type).toBe('resolved');
  });

  test('AC-10 correction path and debt semantics', async () => {
    const harness = createHarness();
    const { client, engine } = harness;

    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const admin = await adminLogin(client, 'super@example.com', 'super-pass');
    const user = await socialSignIn(client, {
      providerUserId: 'e2e-user-correct',
      email: 'e2e-user-correct@example.com'
    });

    await completeOnboarding(client, user, { deviceId: 'device-e2e-correct' }).expect(200);
    await verifyPhone(client, user);

    const marketId = await createOpenMarket(client, admin, {
      closeAt: '2026-02-14T01:00:00.000Z',
      resolutionDate: '2026-02-14T02:00:00.000Z'
    });
    const optionA = await findOptionId(client, marketId, 'A');
    const optionB = await findOptionId(client, marketId, 'B');

    await quoteAndTradeBuy(client, user, optionA, 5, 'idem-e2e-correct-buy').expect(200);

    now = new Date('2026-02-14T01:05:00.000Z');
    closeDueMarkets(engine);

    now = new Date('2026-02-14T02:05:00.000Z');
    await client
      .post(`/api/admin/markets/${marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-correct-resolve')
      .send({
        winning_option_id: optionA,
        resolution_note: 'initial winner',
        reason: 'first resolve',
        evidence: [{ source_url: 'https://example.com/result', extracted_fact: 'A won' }]
      })
      .expect(200);

    await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-spend-out')
      .send({
        amount_points: -500,
        reason: 'simulate spent points',
        incident_reference_id: 'INC-E2E-10'
      })
      .expect(200);

    const corrected = await client
      .post(`/api/admin/markets/${marketId}/correct`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-correct-run')
      .send({
        winning_option_id: optionB,
        reason: 'outcome correction',
        evidence: [{ source_url: 'https://example.com/result', extracted_fact: 'B officially won' }]
      })
      .expect(200);

    expect(corrected.body.status).toBe('resolved');

    const me = await client.get('/api/users/me').set('Authorization', `Bearer ${user.accessToken}`).expect(200);
    expect(me.body.balances.points).toBeGreaterThanOrEqual(0);
    expect(me.body.balances.points_debt).toBeGreaterThan(0);

    const blocked = await quoteAndTradeBuy(client, user, optionA, 1, 'idem-e2e-debt-block').expect(400);
    expect(blocked.body.error.code).toBe('POINTS_DEBT_PRESENT');
  });

  test('AC-14 admin RBAC boundaries', async () => {
    const { client } = createHarness();
    const superAdmin = await adminLogin(client, 'super@example.com', 'super-pass');
    const marketAdmin = await adminLogin(client, 'market@example.com', 'market-pass');
    const supportAdmin = await adminLogin(client, 'support@example.com', 'support-pass');

    const user = await socialSignIn(client, {
      providerUserId: 'e2e-rbac-user',
      email: 'e2e-rbac-user@example.com'
    });

    await completeOnboarding(client, user, { deviceId: 'device-e2e-rbac' }).expect(200);

    await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${superAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-rbac-super')
      .send({ amount_points: 10, reason: 'allowed', incident_reference_id: 'INC-RBAC-1' })
      .expect(200);

    await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${marketAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-rbac-market')
      .send({ amount_points: 10, reason: 'blocked', incident_reference_id: 'INC-RBAC-2' })
      .expect(403);

    await client
      .post(`/api/admin/users/${user.userId}/adjust-balance`)
      .set('Authorization', `Bearer ${supportAdmin.accessToken}`)
      .set('Idempotency-Key', 'idem-e2e-rbac-support')
      .send({ amount_points: 10, reason: 'blocked', incident_reference_id: 'INC-RBAC-3' })
      .expect(403);
  });
});
