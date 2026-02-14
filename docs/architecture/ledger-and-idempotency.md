# Ledger and Idempotency (Phase 1)

## Purpose
Canonical implementation contract for critical transaction correctness across onboarding grants, trades, settlement, void, correction, and admin adjustments.

## Source-of-truth ownership
- Authoritative accounting source: `ledger_accounts` + `ledger_entries`.
- Authoritative user wallet read-model: `balance_projections`.
- Any balance fields duplicated in `users` or `markets` are mirrors only.

## Ledger model
- Currency: `points` only in Phase 1.
- Every balance mutation is an immutable `ledger_entries` row.
- Required fields per entry:
  - `account_id`
  - `amount` (signed BIGINT, non-zero)
  - `type`
  - `reference_type`, `reference_id`
  - `idempotency_key` (nullable only for strictly internal deterministic writes)
  - `created_at`

## Required account types
- `user`
- `market_reserve`
- `platform_reserve`

## Idempotency contract
### API requests
- All state-changing endpoints requiring `Idempotency-Key` must persist request hash.
- If same key + same normalized body: return original result.
- If same key + different normalized body: return `IDEMPOTENCY_KEY_REUSED_WITH_DIFFERENT_BODY`.
- Runtime retention:
  - idempotency records are pruned by TTL (`IDEMPOTENCY_RETENTION_SECONDS`, default `86400`).
  - pruning runs in housekeeping cadence (`HOUSEKEEPING_INTERVAL_SECONDS`, default `60`).

### Worker jobs
- Use deterministic job keys (`market.settle:{market_id}:{settlement_run_id}` style).
- Handlers must be replay-safe and produce identical final state.

## Critical transaction write pattern
1. Validate preconditions and state machine guards.
2. Acquire deterministic locks.
3. Write ledger entries and domain rows in one DB transaction.
4. Update `balance_projections` in same transaction (or deterministic in-tx projection step).
5. Write outbox events in same transaction for async side effects.

## Projection rules
- `points_balance = max(ledger_sum_points, 0)`
- `points_debt = max(-ledger_sum_points, 0)`
- Trading is blocked when `points_debt > 0`.

## Reconciliation
- Scheduled reconciliation compares ledger-derived totals against projections.
- Any non-zero drift is an incident and must follow `docs/operations/runbook-balance-drift.md`.

## Runtime housekeeping
- `rateLimitCounters` are pruned after window expiry + retention (`RATE_LIMIT_RETENTION_SECONDS`, default `86400`).
- Housekeeping runs in API/worker loops with cadence guard to keep overhead bounded under high request volume.

## Required invariants
- No negative projected user balance.
- One-sided position rule remains true after all writes.
- Settlement conservation holds for every run.
- Market reserve balance never negative.

## References
- `docs/product/spec/economy-and-settlement.md`
- `docs/product/spec/api-contract.md`
- `docs/architecture/phase1-database-schema-and-migrations.md`
- `docs/quality/test-matrix-critical-transactions.md`
