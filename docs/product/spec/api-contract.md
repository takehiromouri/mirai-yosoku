# API Contract (Phase 1)

This document defines the stable HTTP contract for all Phase 1 endpoints listed in `/Users/tank/Code/mirai-yosoku/docs/spec.md`.

## Global API rules
- Base path: `/api`.
- All timestamps are UTC ISO strings.
- All amount fields are integers.
- All state-changing requests must include `Idempotency-Key` unless explicitly marked as exempt below.
- All responses include `request_id`.
- List endpoints use cursor pagination when data can grow.

## Standard envelope

### Error shape
```json
{
  "error": {
    "code": "INSUFFICIENT_BALANCE",
    "message": "Not enough points.",
    "details": {}
  },
  "request_id": "..."
}
```

### Required error codes
- `UNAUTHENTICATED`
- `UNAUTHORIZED`
- `VALIDATION_FAILED`
- `AGE_GATE_FAILED`
- `MARKET_NOT_FOUND`
- `MARKET_NOT_OPEN`
- `MARKET_BETTING_CLOSED`
- `MARKET_NOT_RESOLVABLE_YET`
- `INSUFFICIENT_BALANCE`
- `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY`
- `INVALID_STATE_TRANSITION`
- `PHONE_NOT_VERIFIED`
- `PHONE_COUNTRY_NOT_SUPPORTED`
- `INITIAL_GRANT_DEVICE_ID_REQUIRED`
- `INITIAL_GRANT_NOT_ELIGIBLE_DEVICE`
- `ACCOUNT_EXISTS_DIFFERENT_PROVIDER`
- `RATE_LIMITED`
- `TRADING_CLOSED`
- `SLIPPAGE_EXCEEDED`
- `INSUFFICIENT_SHARES`
- `POSITION_SIDE_CONFLICT`
- `TRADE_LIMIT_EXCEEDED`
- `POINTS_DEBT_PRESENT`
- `CANDIDATE_NOT_FOUND`
- `CANDIDATE_INVALID_STATE`

## Endpoint completeness matrix

| Endpoint | Auth | Idempotency-Key | Cursor | Notes |
|---|---|---|---|---|
| `POST /api/auth/social` | none | required | no | Google/Apple sign-in |
| `POST /api/auth/refresh` | refresh token | required | no | rotates refresh token |
| `POST /api/auth/logout` | user | required | no | revokes current refresh token |
| `POST /api/onboarding/complete` | user | required | no | profile completion + initial grant attempt |
| `GET /api/markets` | optional | no | yes | category/sort listing |
| `GET /api/markets/:id` | optional | no | no | market detail |
| `GET /api/markets/:id/history` | optional | no | no | range-based series |
| `POST /api/trades/quote` | user | no | no | deterministic quote |
| `POST /api/trades` | user | required | no | buy/sell shares |
| `GET /api/positions/participating` | user | no | yes | newest by `updated_at` |
| `GET /api/positions/results` | user | no | yes | newest by `settled_at` |
| `GET /api/users/me` | user | no | no | profile + balances |
| `PUT /api/users/me/profile` | user | required | no | profile updates |
| `POST /api/users/me/avatar` | user | required | no | avatar upload metadata |
| `GET /api/referral/code` | user | no | no | invite code fetch/create |
| `POST /api/referral/apply` | user | required | no | apply invite code |
| `POST /api/notifications/push-token` | user | required | no | upsert token |
| `GET /api/notifications` | user | no | yes | in-app notifications |
| `POST /api/phone/start` | user | required | no | starts OTP |
| `POST /api/phone/confirm` | user | required | no | confirms OTP |
| `POST /api/admin/auth/login` | none | required | no | admin sign-in |
| `POST /api/admin/auth/refresh` | admin refresh token | required | no | rotates admin refresh token |
| `POST /api/admin/markets` | admin | required | no | create market |
| `PUT /api/admin/markets/:id` | admin | required | no | edit market |
| `POST /api/admin/markets/:id/resolve` | admin | required | no | resolve with evidence |
| `POST /api/admin/markets/:id/void` | admin | required | no | void with reason |
| `POST /api/admin/markets/:id/correct` | admin | required | no | correction workflow |
| `GET /api/admin/candidates` | admin | no | yes | candidate review queue |
| `POST /api/admin/candidates/:id/start-review` | admin | required | no | transition to reviewing |
| `POST /api/admin/candidates/:id/approve` | admin | required | no | transition to approved |
| `POST /api/admin/candidates/:id/reject` | admin | required | no | transition to rejected |
| `POST /api/admin/candidates/:id/convert` | admin | required | no | create market draft from candidate |
| `POST /api/admin/event-sources/:id/disable` | admin | required | no | stop ingestion for source |
| `POST /api/admin/event-sources/:id/enable` | admin | required | no | resume ingestion for source |
| `GET /api/admin/users` | admin | no | no | user lookup for support/super-admin workflows |
| `POST /api/admin/users/:id/adjust-balance` | admin | required | no | break-glass balance adjustment (super-admin only) |

