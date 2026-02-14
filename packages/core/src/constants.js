export const PAYOUT_POINTS_PER_SHARE = 100;
export const DEFAULT_B_POINTS = 500;
export const MIN_B_POINTS = 200;
export const MAX_B_POINTS = 2000;
export const MIN_SHARES_PER_TRADE = 1;
export const MAX_SHARES_PER_TRADE = 20;
export const MAX_SHARES_PER_USER_PER_MARKET = 50;
export const ACCESS_TOKEN_TTL_SECONDS = 900;
export const REFRESH_TOKEN_TTL_DAYS = 30;
export const INITIAL_GRANT_POINTS = 500;
export const JST_TIMEZONE = 'Asia/Tokyo';
export const REQUIRED_ANALYTICS_FIELDS = [
    'event_id',
    'session_id',
    'screen_id',
    'timestamp_utc',
    'platform',
    'app_version',
    'auth_state',
    'user_id'
];
export const FORBIDDEN_ANALYTICS_FIELDS = [
    'phone',
    'phone_e164',
    'otp',
    'provider_token',
    'refresh_token',
    'access_token'
];
export const NOT_IN_PHASE_1 = 'NOT_IN_PHASE_1';