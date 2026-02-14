import { afterEach, beforeEach, describe, expect, it } from 'vitest';
import request from 'supertest';
import { createTestApp, idempotencyKey } from '../helpers/create-test-app.js';
import {
  completeOnboarding,
  createPublishedMarket,
  loginAdmin,
  signInUser,
  verifyPhone
} from '../helpers/flows.js';

describe('API contract', () => {
  let ctx;

  beforeEach(() => {
    ctx = createTestApp();
  });

  afterEach(() => {
    ctx.cleanup();
  });

  it('auth + onboarding response contract includes request_id and grant shape', async () => {
    const signed = await signInUser(ctx.app, 'contract-user-1');
    expect(typeof signed.request_id).toBe('string');

    const onboarding = await completeOnboarding(ctx.app, signed.access_token, 'contract-device-1');
    expect(onboarding.status).toBe(200);
    expect(typeof onboarding.body.request_id).toBe('string');
    expect(typeof onboarding.body.initial_grant.applied).toBe('boolean');
    expect(typeof onboarding.body.balances.points).toBe('number');
  });

  it('markets list + detail contract', async () => {
    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token);

    const list = await request(ctx.app).get('/api/markets?limit=10');
    expect(list.status).toBe(200);
    expect(Array.isArray(list.body.items)).toBe(true);
    expect(typeof list.body.request_id).toBe('string');

    const detail = await request(ctx.app).get(`/api/markets/${market.marketId}`);
    expect(detail.status).toBe(200);
    expect(detail.body.id).toBe(market.marketId);
    expect(Array.isArray(detail.body.options)).toBe(true);
    expect(typeof detail.body.request_id).toBe('string');
  });

  it('trade endpoint contract returns trade + position + balance', async () => {
    const user = await signInUser(ctx.app, 'contract-user-2');
    await completeOnboarding(ctx.app, user.access_token, 'contract-device-2');
    await verifyPhone(ctx.app, user.access_token);

    const admin = await loginAdmin(ctx.app);
    const market = await createPublishedMarket(ctx.app, admin.access_token);
    const optionId = market.options[0].option_id;

    const quote = await request(ctx.app)
      .post('/api/trades/quote')
      .set('Authorization', `Bearer ${user.access_token}`)
      .send({ option_id: optionId, side: 'buy', shares: 5 });

    expect(quote.status).toBe(200);
    expect(typeof quote.body.quote.cost_points).toBe('number');
    expect(typeof quote.body.request_id).toBe('string');

    const trade = await request(ctx.app)
      .post('/api/trades')
      .set('Authorization', `Bearer ${user.access_token}`)
      .set('Idempotency-Key', idempotencyKey())
      .send({
        option_id: optionId,
        side: 'buy',
        shares: 5,
        max_cost_points: quote.body.quote.cost_points + 50
      });

    expect(trade.status).toBe(200);
    expect(typeof trade.body.trade.id).toBe('string');
    expect(typeof trade.body.position.shares).toBe('number');
    expect(typeof trade.body.balance.points).toBe('number');
    expect(typeof trade.body.request_id).toBe('string');
  });

  it('analytics ingest contract validates required fields', async () => {
    const response = await request(ctx.app)
      .post('/api/analytics/events')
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
            auth_state: 'anonymous',
            user_id: null
          }
        ]
      });

    expect(response.status).toBe(200);
    expect(response.body.accepted).toBe(1);
    expect(response.body.validation.missing_field_rate).toBe(0);
    expect(Array.isArray(response.body.validation.forbidden_field_hits)).toBe(true);
  });
});
