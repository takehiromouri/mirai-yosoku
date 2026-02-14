# Phase 1 RC Evidence (Runtime + Gates)

**Generated:** 2026-02-14 (latest refresh at 2026-02-14T05:41:59Z)  
**Scope:** Phase 1 release-candidate verification evidence for AC-01..AC-15 and T1..T7.

## Gate Commands

All required gate commands passed in:
- `/Users/tank/Code/mirai-yosoku/artifacts/final-gates.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/db-migrate.log` (migration apply command evidence)

Required commands:
- `pnpm lint`
- `pnpm typecheck` (includes Expo app typecheck)
- `pnpm test:unit`
- `pnpm test:integration`
- `pnpm test:contract`
- `pnpm test:e2e`
- `pnpm db:migrate:check`
- `pnpm build` (includes Expo web export validation)

## Live Runtime Smoke Evidence

Runtime smoke commands:
- Backend/admin runtime: `pnpm smoke:runtime`
- Expo mobile runtime: `pnpm smoke:mobile`

Primary summaries:
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-smoke-summary.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-smoke-summary.json`

Latest smoke summary timestamps:
- runtime summary `generated_at`: `2026-02-14T05:41:20.606Z`
- expo summary `generated_at`: `2026-02-14T05:41:59.285Z`

Backend/admin runtime artifacts:
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-smoke-requests.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/request-traces-db.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-api.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-worker.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-page.html`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/admin-page.html`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-screen.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/admin-screen.png`

Expo runtime artifacts:
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-requests.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-request-traces.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-analytics-events.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-home.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-history.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-my-page.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-api.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-worker.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-web.log`

Smoke flow outcomes:
- backend onboarding + phone gate: pass
- backend trade quote + execute: pass
- backend history/results rendering path: pass
- backend admin resolve/void/correct: pass
- backend analytics ingest: pass
- expo onboarding + phone gate: pass
- expo trade quote + execute: pass
- expo history/results rendering path: pass
- expo analytics ingest: pass

## Acceptance Criteria Coverage (AC-01..AC-15)

| AC | Evidence |
|---|---|
| AC-01 | `tests/e2e/journeys.e2e.test.js` (`AC-01 + AC-04 user onboarding to trade journey`), `tests/e2e/critical-journeys.test.js`, Expo runtime smoke summary |
| AC-02 | `tests/integration/critical-transactions.test.js` (`enforces age gate failure for under-18 onboarding`) |
| AC-03 | `tests/e2e/critical-journeys.test.js` (phone gate blocked before verification), Expo runtime smoke summary |
| AC-04 | `tests/e2e/journeys.e2e.test.js`, `tests/integration/critical-transactions.integration.test.js`, Expo runtime smoke summary |
| AC-05 | `tests/integration/critical-transactions.test.js` (`POSITION_SIDE_CONFLICT`) |
| AC-06 | `tests/integration/critical-transactions.test.js` (`TRADING_CLOSED`) |
| AC-07 | `tests/integration/critical-transactions.integration.test.js` (`T3/T4`), `tests/e2e/journeys.e2e.test.js` |
| AC-08 | `tests/e2e/journeys.e2e.test.js` (`AC-14 + AC-08`), `tests/e2e/critical-journeys.test.js` |
| AC-09 | `tests/integration/critical-transactions.integration.test.js` (`T5 void`), runtime smoke summary |
| AC-10 | `tests/integration/critical-transactions.test.js` + `tests/e2e/journeys.e2e.test.js` correction flows |
| AC-11 | `tests/integration/mobile-admin-observability.integration.test.js` (`zero-point user is blocked`), Expo runtime screenshot/evidence |
| AC-12 | `tests/integration/mobile-admin-observability.integration.test.js` (`history segments load independently`), Expo runtime smoke summary |
| AC-13 | `tests/contract/api-contract.test.js` (`/api/users/me` contract fields), `tests/integration/mobile-admin-observability.integration.test.js`, Expo my-page runtime screenshot |
| AC-14 | `tests/e2e/journeys.e2e.test.js` + `tests/integration/critical-transactions.integration.test.js` (`T7`) |
| AC-15 | `tests/e2e/critical-journeys.test.js` runbook/artifact checks + runtime smoke trace artifacts |

## Critical Transaction Matrix Coverage (T1..T7)

| Tx | Evidence |
|---|---|
| T1 | `tests/integration/critical-transactions.integration.test.js` + `tests/integration/critical-transactions.test.js` |
| T2 | `tests/integration/critical-transactions.integration.test.js` + `tests/integration/critical-transactions.test.js` + Expo runtime smoke summary |
| T3 | `tests/integration/critical-transactions.integration.test.js` (`closeDueMarkets` + late trade guard) |
| T4 | `tests/integration/critical-transactions.integration.test.js` (`resolve settlement deterministic/idempotent`) |
| T5 | `tests/integration/critical-transactions.integration.test.js` (`void idempotent`) |
| T6 | `tests/integration/critical-transactions.integration.test.js` + `tests/integration/critical-transactions.test.js` |
| T7 | `tests/integration/critical-transactions.integration.test.js` + `tests/integration/critical-transactions.test.js` |
