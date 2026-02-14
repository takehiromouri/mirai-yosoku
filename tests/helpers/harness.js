import crypto from 'node:crypto';
import request from 'supertest';
import { createApiApp } from '../../apps/api/src/app.js';
import { Phase1Engine } from '../../packages/core/src/engine.js';

export function idempotencyKey() {
  return crypto.randomUUID();
}

export function authHeader(token) {
  return `Bearer ${token}`;
}

export function createHarness(configOverrides = {}) {
  const engine = new Phase1Engine({
    allowlistStrictMode: false,
    ffEnableEventIngestion: false,
    ...configOverrides
  });
  const app = createApiApp(engine);
  const client = request(app);
  return { engine, app, client };
}

export async function signInUser(client, providerUserId, provider = 'google') {
  const response = await client
    .post('/api/auth/social')
    .set('Idempotency-Key', idempotencyKey())
    .send({
      provider,
      provider_token: JSON.stringify({
        provider_user_id: providerUserId,
        email: `${providerUserId}@example.com`
      })
    });
  return {
    response,
    accessToken: response.body.access_token,
    refreshToken: response.body.refresh_token,
    userId: response.body.user?.id
  };
}

export async function completeOnboarding(client, accessToken, body, deviceId) {
  return client
    .post('/api/onboarding/complete')
    .set('Authorization', authHeader(accessToken))
    .set('Idempotency-Key', idempotencyKey())
    .set('X-Device-Id', deviceId ?? '')
    .send(body);
}

export async function verifyPhone(client, accessToken, phone = '+819012341234') {
  const start = await client
    .post('/api/phone/start')
    .set('Authorization', authHeader(accessToken))
    .set('Idempotency-Key', idempotencyKey())
    .send({ phone_e164: phone });
  const verificationId = start.body.verification_id;
  const confirm = await client
    .post('/api/phone/confirm')
    .set('Authorization', authHeader(accessToken))
    .set('Idempotency-Key', idempotencyKey())
    .send({ verification_id: verificationId, otp: '123456' });
  return { start, confirm, verificationId };
}

export async function loginAdmin(client, email, password) {
  const response = await client
    .post('/api/admin/auth/login')
    .set('Idempotency-Key', idempotencyKey())
    .send({ email, password });
  return {
    response,
    accessToken: response.body.access_token,
    refreshToken: response.body.refresh_token
  };
}

export async function createMarket(client, adminAccessToken, input = {}) {
  const now = new Date();
  const closeAt = input.close_at ?? new Date(now.getTime() + 60 * 60 * 1000).toISOString();
  const resolutionDate = input.resolution_date ?? new Date(now.getTime() + 2 * 60 * 60 * 1000).toISOString();
  const createResponse = await client
    .post('/api/admin/markets')
    .set('Authorization', authHeader(adminAccessToken))
    .set('Idempotency-Key', idempotencyKey())
    .send({
      title: input.title ?? `market-${crypto.randomUUID().slice(0, 8)}`,
      description: input.description ?? 'integration market',
      category: input.category ?? 'sports',
      options: input.options ?? [
        { label: 'はい', display_order: 1 },
        { label: 'いいえ', display_order: 2 }
      ],
      close_at: closeAt,
      resolution_date: resolutionDate,
      resolution_criteria: input.resolution_criteria ?? 'official result',
      resolution_source_hint: input.resolution_source_hint ?? 'https://example.com/result',
      status: input.status ?? 'open',
      reason: input.reason ?? 'integration setup'
    });
  const marketId = createResponse.body.market_id;
  const detailResponse = await client.get(`/api/markets/${marketId}`);
  return {
    createResponse,
    detailResponse,
    marketId,
    options: detailResponse.body.options
  };
}

export async function quoteTrade(client, accessToken, optionId, side, shares) {
  return client
    .post('/api/trades/quote')
    .set('Authorization', authHeader(accessToken))
    .send({
      option_id: optionId,
      side,
      shares
    });
}

export async function executeTrade(client, accessToken, body) {
  return client
    .post('/api/trades')
    .set('Authorization', authHeader(accessToken))
    .set('Idempotency-Key', idempotencyKey())
    .send(body);
}
