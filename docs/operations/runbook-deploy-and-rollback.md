# Runbook: Deploy and Rollback

## Purpose
Standard release and rollback procedure for Phase 1 services (`api`, `worker`, `scheduler`, `web`, `admin`) with explicit go/no-go checks.

## Preconditions
- CI checks pass (`lint`, `typecheck`, `test:unit`, `test:integration`, `test:contract`, `test:e2e`, `db:migrate:check`, `build`).
- Migration plan reviewed for expand/contract safety.
- On-call owner assigned for deploy window.

## Deploy steps
1. Announce deploy start in incident/ops channel with commit SHA and services.
2. Apply DB migrations (expand-only changes first).
3. Deploy `api` and `worker`.
4. Deploy `scheduler`.
5. Deploy `web` and `admin`.
6. Confirm healthy startup logs and readiness checks for each service.

## Post-deploy smoke checks
1. `POST /api/auth/social` succeeds for test account.
2. `POST /api/onboarding/complete` works idempotently in staging smoke account.
3. `POST /api/trades/quote` and `POST /api/trades` succeed on test market.
4. Admin resolve path enqueues settlement job and job reaches `succeeded`.
5. Alerts dashboard shows no new invariant failures.

## Rollback triggers
- Any negative balance invariant violation.
- Settlement conservation failure.
- Sustained `5xx` spike above SLO budget for 10 minutes.
- Migration-induced failure that blocks critical transactions.

## Rollback procedure
1. Pause admin resolve/correct actions.
2. Roll back app services to previous release image/version.
3. If schema is backward-compatible, keep DB at current version.
4. If schema is not backward-compatible, execute pre-approved DB rollback script.
5. Re-run smoke checks on previous release version.
6. Open incident ticket and record root-cause candidate.

## Communication
- Update status every 15 minutes while degraded.
- Publish final summary with timeline, impact, and next actions.

## Exit criteria
- All critical transaction APIs pass smoke checks.
- No active invariant alerts for 30 minutes.
- Incident ticket includes owner and follow-up actions.
