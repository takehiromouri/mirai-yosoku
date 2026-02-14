# Admin Ops Workflows (Phase 1)

This document defines the minimum safe operational workflows for Phase 1.

## Roles
- **super_admin**: can create/edit/resolve/void/correct markets and perform break-glass balance adjustments.
- **market_admin**: can create/edit/resolve/void/correct markets; cannot adjust balances.
- **support**: can investigate and escalate, but cannot execute balance adjustments.
- All admin actions must write an audit log with:
  - actor, action, entity, reason, request_id, timestamp, and relevant diff.

## Workflow: Review event candidates
1. Open candidate queue (`GET /api/admin/candidates`) filtered by `status=new|reviewing`.
   - Local RC harness supports explicit ingestion via `POST /api/admin/candidates/ingest` to seed queue items for operator verification.
2. Start review on selected item (`POST /api/admin/candidates/:id/start-review`).
3. Inspect source URL and dedupe metadata.
4. Choose action:
   - Approve (`POST /api/admin/candidates/:id/approve`)
   - Reject (`POST /api/admin/candidates/:id/reject`, reason required)
5. For approved candidates, convert (`POST /api/admin/candidates/:id/convert`) to create market draft.
6. Continue with "Create and publish a market" workflow.

## Workflow: Create and publish a market
1. Choose source (candidate conversion or manual entry).
2. Fill fields:
   - title, description, category
   - options (2–10, unique labels, display order)
   - AMM config:
     - `pricing_model = AMM_LMSR`
     - `payout_points_per_share = 100`
     - `b_points` default `500` (must be within spec bounds)
   - `close_at` (UTC) and `resolution_date` (UTC), enforce `close_at < resolution_date`
   - resolution criteria (structured) + resolution source hint
3. Validate checklist:
   - objectively resolvable
   - allowlisted source available
   - time window clear
   - options mutually exclusive and collectively exhaustive
4. Publish:
   - set `status=open` (publish; market becomes user-visible and tradable)
   - schedule close job at `close_at`

Safety rule (Phase 1, AMM-critical):
- After publish (`status=open`), do not edit: options, `b_points`, `payout_points_per_share`, `close_at`, or `resolution_date`.
- If a published market is wrong: suspend → void → create a replacement market.

## Workflow: Resolve a market
Preconditions:
- market status `betting_closed`
- `now >= resolution_date`

Steps:
1. Select winning option id.
2. Add evidence:
   - at least 1 allowlisted URL
   - extracted fact text
3. Submit resolve:
   - system captures evidence hash
   - enqueues settlement job
4. Monitor settlement:
   - settlement run must reach `succeeded`
   - on failure, follow runbook `docs/operations/runbook-settlement-incident.md`

## Workflow: Void a market
Steps:
1. Provide void reason.
2. Confirm impact (neutral cancel payout and close positions).
3. Submit:
   - void payouts are ledgered
   - outbox notifications queued

## Workflow: Correct/re-resolve a market
Steps:
1. Provide reason and evidence.
2. Select correct winning option.
3. Submit correction:
   - system creates new resolution record superseding prior
   - system reverses prior settlement outputs
   - system re-runs settlement deterministically from the same close snapshot
   - any reversal overdraft creates `points_debt` (users are blocked from trading until repaid)
4. Verify reconciliation:
   - conservation invariant passes
   - drift monitor shows no unexpected discrepancies

Phase 1 policy:
- Corrections are allowed at any time (no 24h finality), but must be audited and monitored.

## Workflow: Adjust user balance (break-glass)
Use only when:
- automated correction is impossible due to data corruption, or
- emergency incident response requires a temporary patch.

Requirements:
- mandatory reason
- specify reference incident ticket id
- adjustment produces ledger entry and audit record
- follow-up task must be created to eliminate manual adjustment reliance