## Pagination contract
- Query params: `cursor` (opaque string), `limit` (default `20`, max `50`).
- Response shape:
```json
{
  "items": [],
  "next_cursor": "opaque-or-null",
  "request_id": "..."
}
```

## Auth endpoints

### `POST /api/auth/social`
Body:
```json
{
  "provider": "google",
  "provider_token": "provider-issued-token",
  "invite_code": "optional"
}
```
- `provider` values: `google`, `apple`.
- On account collision without linked provider return `ACCOUNT_EXISTS_DIFFERENT_PROVIDER`.

Response:
```json
{
  "access_token": "jwt",
  "refresh_token": "opaque",
  "expires_in_seconds": 900,
  "user": {
    "id": "string",
    "onboarding_completed": false,
    "phone_verified": false
  },
  "request_id": "..."
}
```

### `POST /api/auth/refresh`
Body:
```json
{ "refresh_token": "opaque" }
```
Response shape equals `auth/social` token fields.

### `POST /api/auth/logout`
Body:
```json
{ "refresh_token": "opaque" }
```
Response:
```json
{ "ok": true, "request_id": "..." }
```

## Onboarding and initial grant

### `POST /api/onboarding/complete`
Completes onboarding profile and attempts the initial grant in the same request.

Body:
```json
{
  "display_name": "string",
  "avatar_url": "https://...",
  "gender": "no_answer",
  "birth_date": "2000-01-15",
  "invite_code": "optional"
}
```

Validation:
- `display_name`: trimmed length `1..20`.
- `birth_date`: required, `YYYY-MM-DD`.
- `gender`: `male` | `female` | `no_answer`.
- `invite_code`: optional, uppercase alphanumeric, length `6..12`.

Invite code semantics:
- If `invite_code` is present in onboarding completion, server applies referral binding in the same transaction.
- A user can have at most one applied invite code in Phase 1.
- If already applied, request still succeeds and returns `initial_grant` result normally (invite code is treated as no-op).

Behavior:
- Requires authenticated user and `Idempotency-Key`.
- Server computes age in JST and enforces `age >= 18`.
- On pass:
  - marks onboarding as completed,
  - persists profile fields,
  - attempts initial grant atomically and idempotently.
- Grant eligibility rules:
  - at most once per `user_id`,
  - at most once per `device_id_hash` in 24-month window,
  - if `X-Device-Id` is missing, onboarding still completes but grant is not applied.

Response:
```json
{
  "onboarding_completed": true,
  "initial_grant": {
    "applied": false,
    "amount_points": 0,
    "reason_code": "INITIAL_GRANT_DEVICE_ID_REQUIRED"
  },
  "balances": { "points": 0, "points_debt": 0 },
  "request_id": "..."
}
```

`initial_grant.reason_code` values:
- `APPLIED`
- `INITIAL_GRANT_NOT_ELIGIBLE_DEVICE`
- `INITIAL_GRANT_DEVICE_ID_REQUIRED`
- `INITIAL_GRANT_ALREADY_APPLIED_USER`

Failure behavior:
- If age check fails, return `AGE_GATE_FAILED` and do not mark onboarding complete.

## Markets

### `GET /api/markets`
Query:
- `category` optional string
- `sort` optional enum: `recommended`, `closing_soon`, `most_participants`, `newest`
- `cursor` optional opaque string
- `limit` optional integer

Rules:
- User-facing market endpoints never return `status='draft'` markets.

Item shape:
```json
{
  "id": "string",
  "title": "string",
  "category": "string",
  "status": "open",
  "close_at": "2026-02-13T00:00:00Z",
  "participants": 123,
  "comments_count": 0,
  "source_label": "string",
  "options": [
    {
      "option_id": "string",
      "label": "string",
      "probability": 0.55,
      "price_points_per_share": 55
    }
  ]
}
```
Rules:
- `price_points_per_share` values are normalized to sum to `100` across options.
- `probability = price_points_per_share / 100` (consistent display semantics across clients).

