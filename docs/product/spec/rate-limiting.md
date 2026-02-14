# Rate Limiting (Phase 1)

Phase 1 must include rate limits as a reliability control to prevent overload, abuse, and retry storms that can cascade into critical-transaction incidents.

## 1) Storage model (decision-complete)
Because Phase 1 does not assume Redis, rate limiting uses a **Postgres-backed fixed window counter** for:
- auth endpoints
- trade execution
- admin write endpoints

Read-only endpoints can use per-instance in-memory limits as a secondary control.

## 2) Identity keys
Rate limits key by:
- **Unauthenticated:** IP address
- **Authenticated user:** `user_id` + IP
- **Admin:** `admin_id` + IP

If IP is not trustworthy (behind proxies), use the platform’s canonical header (e.g., `x-forwarded-for`) with an allowlist of trusted proxies.

## 3) Rate limit table (minimum)

### Auth (user)
- `POST /api/auth/social`
  - 10 / minute / IP
  - 30 / hour / IP
- `POST /api/auth/refresh`
  - 30 / hour / refresh token id

### Trades (critical)
- `POST /api/trades`
  - 20 / minute / user_id
  - 200 / day / user_id (Phase 1 safety cap; adjust later)

### Quotes
- `POST /api/trades/quote`
  - 120 / minute / user_id

### Admin auth
- `POST /api/admin/auth/login`
  - 10 / minute / IP
- `POST /api/admin/auth/refresh`
  - 30 / hour / refresh token id

### Admin write endpoints (high impact)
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
  - 60 / hour / admin_id (per endpoint), plus
  - 10 / hour / admin_id for resolve/void/correct specifically

### Event source ingestion controls
- Ingestion jobs must be per-source rate limited at fetch time:
  - default 1 fetch / 10 minutes / source_id
  - backoff on failures (exponential, capped)

## 4) Responses and error codes
When rate limited, return:
- HTTP 429
- error code `RATE_LIMITED`
- include `retry_after_seconds` in `details`

## 5) Operational requirements
- Emit a metric for rate-limit rejections per endpoint.
- Alert if:
  - trade execution rate-limited > threshold (potential abuse or broken client retry loop)
  - admin resolve/correct rate-limited (operator workflow issue)
