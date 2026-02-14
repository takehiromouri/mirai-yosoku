# Phase 1 Database Schema, Indexes, and Migration Rules

This document is the decision-complete Phase 1 database specification. It exists to prevent critical bugs caused by ambiguous schemas, missing constraints, and unsafe migrations.

## 1) Database baseline
- PostgreSQL 16
- UUID primary keys (`gen_random_uuid()`), requiring `pgcrypto`
- All monetary-like amounts are `BIGINT` integers (no floating point persistence)
- All timestamps are `TIMESTAMPTZ` in UTC

Phase 1 RC implementation note:
- Local clean-checkout runtime in this repository uses SQLite-backed execution for reproducible verification (`DATABASE_URL=./data/phase1.sqlite`).
- The SQLite migration keeps the same critical invariants/check constraints from this document and is treated as a compatibility harness for Phase 1 validation.

## 2) Core enums (Phase 1)
- `market_status`: `draft`, `open`, `betting_closed`, `resolved`, `voided`, `suspended`
- `candidate_status`: `new`, `reviewing`, `approved`, `rejected`, `converted`
- `outbox_status`: `pending`, `delivered`, `failed`
- `settlement_run_status`: `queued`, `running`, `succeeded`, `failed`
- `admin_role`: `super_admin`, `market_admin`, `support`

## 3) Core tables (Phase 1)

### 3.1 Users and auth
Minimum Phase 1 tables:
- `users`
  - `id`
  - onboarding profile fields (display name, avatar, gender, birth_date, etc.)
  - optional read-model mirrors `points_balance` / `points_debt` (CHECK `>= 0`)
    - if present, they are denormalized mirrors only and must be derived from `balance_projections`
  - `created_at`, `updated_at`
- `user_auth_providers`
  - `(provider, provider_user_id)` unique
- `refresh_tokens`
  - `token_hash` unique
  - `revoked_at`, `expires_at`

### 3.2 Markets and trading (multi-option, AMM)
- `markets`
  - `status`, `category`, `close_at`, `resolution_date`
  - `resolution_criteria`, `resolution_source`
  - AMM pricing fields:
    - `pricing_model = 'AMM_LMSR'`
    - `b_points` (liquidity parameter, default `500`)
    - `payout_points_per_share` (fixed `100`)
  - AMM state bookkeeping (Phase 1, for determinism/debug):
    - `amm_version` (BIGINT, default `0`; increments on every successful trade)
    - `max_loss_points` (BIGINT; `ceil(b_points * ln(N))` at publish)
    - optional mirror `reserve_points_balance` (BIGINT CHECK `>= 0`) for admin read optimization only
  - CHECK `close_at < resolution_date`
- `market_options`
  - `market_id`
  - `label`, `display_order`
  - `q_points` (BIGINT, default 0, CHECK `>= 0`) outstanding in payout-points units
  - CHECK `q_points % 100 = 0` (since Phase 1 uses whole shares and `PAYOUT_POINTS_PER_SHARE=100`)
  - UNIQUE `(market_id, label)`
- `trades`
  - immutable buy/sell events
  - references `(user_id, market_id, option_id)`
  - stores `shares`, `cost_points` or `proceeds_points`, and `idempotency_key`
- `positions`
  - current shares per user per market
  - enforce Phase 1 single-sided constraint (at most one option with shares > 0 per user per market)
- `position_snapshots`
  - frozen shares per user per market at close for deterministic settlement/correction

### 3.3 Ledger and projections (critical)
- `ledger_accounts`
  - supports both user balances and internal reserve balances in one ledger model
  - `id`
  - `type` enum: `user`, `market_reserve`, `platform_reserve`
  - `user_id` nullable, UNIQUE where `type='user'`
  - `market_id` nullable, UNIQUE where `type='market_reserve'`
- `ledger_entries`
  - `account_id` (FK `ledger_accounts.id`), `currency='points'`
  - `amount` (BIGINT, CHECK `!= 0`)
  - `type`, `reference_type`, `reference_id`
  - `idempotency_key` (unique, nullable)
  - `created_at`
- `balance_projections`
  - `user_id` unique
  - `points_balance` (BIGINT CHECK `>= 0`)
  - `points_debt` (BIGINT CHECK `>= 0`, default `0`)
  - `updated_at`

