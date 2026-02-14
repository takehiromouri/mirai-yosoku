# Runbook: Balance Drift

## Purpose
Procedure when ledger totals and cached balance projections diverge.

## Trigger conditions
- Alert: reconciliation drift count > 0.
- Alert: drift magnitude exceeds threshold.

## Immediate containment
1. Stop non-critical admin balance adjustments.
2. Tag affected users/markets in incident record.
3. Preserve logs and reconciliation outputs for forensic review.

## Diagnosis checklist
1. Identify first timestamp where drift appears.
2. Compare `ledger_entries` sums vs `balance_projections` by user.
3. Inspect recent critical transactions (T1-T7) for failed retries or partial writes.
4. Confirm idempotency key uniqueness constraints are intact.

## Recovery steps
1. Recompute balance projections from immutable ledger entries.
2. Apply projection refresh in batch with transaction boundaries.
3. Re-run reconciliation for affected users.
4. Validate no new drift after one full worker cycle.

## Escalation path
- Escalate to `super_admin` if drift source is unresolved after one recompute cycle.
- Escalate to engineering owner if schema/index corruption is suspected.

## Break-glass policy
- Manual `admin_adjustment` is last resort only.
- Every manual adjustment requires reason + incident ticket + follow-up task.

## Exit criteria
- Reconciliation drift returns to zero.
- Root cause documented.
- Regression test added to the critical transaction matrix.
