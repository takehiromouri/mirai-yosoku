import request, { Test } from 'supertest';
import { createApiApp } from '../../apps/api/src/app.js';
import { Phase1Engine } from '@core/engine';

type HttpClient = ReturnType<typeof request>;

export interface UserSession {
  userId: string;
  accessToken: string;
  refreshToken: string;
}

export interface AdminSession {
  accessToken: string;
  refreshToken: string;
}

export interface TestHarness {
  engine: Phase1Engine;
  client: HttpClient;
}

export function createHarness(): TestHarness {
  const engine = new Phase1Engine();
  const app = createApiApp(engine);
  return {
    engine,
    client: request(app)
  };
}

export async function socialSignIn(
  client: HttpClient,
  input: { providerUserId: string; email?: string }
): Promise<UserSession> {
  const providerToken = JSON.stringify({
    provider_user_id: input.providerUserId,
    email: input.email
  });

  const response = await client
    .post('/api/auth/social')
    .set('Idempotency-Key', `idem-social-${input.providerUserId}`)
    .send({
      provider: 'google',
      provider_token: providerToken
    })
    .expect(200);

  return {
    userId: response.body.user.id as string,
    accessToken: response.body.access_token as string,
    refreshToken: response.body.refresh_token as string
  };
}

export function completeOnboarding(
  client: HttpClient,
  session: UserSession,
  input: {
    displayName?: string;
    birthDate?: string;
    gender?: 'male' | 'female' | 'no_answer';
    deviceId?: string;
    inviteCode?: string;
  } = {}
): Test {
  const requestBuilder = client
    .post('/api/onboarding/complete')
    .set('Authorization', `Bearer ${session.accessToken}`)
    .set('Idempotency-Key', `idem-onboarding-${session.userId}-${input.birthDate ?? '2000-01-01'}`)
    .send({
      display_name: input.displayName ?? 'ユーザー',
      avatar_url: 'https://example.com/avatar.png',
      gender: input.gender ?? 'no_answer',
      birth_date: input.birthDate ?? '2000-01-01',
      invite_code: input.inviteCode
    });

  if (input.deviceId) {
    requestBuilder.set('X-Device-Id', input.deviceId);
  }

  return requestBuilder;
}

export async function verifyPhone(
  client: HttpClient,
  session: UserSession,
  phoneE164 = '+819011112222'
): Promise<void> {
  const start = await client
    .post('/api/phone/start')
    .set('Authorization', `Bearer ${session.accessToken}`)
    .set('Idempotency-Key', `idem-phone-start-${session.userId}`)
    .send({ phone_e164: phoneE164 })
    .expect(200);

  const verificationId = start.body.verification_id as string;

  await client
    .post('/api/phone/confirm')
    .set('Authorization', `Bearer ${session.accessToken}`)
    .set('Idempotency-Key', `idem-phone-confirm-${session.userId}`)
    .send({ verification_id: verificationId, otp: '123456' })
    .expect(200);
}

export async function adminLogin(
  client: HttpClient,
  email: string,
  password: string
): Promise<AdminSession> {
  const loginResponse = await client
    .post('/api/admin/auth/login')
    .set('Idempotency-Key', `idem-admin-login-${email}`)
    .send({ email, password })
    .expect(200);

  const accessToken = loginResponse.body.access_token as string;
  const refreshToken = loginResponse.body.refresh_token as string;

  return {
    accessToken,
    refreshToken
  };
}

export async function createOpenMarket(
  client: HttpClient,
  admin: AdminSession,
  input: {
    closeAt: string;
    resolutionDate: string;
    options?: Array<{ label: string; display_order: number }>;
  }
): Promise<string> {
  const response = await client
    .post('/api/admin/markets')
    .set('Authorization', `Bearer ${admin.accessToken}`)
    .set('Idempotency-Key', `idem-admin-market-${Date.now()}-${Math.random()}`)
    .send({
      title: 'Test market',
      description: 'Who wins?',
      category: 'top',
      options: input.options ?? [
        { label: 'A', display_order: 1 },
        { label: 'B', display_order: 2 }
      ],
      b_points: 500,
      close_at: input.closeAt,
      resolution_date: input.resolutionDate,
      resolution_criteria: 'official source',
      resolution_source_hint: 'https://example.com/result',
      status: 'open',
      reason: 'create test market'
    })
    .expect(200);

  return response.body.market_id as string;
}

export async function findOptionId(
  client: HttpClient,
  marketId: string,
  label: string
): Promise<string> {
  const detail = await client.get(`/api/markets/${marketId}`).expect(200);
  const option = (detail.body.options as Array<{ option_id: string; label: string }>).find(
    (candidate) => candidate.label === label
  );
  if (!option) {
    throw new Error(`Missing option label ${label}`);
  }
  return option.option_id;
}

export function quoteAndTradeBuy(
  client: HttpClient,
  session: UserSession,
  optionId: string,
  shares: number,
  idempotencyKey: string
): Test {
  return client
    .post('/api/trades')
    .set('Authorization', `Bearer ${session.accessToken}`)
    .set('Idempotency-Key', idempotencyKey)
    .send({
      option_id: optionId,
      side: 'buy',
      shares,
      max_cost_points: 1_000_000
    });
}

export function closeDueMarkets(engine: Phase1Engine): void {
  engine.closeDueMarkets();
}
