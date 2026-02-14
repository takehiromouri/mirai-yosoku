import request from 'supertest';
import { idempotencyKey } from './create-test-app.js';

export async function signInUser(app, providerUserId = `user-${crypto.randomUUID()}`) {
  const response = await request(app)
    .post('/api/auth/social')
    .set('Idempotency-Key', idempotencyKey())
    .send({
      provider: 'google',
      provider_token: JSON.stringify({ provider_user_id: providerUserId, email: `${providerUserId}@example.com` })
    });

  if (response.status !== 200) {
    throw new Error(`signInUser failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  return response.body;
}

export async function completeOnboarding(app, accessToken, deviceId = `device-${crypto.randomUUID()}`) {
  return request(app)
    .post('/api/onboarding/complete')
    .set('Authorization', `Bearer ${accessToken}`)
    .set('Idempotency-Key', idempotencyKey())
    .set('X-Device-Id', deviceId)
    .send({
      display_name: 'テストユーザー',
      gender: 'no_answer',
      birth_date: '1995-01-01'
    });
}

export async function verifyPhone(app, accessToken, phone = '+819012341234') {
  const start = await request(app)
    .post('/api/phone/start')
    .set('Authorization', `Bearer ${accessToken}`)
    .set('Idempotency-Key', idempotencyKey())
    .send({ phone_e164: phone });

  if (start.status !== 200) {
    throw new Error(`phone start failed: ${start.status}`);
  }

  const confirm = await request(app)
    .post('/api/phone/confirm')
    .set('Authorization', `Bearer ${accessToken}`)
    .set('Idempotency-Key', idempotencyKey())
    .send({
      verification_id: start.body.verification_id,
      otp: '123456'
    });

  return confirm;
}

export async function loginAdmin(app, email = 'super@example.com', password = 'super-pass') {
  const response = await request(app)
    .post('/api/admin/auth/login')
    .set('Idempotency-Key', idempotencyKey())
    .send({ email, password });

  if (response.status !== 200) {
    throw new Error(`admin login failed: ${response.status}`);
  }

  return response.body;
}

export async function createPublishedMarket(app, adminAccessToken, overrides = {}) {
  const closeAt = overrides.closeAt ?? new Date(Date.now() + 30_000).toISOString();
  const resolutionDate = overrides.resolutionDate ?? new Date(Date.now() + 60_000).toISOString();

  const response = await request(app)
    .post('/api/admin/markets')
    .set('Authorization', `Bearer ${adminAccessToken}`)
    .set('Idempotency-Key', idempotencyKey())
    .send({
      title: overrides.title ?? 'テストマーケット',
      description: overrides.description ?? 'integration test market',
      category: overrides.category ?? 'top',
      options:
        overrides.options ?? [
          { label: 'はい', display_order: 1 },
          { label: 'いいえ', display_order: 2 }
        ],
      close_at: closeAt,
      resolution_date: resolutionDate,
      resolution_criteria: 'official source',
      resolution_source_hint: 'https://example.com/news/market',
      status: 'open',
      reason: 'integration publish'
    });

  if (response.status !== 200) {
    throw new Error(`create market failed: ${response.status} ${JSON.stringify(response.body)}`);
  }

  const marketId = response.body.market_id;
  const detail = await request(app).get(`/api/markets/${marketId}`);
  return {
    marketId,
    options: detail.body.options,
    closeAt,
    resolutionDate
  };
}

export async function tradeQuote(app, accessToken, optionId, side = 'buy', shares = 5) {
  return request(app)
    .post('/api/trades/quote')
    .set('Authorization', `Bearer ${accessToken}`)
    .send({ option_id: optionId, side, shares });
}

export async function executeTrade(app, accessToken, optionId, side = 'buy', shares = 5, quoteBody) {
  const body = {
    option_id: optionId,
    side,
    shares
  };

  if (side === 'buy') {
    const quoted = quoteBody?.quote?.cost_points ?? 0;
    body.max_cost_points = quoted + Math.max(5, Math.ceil(quoted * 0.02));
  } else {
    const quoted = quoteBody?.quote?.proceeds_points ?? 0;
    body.min_proceeds_points = quoted - Math.max(5, Math.ceil(quoted * 0.02));
  }

  return request(app)
    .post('/api/trades')
    .set('Authorization', `Bearer ${accessToken}`)
    .set('Idempotency-Key', idempotencyKey())
    .send(body);
}
