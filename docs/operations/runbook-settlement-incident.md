# Runbook: Settlement Incident

## Purpose
Operational procedure when settlement is stuck, failing, or producing incorrect balances.

## Trigger conditions
- Alert: failed settlement runs > 0 in 15 minutes.
- Alert: oldest settlement job age > 10 minutes.
- Alert: conservation invariant failure > 0.

## Severity guidance
- SEV-1: conservation failure or negative balance observed.
- SEV-2: settlement backlog or repeated settlement failures without balance corruption.

## Immediate containment
1. Pause new admin resolve/correct actions.
2. Freeze affected market actions in admin UI.
3. Capture current `request_id`, `market_id`, `settlement_run_id` for incident log.

## Diagnosis checklist
1. Verify market state and latest settlement run state.
2. Check worker logs for idempotency collisions or constraint failures.
3. Confirm close snapshot exists and hash is readable.
4. Verify outbox events are not blocking transaction completion.

## Recovery steps
1. Fix root cause (schema mismatch, bad payload, worker outage, lock contention).
2. Replay the failed settlement job using the same idempotency key.
3. Re-run reconciliation for affected market and users.
4. Confirm invariants:
   - no negative balances,
   - conservation holds,
   - one settlement outcome per prediction.

## Rollback decision
- If replay cannot restore invariants, do not patch balances manually unless `super_admin` break-glass is approved.
- If break-glass is used, create mandatory follow-up issue to remove manual dependency.

## Communication
- Incident channel update every 30 minutes until resolved.
- User-facing status update if impact exceeds 60 minutes.

## Exit criteria
- All failed settlement runs replayed or explicitly voided with reason.
- Reconciliation drift for impacted markets is zero.
- Post-incident action items documented and assigned.
