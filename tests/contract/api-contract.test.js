import { describe, expect, it } from 'vitest';
import { canonicalTabs, mobileScreenContracts } from '../../apps/mobile/src/screenContracts.js';
import {
  authHeader,
  completeOnboarding,
  createHarness,
  createMarket,
  idempotencyKey,
  loginAdmin,
  signInUser
} from '../helpers/harness.js';

const onboardingBody = {
  display_name: '契約テストユーザー',
  gender: 'no_answer',
  birth_date: '1995-01-01'
};

describe('API contract envelopes', () => {
  it('returns auth social response with required fields', async () => {
    const { client } = createHarness();
    const response = await client
      .post('/api/auth/social')
      .set('Idempotency-Key', idempotencyKey())
      .send({
        provider: 'google',
        provider_token: JSON.stringify({ provider_user_id: 'contract-user', email: 'contract@example.com' })
      });

    expect(response.status).toBe(200);
    expect(response.body).toHaveProperty('access_token');
    expect(response.body).toHaveProperty('refresh_token');
    expect(response.body).toHaveProperty('expires_in_seconds');
    expect(response.body).toHaveProperty('user.id');
    expect(response.body).toHaveProperty('request_id');
  });

  it('returns standard error envelope', async () => {
    const { client } = createHarness();
    const response = await client
      .post('/api/auth/social')
      .set('Idempotency-Key', idempotencyKey())
      .send({
        provider: 'google',
        provider_token: ''
      });

    expect(response.status).toBe(400);
    expect(response.body).toHaveProperty('error.code');
    expect(response.body).toHaveProperty('error.message');
    expect(response.body).toHaveProperty('error.details');
    expect(response.body).toHaveProperty('request_id');
  });

  it('supports cursor pagination response shape on list endpoints', async () => {
    const { client } = createHarness();
    const admin = await loginAdmin(client, 'market@example.com', 'market-pass');
    await createMarket(client, admin.accessToken);
    await createMarket(client, admin.accessToken);

    const response = await client.get('/api/markets?limit=1');
    expect(response.status).toBe(200);
    expect(Array.isArray(response.body.items)).toBe(true);
    expect(response.body.items).toHaveLength(1);
    expect(response.body).toHaveProperty('next_cursor');
    expect(response.body).toHaveProperty('request_id');
  });
});

describe('Mobile/backend interface contract', () => {
  it('maintains canonical tabs and route contracts', () => {
    expect(canonicalTabs).toEqual(['Home', 'History', 'My Page']);
    expect(mobileScreenContracts.map((screen) => screen.route)).toEqual(
      expect.arrayContaining(['/home', '/history', '/my', '/markets/[id]'])
    );
  });

  it('exposes my-page contract fields via /api/users/me', async () => {
    const { client } = createHarness();
    const user = await signInUser(client, 'contract-user-2');
    await completeOnboarding(client, user.accessToken, onboardingBody, 'contract-device');

    const me = await client.get('/api/users/me').set('Authorization', authHeader(user.accessToken));
    expect(me.status).toBe(200);
    expect(me.body).toHaveProperty('balances.points');
    expect(me.body).toHaveProperty('balances.points_debt');
    expect(me.body).toHaveProperty('rank_summary.daily');
    expect(me.body).toHaveProperty('rank_summary.weekly');
    expect(me.body).toHaveProperty('rank_summary.monthly');
    expect(me.body).toHaveProperty('request_id');
  });
});

describe('Analytics contract', () => {
  it('accepts valid analytics events and rejects forbidden fields', async () => {
    const { client } = createHarness();
    const user = await signInUser(client, 'analytics-user');
    const validEvent = {
      event_id: 'event-1',
      session_id: 'session-1',
      screen_id: 'home',
      event_name: 'screen_view_home',
      timestamp_utc: new Date().toISOString(),
      platform: 'ios',
      app_version: '0.1.0',
      auth_state: 'authenticated',
      user_id: user.userId
    };
    const accepted = await client
      .post('/api/analytics/events')
      .set('Authorization', authHeader(user.accessToken))
      .send({ events: [validEvent] });
    expect(accepted.status).toBe(200);
    expect(accepted.body.accepted).toBe(1);
    expect(accepted.body.validation.missing_field_rate).toBe(0);

    const forbidden = await client
      .post('/api/analytics/events')
      .set('Authorization', authHeader(user.accessToken))
      .send({
        events: [
          {
            ...validEvent,
            event_id: 'event-2',
            phone_e164: '+819011111111'
          }
        ]
      });
    expect(forbidden.status).toBe(400);
    expect(forbidden.body.error.code).toBe('VALIDATION_FAILED');
  });
});
