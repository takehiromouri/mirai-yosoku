# State Machines (Phase 1)

This document defines allowed state transitions and the safety guards required to avoid critical bugs.

## 1) Market state machine

### States
- `draft`
- `open`
- `betting_closed`
- `resolved`
- `voided`
- `suspended`

### Allowed transitions
- `draft -> open` (admin publish)
- `open -> betting_closed` (system job at/after `close_at`)
- `betting_closed -> resolved` (admin resolve request queues settlement; market flips to `resolved` only when settlement job succeeds)
- `open -> resolved` is disallowed in Phase 1
- `open -> suspended` (admin)
- `suspended -> open` (admin; only if `now < close_at`)
- `open|betting_closed|suspended -> voided` (admin; triggers neutral void payouts)
- `resolved -> resolved` (admin correction flow; queues correction settlement run and keeps state `resolved`)

### Guards (must be enforced server-side)
- Trade execution allowed only if:
  - market status is `open`, AND
  - `now < close_at`
- Publishing is allowed only if:
  - market status is `draft`, AND
  - AMM-critical fields validate (options 2–10; unique labels; `b_points` bounds; `payout_points_per_share=100`).
- Market can be resolved only if:
  - current status is `betting_closed`, AND
  - `now >= resolution_date`
- Market can be voided if:
  - status in `{open, betting_closed, suspended}`, AND
  - void reason provided

### AMM immutability guards (Phase 1, critical)
Once a market is `open` (published), the following fields must never change:
- `options` set (add/remove/relabel/reorder)
- `pricing_model`
- `payout_points_per_share`
- `b_points`
- `close_at` and `resolution_date`

If a published market is malformed, the safe operation is: **suspend → void → create a replacement market**.

## 2) Prediction state machine

Phase 1 uses AMM trades and positions (not single “prediction rows”).

### 2.1 Trade invariants
- A trade is immutable once created.
- Trades must be idempotent under retries (idempotency key).

### 2.2 Position invariants
- A position is the aggregate of trades.
- Phase 1 uses a **single-sided position** per market:
  - user may have non-zero shares in at most one option at a time.
- At `betting_closed`, positions are snapshotted for deterministic settlement.

## 3) Event candidate state machine (sourcing pipeline)

### States
- `new`
- `reviewing`
- `approved`
- `rejected`
- `converted`

### Allowed transitions
- `new -> reviewing` (admin opens candidate)
- `reviewing -> approved|rejected` (admin decision)
- `approved -> converted` (admin converts to market draft/publish)

## 4) Settlement run state machine

### States
- `queued`
- `running`
- `succeeded`
- `failed`

### Invariants
- Exactly one active (`queued|running`) settlement run per market at a time (enforced via DB uniqueness).
- Settlement handlers must be idempotent: rerun should no-op or reconcile to the same final state.
- Resolve/correct settlement job is gated by evidence capture completion; no settlement transition is allowed while evidence rows remain `pending`/`failed`.

## 5) Evidence capture state machine

### States
- `pending`
- `succeeded`
- `failed`

### Invariants
- Evidence rows are created at resolve/correct request time.
- `succeeded` requires fetched metadata + `content_sha256`.
- On terminal failure, settlement run is marked `failed` and alerting is emitted.

## 6) Outbox event state machine

### States
- `pending`
- `delivered`
- `failed`

### Invariants
- Outbox write occurs in the same transaction as the state change.
- Delivery is at-least-once; consumers must tolerate duplicates.
- Delivery failures increment `attempts` and schedule `next_attempt_at` with exponential backoff.
- Rows transition to terminal `failed` only after `OUTBOX_MAX_ATTEMPTS` is exhausted; `last_error` is preserved for runbook use.
