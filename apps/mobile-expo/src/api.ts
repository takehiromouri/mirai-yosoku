import type {
  AuthResponse,
  MarketDetailResponse,
  MarketHistoryResponse,
  MarketListResponse,
  MeResponse,
  OnboardingResponse,
  PositionsResponse,
  Provider,
  ReferralCodeResponse,
  TradeExecuteResponse,
  TradeQuoteResponse
} from './types';
import { createId } from './ids';

export class ApiError extends Error {
  code: string;
  requestId: string | null;
  details: unknown;

  constructor(code: string, message: string, requestId: string | null, details: unknown) {
    super(message);
    this.code = code;
    this.requestId = requestId;
    this.details = details;
  }
}

type RequestOptions = {
  method?: 'GET' | 'POST' | 'PUT';
  body?: unknown;
  token?: string;
  idempotent?: boolean;
  headers?: Record<string, string>;
};

export class MobileApiClient {
  baseUrl: string;

  constructor(baseUrl: string) {
    this.baseUrl = baseUrl.replace(/\/$/, '');
  }

  private async request<T>(path: string, options: RequestOptions = {}) {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      ...(options.headers ?? {})
    };

    if (options.token) {
      headers.Authorization = `Bearer ${options.token}`;
    }

    if (options.idempotent) {
      headers['Idempotency-Key'] = createId();
    }

    const response = await fetch(`${this.baseUrl}${path}`, {
      method: options.method ?? 'GET',
      headers,
      body: options.body ? JSON.stringify(options.body) : undefined
    });

    const body = await response.json().catch(() => ({}));

    if (!response.ok) {
      const fallback = response.status >= 500 ? 'サーバーエラーが発生しました。' : 'リクエストに失敗しました。';
      const message = typeof body?.error?.message === 'string' ? body.error.message : fallback;
      throw new ApiError(body?.error?.code ?? 'REQUEST_FAILED', message, body?.request_id ?? null, body?.error?.details);
    }

    return body as T;
  }

  authSocial(provider: Provider, providerUserId: string, inviteCode?: string) {
    const providerToken = JSON.stringify({
      provider_user_id: providerUserId,
      email: `${providerUserId}@example.com`
    });

    return this.request<AuthResponse>('/api/auth/social', {
      method: 'POST',
      idempotent: true,
      body: {
        provider,
        provider_token: providerToken,
        invite_code: inviteCode || undefined
      }
    });
  }

  onboardingComplete(
    token: string,
    body: {
      display_name: string;
      gender: 'male' | 'female' | 'no_answer';
      birth_date: string;
      device_id: string;
    }
  ) {
    return this.request<OnboardingResponse>('/api/onboarding/complete', {
      method: 'POST',
      token,
      idempotent: true,
      headers: {
        'X-Device-Id': body.device_id
      },
      body: {
        display_name: body.display_name,
        gender: body.gender,
        birth_date: body.birth_date
      }
    });
  }

  phoneStart(token: string, phoneE164: string) {
    return this.request<{ verification_id: string; request_id: string }>('/api/phone/start', {
      method: 'POST',
      token,
      idempotent: true,
      body: {
        phone_e164: phoneE164
      }
    });
  }

  phoneConfirm(token: string, verificationId: string, otp: string) {
    return this.request<{ phone_verified: boolean; request_id: string }>('/api/phone/confirm', {
      method: 'POST',
      token,
      idempotent: true,
      body: {
        verification_id: verificationId,
        otp
      }
    });
  }

  me(token: string) {
    return this.request<MeResponse>('/api/users/me', { token });
  }

  listMarkets(token: string | null, category?: string, sort: 'recommended' | 'closing_soon' | 'most_participants' | 'newest' = 'recommended') {
    const params = new URLSearchParams();
    params.set('sort', sort);
    if (category && category !== 'all') {
      params.set('category', category);
    }

    return this.request<MarketListResponse>(`/api/markets?${params.toString()}`, {
      token: token ?? undefined
    });
  }

  marketDetail(marketId: string, token?: string) {
    return this.request<MarketDetailResponse>(`/api/markets/${marketId}`, {
      token
    });
  }

  marketHistory(marketId: string, range: '1D' | '1W' | '1M' | 'all' | 'ALL') {
    const normalizedRange = range === 'all' ? 'ALL' : range;
    return this.request<MarketHistoryResponse>(`/api/markets/${marketId}/history?range=${normalizedRange}`);
  }

  quoteTrade(token: string, optionId: string, side: 'buy' | 'sell', shares: number) {
    return this.request<TradeQuoteResponse>('/api/trades/quote', {
      method: 'POST',
      token,
      body: {
        option_id: optionId,
        side,
        shares
      }
    });
  }

  executeTrade(
    token: string,
    payload: {
      optionId: string;
      side: 'buy' | 'sell';
      shares: number;
      maxCostPoints?: number;
      minProceedsPoints?: number;
    }
  ) {
    return this.request<TradeExecuteResponse>('/api/trades', {
      method: 'POST',
      token,
      idempotent: true,
      body: {
        option_id: payload.optionId,
        side: payload.side,
        shares: payload.shares,
        max_cost_points: payload.maxCostPoints,
        min_proceeds_points: payload.minProceedsPoints
      }
    });
  }

  positionsParticipating(token: string) {
    return this.request<PositionsResponse>('/api/positions/participating?limit=20', {
      token
    });
  }

  positionsResults(token: string) {
    return this.request<PositionsResponse>('/api/positions/results?limit=20', {
      token
    });
  }

  referralCode(token: string) {
    return this.request<ReferralCodeResponse>('/api/referral/code', {
      token
    });
  }

  updateProfile(token: string, payload: { displayName: string; gender: 'male' | 'female' | 'no_answer' }) {
    return this.request<{ ok: boolean; request_id: string }>('/api/users/me/profile', {
      method: 'PUT',
      token,
      idempotent: true,
      body: {
        display_name: payload.displayName,
        gender: payload.gender
      }
    });
  }

  applyReferralCode(token: string, code: string) {
    return this.request<{ applied: boolean; request_id: string }>('/api/referral/apply', {
      method: 'POST',
      token,
      idempotent: true,
      body: {
        code
      }
    });
  }

  analyticsEvents(token: string | null, events: Record<string, unknown>[]) {
    return this.request<{ accepted: number; request_id: string }>('/api/analytics/events', {
      method: 'POST',
      token: token ?? undefined,
      body: {
        events
      }
    });
  }
}
