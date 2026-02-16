export type Provider = 'google' | 'apple';

export interface UserSession {
  accessToken: string;
  refreshToken: string;
  userId: string;
  onboardingCompleted: boolean;
  phoneVerified: boolean;
}

export interface MeResponse {
  id: string;
  display_name: string;
  avatar_url?: string;
  gender: 'male' | 'female' | 'no_answer';
  birth_date: string;
  age_gate_passed: boolean;
  phone_verified: boolean;
  phone_e164_masked?: string;
  balances: {
    points: number;
    points_debt: number;
  };
  rank_summary: {
    daily: number;
    weekly: number;
    monthly: number;
  };
  request_id: string;
}

export interface MarketListItem {
  id: string;
  title: string;
  category: string;
  status: string;
  close_at: string;
  participants: number;
  comments_count: number;
  source_label: string;
  options: Array<{
    option_id: string;
    label: string;
    probability: number;
    price_points_per_share: number;
  }>;
}

export interface MarketListResponse {
  items: MarketListItem[];
  next_cursor: string | null;
  request_id: string;
}

export interface MarketDetailResponse {
  id: string;
  title: string;
  description: string;
  category: string;
  status: string;
  close_at: string;
  source_label: string;
  resolution_date: string;
  resolution_criteria: string;
  resolution_source: string;
  options: Array<{
    option_id: string;
    label: string;
    q_points: number;
    probability: number;
    price_points_per_share: number;
  }>;
  participants?: number;
  user_position: {
    option_id: string;
    shares: number;
  } | null;
  request_id: string;
}

export interface MarketHistoryResponse {
  market_id: string;
  range: '1D' | '1W' | '1M' | 'ALL';
  points: Array<{
    snapshot_at: string;
    b_points: number;
    options: Array<{
      option_id: string;
      q_points: number;
      probability: number;
      price_points_per_share: number;
    }>;
  }>;
  request_id: string;
}

export interface TradeQuoteResponse {
  quote: {
    side: 'buy' | 'sell';
    shares: number;
    cost_points?: number;
    proceeds_points?: number;
    price_points_per_share: number;
    amm_version: number;
  };
  request_id: string;
}

export interface TradeExecuteResponse {
  trade: {
    id: string;
    market_id: string;
    option_id: string;
    side: 'buy' | 'sell';
    shares: number;
    cost_points?: number;
    proceeds_points?: number;
    created_at: string;
    amm_version: number;
  };
  position: {
    market_id: string;
    option_id: string;
    shares: number;
  };
  balance: {
    points: number;
    points_debt: number;
  };
  request_id: string;
}

export interface PositionsResponse {
  items: Array<{
    market_id: string;
    market_title: string;
    option_label: string;
    shares: number;
    avg_price_points_per_share?: number;
    updated_at?: string;
    settled_at?: string;
    result_type?: 'resolved' | 'voided' | 'corrected';
    settlement_payout_points?: number;
    void_payout_points?: number;
    net_points?: number;
  }>;
  next_cursor: string | null;
  request_id: string;
}

export interface AuthResponse {
  access_token: string;
  refresh_token: string;
  expires_in_seconds: number;
  user: {
    id: string;
    onboarding_completed: boolean;
    phone_verified: boolean;
  };
  request_id: string;
}

export interface OnboardingResponse {
  onboarding_completed: boolean;
  initial_grant: {
    applied: boolean;
    amount_points: number;
    reason_code:
      | 'APPLIED'
      | 'INITIAL_GRANT_NOT_ELIGIBLE_DEVICE'
      | 'INITIAL_GRANT_DEVICE_ID_REQUIRED'
      | 'INITIAL_GRANT_ALREADY_APPLIED_USER';
  };
  balances: {
    points: number;
    points_debt: number;
  };
  request_id: string;
}

export interface ReferralCodeResponse {
  code: string;
  request_id: string;
}

export type NotificationType = 'trade_result' | 'market_closing' | 'points_received' | 'system';

export interface NotificationItem {
  id: string;
  type: NotificationType;
  title: string;
  body: string;
  read: boolean;
  created_at: string; // ISO 8601
  target_market_id?: string; // optional deep link
}

export interface NotificationListResponse {
  items: NotificationItem[];
  next_cursor: string | null;
  request_id: string;
}
