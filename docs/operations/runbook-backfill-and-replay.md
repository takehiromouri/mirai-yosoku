# Runbook: Backfill and Replay

## Purpose
Safely execute idempotent backfills and job replays for Phase 1 critical data paths (ledger projections, settlement reruns, ingestion reprocessing).

## Supported operations
- Rebuild `balance_projections` from `ledger_entries`.
- Replay failed settlement/correction jobs with original idempotency context.
- Reprocess ingestion windows for disabled/recovered sources.

## Safety gates (must pass before execution)
1. Define exact scope (market ids, user ids, source ids, or time window).
2. Confirm operation is idempotent and restartable.
3. Confirm unique keys and idempotency constraints are active.
4. Confirm dry-run query/output reviewed by operator.
5. Announce maintenance window if user-visible impact is possible.

## Execution procedure
1. Capture baseline metrics (queue depth, drift count, failed runs).
2. Run operation in bounded batches with checkpoint cursor persisted after each batch.
3. For replay, reuse original reference ids and deterministic inputs.
4. Pause and inspect after each batch for anomaly signals.
5. Continue until scope is complete.

## Verification
1. Reconciliation returns zero drift for impacted scope.
2. No duplicate ledger effects are present for replayed operations.
3. Settlement outputs match deterministic snapshot-based expectations.
4. Alert dashboards return to baseline levels.

## Abort criteria
- Any negative balance or conservation invariant violation.
- Unexpected duplicate side effects.
- Error rate above 5% for replayed batch.

## Escalation
- Escalate to `super_admin` and engineering owner if abort criteria are met.
- If emergency manual balance adjustment is required, record reason + incident id and open follow-up remediation task.

## Exit criteria
- Operation completed for full target scope.
- Verification checklist passed and logged.
- Post-run note includes command references, scope, and operator.
