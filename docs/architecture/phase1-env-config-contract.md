# Phase 1 Environment and Config Contract

This document is the canonical configuration contract for local, staging, and production environments.

## Rules
- Every variable listed as required must be present at service startup.
- Secrets must never be committed to the repository.
- Local defaults are allowed only where explicitly stated.

## Core runtime

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `NODE_ENV` | yes | `development` | api, worker, admin, web | `development`/`test`/`production` |
| `APP_ENV` | yes | `local` | all | environment label for logs/metrics |
| `APP_TIMEZONE` | yes | `Asia/Tokyo` | api, worker | user-facing time calculations |
| `DATABASE_URL` | yes | `./data/phase1.sqlite` | api, worker, scheduler | Phase 1 local RC uses SQLite file path; production target remains Postgres DSN |
| `DATABASE_POOL_MAX` | no | `20` | api, worker | connection pool cap |
| `CORS_ALLOWED_ORIGINS` | no | reflect request origin (local RC) | api | comma-separated allowlist for explicit CORS policy; if unset local RC reflects caller origin for Expo web verification |

## Auth and sessions

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `JWT_ACCESS_SECRET` | yes | none | api | user access token signing |
| `JWT_ADMIN_ACCESS_SECRET` | yes | none | api | admin access token signing |
| `REFRESH_TOKEN_PEPPER` | yes | none | api | hash pepper for refresh tokens |
| `ACCESS_TOKEN_TTL_SECONDS` | no | `900` | api | 15 minutes |
| `REFRESH_TOKEN_TTL_DAYS` | no | `30` | api | 30 days |
| `ADMIN_BOOTSTRAP_SECRET` | yes | none | api/admin bootstrap command | disable after first admin creation |

## Economy and anti-fraud

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `INITIAL_GRANT_POINTS` | no | `500` | api | onboarding grant amount |
| `DEVICE_ID_SALT` | yes | none | api | hashing `X-Device-Id` |
| `PHONE_HASH_PEPPER` | yes | none | api | hashing normalized phone e164 |
| `PLATFORM_RESERVE_USER_ID` | yes | `platform` | api, worker | internal ledger account id |

## Phone OTP provider

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `SMS_OTP_PROVIDER` | yes | `fake` | api | `fake` or `twilio_verify` |
| `SMS_OTP_TEST_CODE` | no | `123456` | api | fake provider only |
| `TWILIO_ACCOUNT_SID` | required when provider=twilio | none | api | Twilio Verify adapter |
| `TWILIO_AUTH_TOKEN` | required when provider=twilio | none | api | Twilio Verify adapter |
| `TWILIO_VERIFY_SERVICE_SID` | required when provider=twilio | none | api | Verify service id |

## Worker and scheduling

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `GRAPHILE_WORKER_CONCURRENCY` | no | `10` | worker | worker parallelism |
| `WORKER_POLL_MS` | no | `5000` | worker | in-process worker tick interval |
| `WORKER_SCHEDULER_INTERVAL_MS` | no | `5000` | worker | minimum interval for recurring-scheduler lock acquisition; avoids idle write-lock churn on fast poll cadences |
| `WORKER_JOB_BATCH_SIZE` | no | `20` | worker | max jobs claimed per tick |
| `WORKER_METRICS_INTERVAL_SECONDS` | no | `15` | worker | cadence for queue-depth/settlement-status metric refresh |
| `INGEST_FAILURE_DISABLE_THRESHOLD` | no | `20` | worker | auto-disable source threshold |
| `HOUSEKEEPING_INTERVAL_SECONDS` | no | `60` | api, worker | cadence for idempotency/rate-limit/outbox terminal-event pruning |
| `HOUSEKEEPING_SCAN_LIMIT` | no | `10000` | api, worker | max records scanned per housekeeping pass to cap per-request/per-tick sweep cost |

## Evidence capture and external fetch

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `EVIDENCE_FETCH_TIMEOUT_MS` | no | `10000` | api, worker | resolution evidence fetch |
| `EVIDENCE_MAX_BYTES` | no | `1048576` | api, worker | cap fetched body size |
| `ALLOWLIST_STRICT_MODE` | no | `true` | api, admin | enforce allowlisted domains |