### 3.4 Settlement and resolution evidence
- `market_state_snapshots`
  - UNIQUE `(market_id, snapshot_type)` to prevent multiple “close” snapshots
  - stores per-option `q_points` and per-user position snapshot hashes
- `market_probability_snapshots_v2`
  - canonical source for `GET /api/markets/:id/history` downsampled series
  - `market_id`, `snapshot_at`, `b_points`, `options` JSON (includes `option_id`, `q_points`, `probability`, `price_points_per_share`)
- `settlement_runs`
  - `market_id`
  - `status`
  - enforce “only one active run per market” via partial unique index on `(market_id)` where status in (`queued`, `running`)
- `market_resolutions`
  - references market, winning option, admin id, timestamps
- `resolution_evidence`
  - references resolution
  - `source_url`, `source_domain`, `content_sha256`, `captured_at_utc`

### 3.5 Outbox (for async side effects)
- `outbox_events`
  - `status` + delivery metadata
  - idempotency/dedupe key per event type (recommended)

### 3.6 Event sourcing pipeline
- `event_sources`
  - allowlisted domains/providers
- `event_candidates`
  - UNIQUE `dedupe_hash`
  - `status`, timestamps, raw payload JSON
- `event_candidate_decisions`
  - audit trail of approve/reject with reason
- `candidate_to_market_links`
  - link candidate to created market

### 3.7 Admin
- `admin_users`
  - role enum
  - auth fields (password hash or provider identity)
- `admin_refresh_tokens` (same rotation model as user refresh tokens)
- `admin_audit_log`
  - actor, action, entity, reason, request_id, timestamp

### 3.8 Authoritative ownership and projections (critical)
- Source of truth for points accounting is:
  - `ledger_accounts` + `ledger_entries`
- Source of truth for user wallet read-model is:
  - `balance_projections`
- Source of truth for market maker reserve is:
  - `ledger_accounts(type='market_reserve')` balance derived from ledger entries.

Write-path rules:
- Critical transaction handlers must write ledger entries first-class and update projections in the same transaction (or a deterministic projection step within the same request lifecycle).
- `users.points_balance`, `users.points_debt`, and `markets.reserve_points_balance` are non-authoritative mirrors only when implemented.
- Reconciliation jobs must compare mirrors/projections against ledger-derived totals and alert on drift.

## 4) Required indexes (Phase 1)

### Markets
- `(status, close_at)`
- `(status, resolution_date)`
- `(category, status, close_at)`
- `(featured)` if used for feed ordering

### Market options
- `(market_id, display_order)`

### Trades / positions
- `trades(user_id, created_at DESC)` for user activity history
- `positions(user_id, updated_at DESC)` for participating list
- `position_snapshots(market_id)` for settlement scanning

### Ledger
- `(user_id, created_at DESC)`
- UNIQUE `(idempotency_key)` where `idempotency_key IS NOT NULL`
- `(reference_type, reference_id)` for audit/debug

### Outbox
- `(status, created_at)`

### Candidates
- UNIQUE `(dedupe_hash)`
- `(status, published_at DESC)`
- `(source_id, published_at DESC)`

## 5) Migration rules (Phase 1)

### 5.1 Expand/contract only
- **Expand**: add nullable columns / new tables / backfill in code paths.
- **Contract**: only after backfill and dual-read/dual-write window; then remove old columns.

### 5.2 No unsafe rewrites
Avoid long-running operations during peak:
- adding NOT NULL without backfill
- full-table updates without batching
- index creation without `CONCURRENTLY` (where applicable)

### 5.3 Backfill patterns
- Backfills must be idempotent and restartable.
- Use job queue for backfills; record progress cursor in DB.

### 5.4 Verification gates
For every migration PR:
- schema loads cleanly in a fresh DB
- migrations apply forward and (if supported) rollback cleanly
- constraints match spec invariants (no negative balances, uniqueness, close_at guard)

## 6) Phase 1 note: points expiration
`docs/spec.md` retains the 12-month points expiration policy, but Phase 1 may defer enforcement.
Decision for Phase 1:
- Store sufficient metadata to support expiration later (earned timestamps on ledger entries).
- Do not run expiry jobs in Phase 1 unless explicitly enabled behind a feature flag.