### `GET /api/markets/:id`
Response adds:
- `description`, `resolution_date`, `resolution_criteria`, `resolution_source`
- full option list
- user context: `user_position` nullable

### `GET /api/markets/:id/history`
Query:
- `range` enum: `1D`, `1W`, `1M`, `ALL`

Response:
```json
{
  "market_id": "string",
  "range": "1W",
  "points": [
    {
      "snapshot_at": "2026-02-13T00:00:00Z",
      "b_points": 500,
      "options": [
        { "option_id": "string", "q_points": 1200, "probability": 0.65, "price_points_per_share": 65 }
      ]
    }
  ],
  "request_id": "..."
}
```

## Trading (AMM)

### `POST /api/trades/quote`
Returns a deterministic quote for buy/sell without executing the trade.

Body:
```json
{
  "option_id": "string",
  "side": "buy",
  "shares": 5
}
```

Response:
```json
{
  "quote": {
    "side": "buy",
    "shares": 5,
    "cost_points": 275,
    "price_points_per_share": 55,
    "amm_version": 12
  },
  "request_id": "..."
}
```
Notes:
- `amm_version` is a monotonically increasing integer for the market AMM state; it increments on every successful trade.
- Quotes are “as of” the AMM state at the time of execution; clients must use slippage guards to tolerate concurrent trades.

### `POST /api/trades`
Body:
```json
{
  "option_id": "string",
  "side": "buy",
  "shares": 5,
  "max_cost_points": 280
}
```
For sell:
```json
{
  "option_id": "string",
  "side": "sell",
  "shares": 5,
  "min_proceeds_points": 260
}
```

Behavior:
- Reject if unauthenticated.
- Reject if `phone_verified=false` (`PHONE_NOT_VERIFIED`).
- Reject if user has `points_debt > 0` (`POINTS_DEBT_PRESENT`).
- Reject if `now >= close_at` (`TRADING_CLOSED`), regardless of stored market status.
- Enforce per-trade and per-market share limits (`TRADE_LIMIT_EXCEEDED`).
- Enforce single-sided position per market (`POSITION_SIDE_CONFLICT`).
- Compute LMSR cost/proceeds deterministically and apply rounding:
  - buy cost uses `ceil(raw_cost)`
  - sell proceeds uses `floor(raw_proceeds)`
- Enforce slippage:
  - buy: reject if `cost_points > max_cost_points` (`SLIPPAGE_EXCEEDED`)
  - sell: reject if `proceeds_points < min_proceeds_points` (`SLIPPAGE_EXCEEDED`)
- Apply atomic transaction:
  - debit/credit user points
  - update AMM `q_points` for option
  - insert trade row
  - update user position shares

Response:
```json
{
  "trade": {
    "id": "string",
    "market_id": "string",
    "option_id": "string",
    "side": "buy",
    "shares": 5,
    "cost_points": 275,
    "created_at": "2026-02-13T00:00:00Z",
    "amm_version": 13
  },
  "position": {
    "market_id": "string",
    "option_id": "string",
    "shares": 5
  },
  "balance": { "points": 225, "points_debt": 0 },
  "request_id": "..."
}
```

Recommended client defaults:
- Use `POST /api/trades/quote` immediately before `POST /api/trades`.
- For buy: `max_cost_points = quote.cost_points + max(5, ceil(quote.cost_points * 0.02))`
- For sell: `min_proceeds_points = quote.proceeds_points - max(5, ceil(quote.proceeds_points * 0.02))`

## History

### `GET /api/positions/participating`
- Ordered newest first by `updated_at`.
- Includes markets where the user holds `shares > 0` and market is not resolved/voided.

### `GET /api/positions/results`
- Ordered newest first by `settled_at`.
- Includes resolved/voided/corrected markets where the user held any shares at close.

Position list item fields:
- `market_id`, `market_title`, `option_label`, `shares`, `avg_price_points_per_share` (optional), `updated_at`
- results include: `settled_at`, `result_type` (`resolved`|`voided`|`corrected`), `settlement_payout_points`, `void_payout_points`, `net_points`

