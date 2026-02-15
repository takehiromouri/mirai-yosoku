# Phase 1 Risk Register

## Usage
Track release-relevant risks that can affect correctness, reliability, or scope. Update this file whenever risk status changes.

## Scale
- Severity: `critical`, `high`, `medium`, `low`
- Status: `open`, `mitigating`, `monitoring`, `closed`

## Risks

| ID | Risk | Severity | Status | Owner | Mitigation | Verification |
|---|---|---|---|---|---|---|
| R-01 | Duplicate debit/credit from retries | critical | monitoring | backend lead | enforce idempotency keys + unique constraints + replay-safe handlers | `pnpm test:integration` + `tests/integration/critical-transactions.integration.test.js` + `/Users/tank/Code/mirai-yosoku/artifacts/final-gates.log` |
| R-02 | Trade race conditions near `close_at` | critical | monitoring | backend lead | DB persistence + close-time hard guard + cross-instance write serialization (`BEGIN IMMEDIATE`) + concurrency tests | `pnpm test:integration` concurrency cases + `tests/integration/persistence-runtime.test.js` + `/Users/tank/Code/mirai-yosoku/artifacts/smoke/request-traces-db.json` |
| R-03 | Settlement mismatch from mutable state | critical | monitoring | backend lead | close snapshots + deterministic settlement inputs | T4/T6 integration/e2e + `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-smoke-summary.json` |
| R-04 | Correction creates hidden negative balances | high | mitigating | backend lead | projection clamp + `points_debt` gating | T6 overdraft scenarios in integration + e2e suites |
| R-05 | Source ingestion spam/duplication | high | mitigating | platform lead | dedupe hash unique index + ingestion dedupe path | candidate ingest/convert e2e + migration uniqueness checks |
| R-06 | Mis-resolution by admin | high | mitigating | ops owner | evidence required + audit + correction workflow | admin resolve/void/correct e2e + smoke artifact requests |
| R-07 | Drift between ledger and projections | critical | monitoring | platform lead | DB trace visibility + reconciliation tests + drift runbook + indexed ledger balance recomputation on state reconcile | persistence runtime integration + `tests/unit/core-domain.test.js` + `/Users/tank/Code/mirai-yosoku/artifacts/smoke/request-traces-db.json` |
| R-08 | Deploy introduces schema/runtime incompatibility | high | mitigating | platform lead | migration apply/check gates + reproducible build/test commands | `pnpm db:migrate:check`, `pnpm build`, full gate run |
| R-09 | Local SQLite harness may diverge from production Postgres behavior | high | mitigating | platform lead | keep invariant parity in migration checks, maintain explicit compatibility note, and harden smoke harness DB bootstrap (`scripts/runtime-smoke.js` cleans `.sqlite/.sqlite-shm/.sqlite-wal`) | `docs/architecture/phase1-database-schema-and-migrations.md` + gate suite + `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-smoke-summary.json` |
| R-10 | Expo web/native runtime blocked by API origin policy drift | high | mitigating | mobile/backend leads | API CORS policy with explicit allowlist support + Expo live smoke gate | `apps/api/src/app.js` CORS middleware + `pnpm smoke:mobile` + `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-smoke-summary.json` |
| R-11 | 1M-DAU readiness depends on measured latency-safe per-instance throughput and planned multi-instance capacity; production-like Postgres soak evidence is still required for final sign-off | critical | mitigating | platform lead | enforce staged load harness gates (`pnpm load:runtime`) for latency-safe throughput + cluster headroom, and keep worker idle ticks from taking unnecessary write locks; complete production-grade Postgres load/soak before release sign-off | `/Users/tank/Code/mirai-yosoku/docs/operations/runbook-load-capacity.md` + `/Users/tank/Code/mirai-yosoku/artifacts/load/2026-02-15T18-21-37-595Z/summary.json` (passes staged gates with 12 API instances) + production-like soak test evidence |

## Review cadence
- Weekly during active development.
- Before each release candidate cut.

## Exit rule
A release cannot be marked ready while any `critical` risk remains `open` without documented acceptance from project owner.
