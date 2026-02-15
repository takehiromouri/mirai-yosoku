# Observability and SLOs (Phase 1)

Phase 1 requires “high reliability” despite no real-money transactions. This document defines the minimum operational signals and targets to prevent silent critical bugs.

## Service level objectives (initial targets)
- **Trade execution availability:** 99.9% (rolling 7 days)
- **Trade execution latency:** p95 < 400ms (API handler)
- **Settlement completion time:** 99% of settlements complete within 5 minutes of admin resolve (job time)
- **Ingestion freshness:** 95% of candidates appear in admin within 15 minutes of upstream publish time (best-effort; depends on sources)

## Must-have metrics
### Critical transactions
- count/success/failure by transaction type (T1–T7)
- idempotency collisions (reused key with different body)
- insufficient balance rejects rate
- position-side conflict rejects rate
- slippage exceeded rejects rate

### Job system
- queue depth by job type
- age of oldest job by job type
- retries count and failure rate
- settlement run status counts (queued/running/succeeded/failed)
- implemented runtime keys:
  - `jobs.queue_depth.<job_type>`
  - `jobs.oldest_age_seconds`
  - `settlement_runs.status.queued|running|succeeded|failed`

### Integrity
- negative balance invariant violations (must be zero; page immediately if non-zero)
- settlement conservation invariant failures (page immediately)
- reconciliation drift count + magnitude
- users with `points_debt > 0` count (should be near-zero; spikes indicate correction issues)

### AMM health
- per-market `b_points` and option count
- per-market `q_points` totals (outstanding)
- per-market price sanity:
  - all `price_points_per_share` in [0, 100]
  - sum of per-option prices == 100 (server-normalized)
- market maker reserve balance (must never go negative)
- market subsidy funded points total per day

### Admin operations
- resolve/void/correct action counts
- correction rate spike alert
- evidence capture failures (fetch/hash failures)
- ingestion counters:
  - `ingest.candidate_created_count`
  - `ingest.llm_drop_count`

### Product analytics quality
- event volume by `event_name`, `screen_id`, and platform (`ios`/`android`)
- missing required field rate (`event_id`, `session_id`, `screen_id`, `timestamp_utc`)
- unknown/unregistered event name rate
- client enqueue -> server ingest success rate and latency
- duplicate event rate by `event_id`
- implemented runtime key:
  - `analytics.unknown_event_count`

## Product analytics contract (Phase 1)
- Coverage requirement: all user-visible behavior on Phase 1 mobile surfaces must be tracked.
  - Required minimum types: `screen_view`, `tap`, `submit`, `api_result`, `navigation`, `push_open`.
- Event naming must be stable, snake_case, and versioned via an event catalog.
- runtime behavior:
  - production default accepts unknown `event_name` and reports unknown-rate
  - strict mode (`ANALYTICS_CATALOG_STRICT_MODE=true`) rejects unknown `event_name`
- Required event context fields:
  - `event_id` (UUID)
  - `session_id`
  - `screen_id`
  - `timestamp_utc`
  - `platform` (`ios`|`android`)
  - `app_version`
  - `auth_state` (`anonymous`|`authenticated`)
  - `user_id` (nullable when anonymous)
- Privacy rule: never emit raw phone number, provider token, OTP code, or other secrets.
- QA gate: release candidate must include analytics verification for every Phase 1 screen contract flow.
- Local RC verification command for this gate: `pnpm smoke:mobile` (captures Expo runtime analytics artifacts under `artifacts/smoke/mobile-expo/`).

## Logging (minimum requirements)
- structured logs with `request_id`
- include `idempotency_key` for state-changing actions
- include `market_id`, `user_id` (where applicable), and `settlement_run_id`
- local RC harness persists request/response traces in `request_traces` for reproducible smoke evidence bundles

## Alerts (minimum)
- settlement run failed > 0 in last 15 min
- oldest settlement job age > 10 min
- conservation invariant failure > 0
- negative balance violation > 0
- ingestion source failure streak > threshold
- analytics ingest success rate below threshold
- missing required analytics field rate above threshold
- implemented alert event types:
  - `ingestion_source_auto_disabled`
  - `evidence_capture_failed`
  - `settlement_job_failed`

## Required runbooks (must exist by Phase 1 launch)
- `docs/operations/runbook-settlement-incident.md`
- `docs/operations/runbook-balance-drift.md`
- `docs/operations/runbook-ingestion-source-failure.md`
- `docs/operations/runbook-deploy-and-rollback.md`
- `docs/operations/runbook-backfill-and-replay.md`
- `docs/operations/runbook-load-capacity.md`
