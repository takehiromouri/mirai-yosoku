# Phase 1 Requirement Traceability Matrix

This matrix maps authoritative Phase 1 requirements to implementation paths and verification evidence.

## Authority docs loaded
- `/Users/tank/Code/mirai-yosoku/docs/spec.md`
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md`
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md`
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-database-schema-and-migrations.md`
- `/Users/tank/Code/mirai-yosoku/docs/architecture/ledger-and-idempotency.md`
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-env-config-contract.md`
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/*.md` modules
- `/Users/tank/Code/mirai-yosoku/docs/quality/*.md` release-quality modules
- `/Users/tank/Code/mirai-yosoku/docs/workflow/agent-harness-workflow.md`

## Dependency-ordered backlog (risk-first) status
1. Critical transactions (T1-T7): implemented and verified.
2. Auth/RBAC/idempotency/rate-limits: implemented and verified.
3. Market lifecycle + AMM settlement/correction: implemented and verified.
4. Mobile contracts + analytics contract + admin minimum: implemented and verified.
5. Migration safety + release command contract + runbooks: implemented and verified.

## Validation artifact bundle
- Directory: `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1`
- Summary: `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/summary.txt`

| Command gate | Result | Log |
|---|---|---|
| `pnpm lint` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/01-lint.log` |
| `pnpm typecheck` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/02-typecheck.log` |
| `pnpm test:unit` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/03-test-unit.log` |
| `pnpm test:integration` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/04-test-integration.log` |
| `pnpm test:contract` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/05-test-contract.log` |
| `pnpm test:e2e` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/06-test-e2e.log` |
| `pnpm db:migrate:check` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/07-db-migrate-check.log` |
| `pnpm build` | pass | `/Users/tank/Code/mirai-yosoku/artifacts/validation/20260213-225100-phase1/08-build.log` |

## Module-to-implementation matrix

| Authority module | Required behavior | Implementation paths | Verification evidence | Status |
|---|---|---|---|---|
| `docs/spec.md` (Sections 4, 15.1, 16, 17) | Mobile-first Phase 1, canonical tabs, no redemption/cash-out | `/Users/tank/Code/mirai-yosoku/apps/mobile/app/_layout.ts`, `/Users/tank/Code/mirai-yosoku/apps/mobile/src/screenContracts.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/constants.ts` | `/Users/tank/Code/mirai-yosoku/tests/unit/mobile-analytics.test.ts`, `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | implemented |
| `docs/spec.md` Section 15.2 exclusion guardrail | Explicit out-of-scope marker | `/Users/tank/Code/mirai-yosoku/packages/core/src/constants.ts`, `/Users/tank/Code/mirai-yosoku/apps/mobile/app/_layout.ts` | lint/typecheck/tests pass; no in-scope API route for redemption/exchange | implemented |
| `docs/product/spec/api-contract.md` | Endpoint contracts, envelope, error codes, idempotency | `/Users/tank/Code/mirai-yosoku/apps/api/src/app.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/errors.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/idempotency.ts` | `/Users/tank/Code/mirai-yosoku/tests/contract/api-contract.test.ts` | implemented |
| `docs/product/spec/auth-and-admin-rbac.md` | Social auth, session lifecycle, admin auth, RBAC matrix | `/Users/tank/Code/mirai-yosoku/packages/core/src/auth.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts`, `/Users/tank/Code/mirai-yosoku/apps/api/src/app.ts` | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts`, `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | implemented |
| `docs/product/spec/phone-and-age-gates.md` + `anti-fraud-device-identity.md` | JST age gate, JP phone gate, initial grant/device checks | `/Users/tank/Code/mirai-yosoku/packages/core/src/time.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts` | AC-01/02/03 tests in `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` and `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts`; T1 tests in `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | implemented |
| `docs/product/spec/rate-limiting.md` | Fixed-window limits and `RATE_LIMITED` contract | `/Users/tank/Code/mirai-yosoku/packages/core/src/rateLimit.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts` | `/Users/tank/Code/mirai-yosoku/tests/unit/rate-limit.test.ts` + integration coverage in transaction tests | implemented |
| `docs/product/spec/state-machines.md` | Market/candidate/settlement transition guards | `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts` | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts`, `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | implemented |
| `docs/product/spec/economy-and-settlement.md` + `probability-and-charts.md` + `ranking-and-stats.md` | LMSR quote-first trade, close guard, deterministic settle/void/correct, ranking metric | `/Users/tank/Code/mirai-yosoku/packages/core/src/lmsr.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts` | `/Users/tank/Code/mirai-yosoku/tests/unit/lmsr.test.ts`, `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts`, `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | implemented |
| `docs/product/spec/event-sourcing-pipeline.md` + `admin-ops-workflows.md` | Candidate ingest/review/approve/reject/convert + source enable/disable | `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts`, `/Users/tank/Code/mirai-yosoku/apps/admin/src/workflows.ts`, `/Users/tank/Code/mirai-yosoku/apps/api/src/app.ts` | AC-08 in `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | implemented |
| `docs/product/spec/ux-screen-contracts-phase1.md` + `observability-and-slos.md` | Screen contracts, analytics fields, prohibited fields, runbook readiness | `/Users/tank/Code/mirai-yosoku/apps/mobile/src/analytics.ts`, `/Users/tank/Code/mirai-yosoku/apps/mobile/src/screenContracts.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/constants.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts` | `/Users/tank/Code/mirai-yosoku/tests/unit/mobile-analytics.test.ts`, AC-15 in `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | implemented |
| `docs/architecture/phase1-database-schema-and-migrations.md` | Core schema constraints + migration safety checks | `/Users/tank/Code/mirai-yosoku/db/migrations/0001_phase1_schema.sql`, `/Users/tank/Code/mirai-yosoku/scripts/db-migrate-check.ts` | `pnpm db:migrate:check` command gate | implemented |
| `docs/architecture/ledger-and-idempotency.md` + reliability plan | Ledger source-of-truth, replay-safe idempotency, invariants | `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/idempotency.ts`, `/Users/tank/Code/mirai-yosoku/packages/core/src/locks.ts` | T1/T2/T4/T5/T6/T7 tests in `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | implemented |
| `docs/architecture/phase1-env-config-contract.md` | Phase 1 runtime/env contract mapping | `/Users/tank/Code/mirai-yosoku/packages/core/src/config.ts` | `pnpm typecheck`, API/integration tests instantiate config paths | implemented |

## Acceptance-case coverage (AC-01..AC-15)

| Acceptance case | Primary test coverage | Status |
|---|---|---|
| AC-01 | `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | pass |
| AC-02 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-03 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-04 | `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | pass |
| AC-05 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| AC-06 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| AC-07 | `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | pass |
| AC-08 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-09 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-10 | `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | pass |
| AC-11 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-12 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-13 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |
| AC-14 | `/Users/tank/Code/mirai-yosoku/tests/e2e/phase1-flow.test.ts` | pass |
| AC-15 | `/Users/tank/Code/mirai-yosoku/tests/integration/acceptance-cases.test.ts` | pass |

## Critical transaction matrix coverage (T1..T7)

| Tx | Primary test coverage | Status |
|---|---|---|
| T1 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| T2 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| T3 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| T4 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| T5 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| T6 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
| T7 | `/Users/tank/Code/mirai-yosoku/tests/integration/critical-transactions.test.ts` | pass |
