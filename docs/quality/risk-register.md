# Phase 1 Risk Register

## Usage
Track release-relevant risks that can affect correctness, reliability, or scope. Update this file whenever risk status changes.

## Scale
- Severity: `critical`, `high`, `medium`, `low`
- Status: `open`, `mitigating`, `monitoring`, `closed`

## Risks

| ID | Risk | Severity | Status | Owner | Mitigation | Verification |
|---|---|---|---|---|---|---|
| R-01 | Duplicate debit/credit from retries | critical | open | backend lead | enforce idempotency keys + unique constraints + replay-safe handlers | T1/T2/T4/T5/T6 matrix tests pass |
| R-02 | Trade race conditions near `close_at` | critical | open | backend lead | DB lock order + `now >= close_at` hard guard | concurrency tests + AC-06 |
| R-03 | Settlement mismatch from mutable state | critical | open | backend lead | close snapshots + deterministic settlement inputs | T4/T6 tests + reconciliation checks |
| R-04 | Correction creates hidden negative balances | high | open | backend lead | projection clamp + `points_debt` gating | T6 overdraft scenario |
| R-05 | Source ingestion spam/duplication | high | open | platform lead | dedupe hash unique index + source backoff/disable | ingestion integration tests + source failure runbook |
| R-06 | Mis-resolution by admin | high | open | ops owner | evidence allowlist + audit + correction workflow | admin workflow tests + correction alerts |
| R-07 | Drift between ledger and projections | critical | open | platform lead | scheduled reconciliation + drift alerts + runbook | drift incident simulation (AC-15) |
| R-08 | Deploy introduces schema/runtime incompatibility | high | open | platform lead | expand/contract migrations + deploy/rollback runbook | migration check + post-deploy smoke checks |

## Review cadence
- Weekly during active development.
- Before each release candidate cut.

## Exit rule
A release cannot be marked ready while any `critical` risk remains `open` without documented acceptance from project owner.
