import { describe, expect, test } from 'vitest';
import { createHarness, socialSignIn, completeOnboarding, verifyPhone, adminLogin, createOpenMarket, findOptionId } from '../helpers/harness.js';

describe('API contract conformance', () => {
  test('state-changing endpoint requires Idempotency-Key', async () => {
    const { client } = createHarness();

    await client
      .post('/api/auth/social')
      .send({ provider: 'google', provider_token: JSON.stringify({ provider_user_id: 'x' }) })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.code).toBe('VALIDATION_FAILED');
        expect(response.body.request_id).toBeTypeOf('string');
      });
  });

  test('error envelope shape is stable', async () => {
    const { client } = createHarness();
    const session = await socialSignIn(client, {
      providerUserId: 'contract-underage',
      email: 'contract-underage@example.com'
    });

    const response = await completeOnboarding(client, session, {
      birthDate: '2010-01-01',
      deviceId: 'device-contract-underage'
    }).expect(400);

    expect(response.body.error).toEqual(
      expect.objectContaining({
        code: 'AGE_GATE_FAILED',
        message: expect.any(String),
        details: expect.any(Object)
      })
    );
    expect(response.body.request_id).toBeTypeOf('string');
  });

  test('auth collision returns ACCOUNT_EXISTS_DIFFERENT_PROVIDER', async () => {
    const { client } = createHarness();

    await client
      .post('/api/auth/social')
      .set('Idempotency-Key', 'idem-contract-provider-a')
      .send({
        provider: 'google',
        provider_token: JSON.stringify({ provider_user_id: 'contract-google', email: 'same@example.com' })
      })
      .expect(200);

    const collision = await client
      .post('/api/auth/social')
      .set('Idempotency-Key', 'idem-contract-provider-b')
      .send({
        provider: 'apple',
        provider_token: JSON.stringify({ provider_user_id: 'contract-apple', email: 'same@example.com' })
      })
      .expect(409);

    expect(collision.body.error.code).toBe('ACCOUNT_EXISTS_DIFFERENT_PROVIDER');
  });

  test('pagination contract includes items and next_cursor', async () => {
    const { client } = createHarness();
    const session = await socialSignIn(client, {
      providerUserId: 'contract-pagination',
      email: 'contract-pagination@example.com'
    });

    await completeOnboarding(client, session, { deviceId: 'device-contract-pagination' }).expect(200);
    await verifyPhone(client, session);

    const result = await client
      .get('/api/notifications')
      .set('Authorization', `Bearer ${session.accessToken}`)
      .expect(200);

    expect(result.body).toEqual(
      expect.objectContaining({
        items: expect.any(Array),
        request_id: expect.any(String)
      })
    );
    expect(result.body.next_cursor === null || typeof result.body.next_cursor === 'string').toBe(true);
  });

  test('admin resolve contract requires evidence and reason', async () => {
    const harness = createHarness();
    const { client, engine } = harness;
    let now = new Date('2026-02-14T00:00:00.000Z');
    engine.setNowProvider(() => now);

    const admin = await adminLogin(client, 'super@example.com', 'super-pass');
    const user = await socialSignIn(client, {
      providerUserId: 'contract-resolve-user',
      email: 'contract-resolve-user@example.com'
    });
    await completeOnboarding(client, user, { deviceId: 'device-contract-resolve' }).expect(200);
    await verifyPhone(client, user);

    const marketId = await createOpenMarket(client, admin, {
      closeAt: '2026-02-14T01:00:00.000Z',
      resolutionDate: '2026-02-14T02:00:00.000Z'
    });
    const optionA = await findOptionId(client, marketId, 'A');

    await client
      .post('/api/trades/quote')
      .set('Authorization', `Bearer ${user.accessToken}`)
      .send({ option_id: optionA, side: 'buy', shares: 1 })
      .expect(200);

    now = new Date('2026-02-14T01:30:00.000Z');
    engine.closeDueMarkets();

    now = new Date('2026-02-14T02:30:00.000Z');

    await client
      .post(`/api/admin/markets/${marketId}/resolve`)
      .set('Authorization', `Bearer ${admin.accessToken}`)
      .set('Idempotency-Key', 'idem-contract-resolve-missing')
      .send({
        winning_option_id: optionA,
        resolution_note: 'missing evidence',
        reason: '',
        evidence: []
      })
      .expect(400)
      .expect((response) => {
        expect(response.body.error.code).toBe('VALIDATION_FAILED');
      });
  });
});
