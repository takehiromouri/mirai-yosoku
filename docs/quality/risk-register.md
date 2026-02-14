# Phase 1 Risk Register

## Usage
Track release-relevant risks that can affect correctness, reliability, or scope. Update this file whenever risk status changes.

## Scale
- Severity: `critical`, `high`, `medium`, `low`
- Status: `open`, `mitigating`, `monitoring`, `closed`

## Risks

| ID | Risk | Severity | Status | Owner | Mitigation | Verification |
|---|---|---|---|---|---|---|
| R-01 | Duplicate debit/credit from retries | critical | monitoring | backend lead | idempotency request-hash checks + replay-safe ledger/idempotent handlers across state-changing APIs | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` (`T1`,`T2`,`T4`,`T5`,`T6`) |
| R-02 | Trade race conditions near `close_at` | critical | monitoring | backend lead | hard `now >= close_at` guard in trade execution + close scheduler transition + market-level deterministic mutation ordering | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` (`T2`,`T3`,`AC-06`) |
| R-03 | Settlement mismatch from mutable state | critical | monitoring | backend lead | close snapshot capture + deterministic settlement inputs + idempotent resolve rerun semantics | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` (`T4`,`T6`) |
| R-04 | Correction creates hidden negative balances | high | monitoring | backend lead | correction reversal with projection clamp (`points_balance >= 0`) + `points_debt` trade-block guard | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` (`T6`) and `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` (`AC-10`) |
| R-05 | Source ingestion spam/duplication | high | mitigating | platform lead | deterministic dedupe hash and admin source enable/disable controls with audit trail | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` (`AC-08`) + `/Users/tank/Code/mirai-yosoku/docs/operations/runbook-ingestion-source-failure.md` |
| R-06 | Mis-resolution by admin | high | mitigating | ops owner | evidence allowlist enforcement, required reason, and auditable resolve/void/correct workflows | `/Users/tank/Code/mirai-yosoku/tests/contract/api-contract.test.ts` and `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` (`AC-14`) |
| R-07 | Drift between ledger and projections | critical | monitoring | platform lead | ledger-projection refresh on critical mutations + incident runbook for reconciliation drift response | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` (`T1`-`T7`) + `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` (`AC-15`) |
| R-08 | Deploy introduces schema/runtime incompatibility | high | monitoring | platform lead | migration guardrails and command gate for schema invariant checks before build/release | `pnpm db:migrate:check`, `/Users/tank/Code/mirai-yosoku/docs/operations/runbook-deploy-and-rollback.md` |

## Latest verification run
- Evidence bundle: `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1`
- Summary file: `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/summary.txt`

## Review cadence
- Weekly during active development.
- Before each release candidate cut.

## Exit rule
A release cannot be marked ready while any `critical` risk remains `open` without documented acceptance from project owner.