## Notifications

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `PUSH_PROVIDER` | yes | `noop` | api, worker | `noop` for local, `expo` for Phase 1 mobile push |
| `EXPO_ACCESS_TOKEN` | required when provider=expo and secured push is enabled | none | worker | Expo push access token |
| `OUTBOX_MAX_ATTEMPTS` | no | `5` | worker | terminal failure threshold for outbox delivery |
| `OUTBOX_BASE_BACKOFF_MS` | no | `1000` | worker | base delay for exponential outbox retry backoff |
| `OUTBOX_DELIVERY_BATCH_SIZE` | no | `200` | worker | max due outbox events attempted per worker tick |
| `OUTBOX_RETENTION_SECONDS` | no | `604800` | api, worker | retention window for terminal (`delivered`/`failed`) outbox rows before housekeeping pruning |

## LLM ingestion enrichment (OpenRouter)

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `OPENROUTER_API_KEY` | required when `send_to_llm=true` source is enabled | none | worker | auth for OpenRouter calls |
| `OPENROUTER_MODEL` | no | `openai/gpt-4o-mini` | worker | model id for candidate draft generation |
| `OPENROUTER_BASE_URL` | no | `https://openrouter.ai/api/v1` | worker | base API URL |
| `OPENROUTER_TIMEOUT_MS` | no | `15000` | worker | per-call timeout |
| `OPENROUTER_MAX_RETRIES` | no | `3` | worker | retry budget; candidate dropped after exhaustion |

## Expo mobile runtime

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `EXPO_PUBLIC_API_BASE_URL` | yes for Expo runtime | none | mobile-expo | API base URL used by Expo app (`http://127.0.0.1:3000` for simulator/web) |
| `EXPO_PUBLIC_APP_VERSION` | no | `0.1.0` | mobile-expo | analytics context field `app_version` |

## Feature flags

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `FF_ENABLE_EVENT_INGESTION` | no | `true` | worker | candidate ingestion pipeline |
| `FF_ENABLE_ADMIN_CORRECTION` | no | `true` | admin/api | correction workflow |
| `FF_ENABLE_PUSH_NOTIFICATIONS` | no | `true` | worker | notification fanout |

## Logging and observability

| Variable | Required | Local default | Used by | Notes |
|---|---|---|---|---|
| `LOG_LEVEL` | no | `info` | all | `debug` in local |
| `METRICS_ENABLED` | no | `true` | api, worker | emit metrics |
| `ANALYTICS_CATALOG_STRICT_MODE` | no | `false` | api | reject unknown analytics events in strict mode |
| `TRACING_ENABLED` | no | `false` | api, worker | distributed tracing |
| `REQUEST_TRACE_ENABLED` | no | `true` in `local`, else `false` | api | persist request traces; disable outside local unless actively debugging |
| `IDEMPOTENCY_RETENTION_SECONDS` | no | `86400` | api, worker | idempotency replay-record retention |
| `RATE_LIMIT_RETENTION_SECONDS` | no | `86400` | api, worker | fixed-window counter retention |

## Local setup minimum
Local development must set at least:
- `DATABASE_URL`
- `JWT_ACCESS_SECRET`
- `JWT_ADMIN_ACCESS_SECRET`
- `REFRESH_TOKEN_PEPPER`
- `DEVICE_ID_SALT`
- `PHONE_HASH_PEPPER`
- `ADMIN_BOOTSTRAP_SECRET`
- `SMS_OTP_PROVIDER=fake`

If any source is configured with `send_to_llm=true`, also set:
- `OPENROUTER_API_KEY`

## Rotation and ownership
- Secret rotation owner: platform engineering.
- Rotation cadence: every 90 days for auth/pepper secrets, every 180 days for provider keys.
- Emergency rotation must be documented in incident notes and followed by token/session invalidation where applicable.

## Local RC compatibility note
- The release-candidate runtime shipped in this repository uses a DB-backed local harness on SQLite (`node:sqlite`) to keep clean-checkout startup reproducible without external infrastructure.
- Production deployment target remains Postgres and must preserve the schema/constraints contract in `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-database-schema-and-migrations.md`.