If `avg_price_points_per_share` is returned (optional in Phase 1), define it as:
- `avg_price_points_per_share = floor(max(net_spend_points, 0) / shares)`
- where `net_spend_points = sum(buy_cost_points) - sum(sell_proceeds_points)` for that market/option
- omit the field if `shares == 0`

## Profile and referral

### `GET /api/users/me`
Response:
- profile fields (`display_name`, `avatar_url`, `gender`, `birth_date`)
- gating fields (`age_gate_passed`, `phone_verified`, `phone_e164_masked`)
- balances (`points`, `points_debt`)
- rank summary (`daily`, `weekly`, `monthly`, nullable)

### `PUT /api/users/me/profile`
Body supports:
```json
{
  "display_name": "string",
  "avatar_url": "string",
  "gender": "no_answer"
}
```
- `display_name` validation matches onboarding (`1..20`, trimmed).
- `gender` values: `male` | `female` | `no_answer`.
- `birth_date` is immutable after onboarding.

### `POST /api/users/me/avatar`
Body:
```json
{ "upload_token": "string" }
```
Response returns finalized `avatar_url`.

### `GET /api/referral/code`
Response:
```json
{ "code": "ABC123", "request_id": "..." }
```

### `POST /api/referral/apply`
Body:
```json
{ "code": "ABC123" }
```
Response:
```json
{ "applied": true, "request_id": "..." }
```
- Idempotent semantics:
  - first successful apply returns `{ "applied": true, ... }`
  - repeated apply for the same user returns `{ "applied": false, ... }` with no mutation

## Notifications

### `POST /api/notifications/push-token`
Body:
```json
{
  "token": "ExpoPushToken[xxxxxxxxxxxxxxxxxxxxxx]",
  "platform": "ios"
}
```
- `platform` values: `ios`, `android`.
- Phase 1 mobile push token format is Expo push token.
- Upsert semantics by `(user_id, token)`.

### `GET /api/notifications`
- Cursor paginated newest first by `created_at`.
- Item fields: `id`, `type`, `title`, `body`, `created_at`, `read_at`.

## Phone verification

### `POST /api/phone/start`
Body:
```json
{ "phone_e164": "+81..." }
```
Response:
```json
{ "verification_id": "string", "request_id": "..." }
```

### `POST /api/phone/confirm`
Body:
```json
{ "verification_id": "string", "otp": "123456" }
```
Response:
```json
{ "phone_verified": true, "request_id": "..." }
```

## Admin endpoints

### `POST /api/admin/auth/login`
Body:
```json
{
  "email": "admin@example.com",
  "password": "string"
}
```
Response:
```json
{
  "access_token": "admin-jwt",
  "refresh_token": "opaque",
  "expires_in_seconds": 900,
  "request_id": "..."
}
```

### `POST /api/admin/auth/refresh`
Body:
```json
{ "refresh_token": "opaque" }
```
Response shape equals admin login token fields.

### `POST /api/admin/markets`
Body fields:
- `title`, `description`, `category`
- `options` array (`label`, `display_order`), length 2–10
- `pricing_model` (Phase 1: `AMM_LMSR`)
- `b_points` optional (default `500`, min `200`, max `2000`)
- `payout_points_per_share` fixed `100`
- `close_at`, `resolution_date`
- `resolution_criteria`, `resolution_source_hint`
- `status` optional (`draft` or `open`); default `draft` (safer; publish is explicit)

### `PUT /api/admin/markets/:id`
- Same schema as create for editable fields.
- Reject invalid state transitions.
Editable fields by status (Phase 1 safety rules):
- `draft`: all create fields are editable (including options and `b_points`).
- `open` and later: **AMM-critical fields are immutable**:
  - cannot change `options`, `pricing_model`, `payout_points_per_share`, or `b_points`
  - cannot change `close_at` or `resolution_date` after publish (void + recreate instead)
  - allow only non-economic presentation fields (e.g., `title`, `description`, `featured`) and status transitions (`suspend/resume`) where allowed by state machine

### `POST /api/admin/markets/:id/resolve`
Body:
```json
{
  "winning_option_id": "string",
  "resolution_note": "string",
  "reason": "string",
  "evidence": [
    { "source_url": "https://example.com/...", "extracted_fact": "..." }
  ]
}
```
- Requires allowlisted evidence domains.
- Requires status `betting_closed` and `now >= resolution_date`.

