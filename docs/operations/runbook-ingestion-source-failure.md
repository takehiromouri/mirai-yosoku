# Runbook: Ingestion Source Failure

## Purpose
Procedure for repeated failures in event source ingestion.

## Trigger conditions
- Alert: ingestion failure streak above configured threshold.
- Alert: candidate freshness SLO breach for a source.

## Immediate containment
1. Mark source status as degraded in admin.
2. If failures continue, disable source to prevent retry storms.
3. Notify market admins that candidate flow from the source is paused.

## Diagnosis checklist
1. Validate source endpoint availability and response format.
2. Check recent parser/normalizer errors.
3. Confirm allowlist/domain config has not drifted.
4. Verify rate-limit/backoff behavior is active.

## Recovery steps
1. Fix source config, parser mapping, or credentials.
2. Re-enable source in controlled mode.
3. Run one manual ingestion pass.
4. Verify candidates are created with correct dedupe hashes.

## Fallback operation
- Use manual candidate creation for high-priority events while source is disabled.
- Require reviewer approval before publish as normal.

## Exit criteria
- Source returns to healthy status.
- Failure alerts clear for at least two fetch intervals.
- Any parser changes are covered by regression tests.
