export class AppError extends Error {
    code;
    status;
    details;
    constructor(code, message, status = 400, details = {}) {
        super(message);
        this.code = code;
        this.status = status;
        this.details = details;
    }
}
export const errorStatusMap = {
    UNAUTHENTICATED: 401,
    UNAUTHORIZED: 403,
    VALIDATION_FAILED: 400,
    AGE_GATE_FAILED: 400,
    MARKET_NOT_FOUND: 404,
    MARKET_NOT_OPEN: 400,
    MARKET_BETTING_CLOSED: 400,
    MARKET_NOT_RESOLVABLE_YET: 400,
    INSUFFICIENT_BALANCE: 400,
    IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY: 409,
    INVALID_STATE_TRANSITION: 400,
    PHONE_NOT_VERIFIED: 400,
    PHONE_COUNTRY_NOT_SUPPORTED: 400,
    INITIAL_GRANT_DEVICE_ID_REQUIRED: 400,
    INITIAL_GRANT_NOT_ELIGIBLE_DEVICE: 400,
    ACCOUNT_EXISTS_DIFFERENT_PROVIDER: 409,
    RATE_LIMITED: 429,
    TRADING_CLOSED: 400,
    SLIPPAGE_EXCEEDED: 400,
    INSUFFICIENT_SHARES: 400,
    POSITION_SIDE_CONFLICT: 400,
    TRADE_LIMIT_EXCEEDED: 400,
    POINTS_DEBT_PRESENT: 400,
    CANDIDATE_NOT_FOUND: 404,
    CANDIDATE_INVALID_STATE: 400,
    PHONE_VERIFICATION_NOT_FOUND: 404
};
export function toAppError(cause) {
    if (cause instanceof AppError) {
        return cause;
    }
    return new AppError('VALIDATION_FAILED', 'Unexpected error', 400);
}