### `POST /api/admin/markets/:id/void`
Body:
```json
{ "reason": "string" }
```
- Applies neutral void payout and closes positions idempotently.

### `POST /api/admin/markets/:id/correct`
Body:
```json
{
  "winning_option_id": "string",
  "reason": "string",
  "evidence": [
    { "source_url": "https://example.com/...", "extracted_fact": "..." }
  ]
}
```
- Creates superseding resolution and triggers reversal + re-settlement.

### `GET /api/admin/candidates`
Query:
- `status` optional enum: `new`, `reviewing`, `approved`, `rejected`, `converted`
- `source_id` optional string
- `category` optional string
- `cursor` optional opaque string
- `limit` optional integer

Response items include:
- `id`, `status`, `source_id`, `title`, `url`, `published_at`, `summary`, `dedupe_hash`, `created_at`

### `POST /api/admin/candidates/:id/start-review`
Body:
```json
{
  "reason": "optional"
}
```
Behavior:
- Valid transition: `new -> reviewing`.
- If already `reviewing`, return success without additional mutation (idempotent no-op).
- Invalid transition returns `CANDIDATE_INVALID_STATE`.

### `POST /api/admin/candidates/:id/approve`
Body:
```json
{
  "reason": "optional"
}
```
Behavior:
- Valid transition: `new|reviewing -> approved`.
- Invalid transition returns `CANDIDATE_INVALID_STATE`.

### `POST /api/admin/candidates/:id/reject`
Body:
```json
{
  "reason": "string"
}
```
Behavior:
- Valid transition: `new|reviewing -> rejected`.
- `reason` is required.

### `POST /api/admin/candidates/:id/convert`
Creates a market draft linked to the candidate.

Body:
```json
{
  "status": "draft"
}
```
Behavior:
- Valid transition: `approved -> converted`.
- Creates `candidate_to_market_links` row and market draft with candidate-prefilled fields.
- Returns `market_id` of the created draft.

### `POST /api/admin/event-sources/:id/disable`
Body:
```json
{
  "reason": "string"
}
```
Behavior:
- Sets source to disabled state.
- Requires audit row with actor, reason, and request id.

### `POST /api/admin/event-sources/:id/enable`
Body:
```json
{
  "reason": "string"
}
```
Behavior:
- Re-enables source for scheduled ingestion.
- Requires audit row with actor, reason, and request id.

### `GET /api/admin/users`
Query:
- `q` optional string; matches user id or display name.

Response items include:
- `id`, `display_name`, `phone_verified`, `onboarding_completed`, `banned`
- profile and referral fields needed for support/admin review.

RBAC:
- allowed roles: `super_admin`, `support`

### `POST /api/admin/users/:id/adjust-balance`
Body:
```json
{
  "amount_points": 100,
  "reason": "incident remediation reason",
  "incident_reference_id": "INC-1234"
}
```
Behavior:
- `amount_points` must be a non-zero integer.
- positive values credit user wallet; negative values debit user wallet.
- requires audit row with actor, reason, incident reference id, and request id.

RBAC:
- allowed role: `super_admin` only

## Idempotency rules by endpoint
- Required:
  - `POST /api/auth/social`
  - `POST /api/auth/refresh`
  - `POST /api/auth/logout`
  - `POST /api/onboarding/complete`
  - `POST /api/trades`
  - `PUT /api/users/me/profile`
  - `POST /api/users/me/avatar`
  - `POST /api/referral/apply`
  - `POST /api/notifications/push-token`
  - `POST /api/phone/start`
  - `POST /api/phone/confirm`
  - `POST /api/admin/auth/login`
  - `POST /api/admin/auth/refresh`
  - `POST /api/admin/markets`
  - `PUT /api/admin/markets/:id`
  - `POST /api/admin/markets/:id/resolve`
  - `POST /api/admin/markets/:id/void`
  - `POST /api/admin/markets/:id/correct`
  - `POST /api/admin/candidates/:id/start-review`
  - `POST /api/admin/candidates/:id/approve`
  - `POST /api/admin/candidates/:id/reject`
  - `POST /api/admin/candidates/:id/convert`
  - `POST /api/admin/event-sources/:id/disable`
  - `POST /api/admin/event-sources/:id/enable`
  - `POST /api/admin/users/:id/adjust-balance`
- Exempt read-only endpoints (`GET ...`).
- Reused key with a different request body must return `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY`.
