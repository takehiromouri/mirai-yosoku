# Phase 1 Implementation Plan (Execution Tracking)

**Overall Progress:** `100%`

## Startup Checklist

- [x] 🟩 `SPEC_PATH` (`/Users/tank/Code/mirai-yosoku/docs/spec.md`) loaded.
- [x] 🟩 `PLAN_PATH` (`/Users/tank/Code/mirai-yosoku/docs/plan.md`) loaded.
- [x] 🟩 Runtime gap report completed and prioritized over contract-only completeness.
- [x] 🟩 Dependency-ordered backlog created and executed runtime-first.

## Gap Report

### Contract complete only (initial state)
- [x] 🟩 Phase 1 API/UX/quality contracts and acceptance docs existed.
- [x] 🟩 Core domain logic for auth/onboarding/trade/settlement/correction existed.
- [x] 🟩 Expo route contracts existed under `apps/mobile/app`, but they were non-runtime stubs.

### Runtime productized (initially release-blocking)
- [x] 🟩 Workspace and command contract missing (`pnpm` scripts, typecheck/test/build gates).
- [x] 🟩 Source tree existed only as compiled `dist` artifacts.
- [x] 🟩 No DB migration/apply runtime and no persistent state wiring.
- [x] 🟩 No runnable mobile/admin surfaces wired to live backend.
- [x] 🟩 No runtime smoke artifacts (logs/traces/evidence bundle).
- [x] 🟩 No first-class Expo React Native runtime wired end-to-end with live backend and runtime proof.

## Executed Backlog

- [x] 🟩 **Step 1: Recreate runnable workspace and command contract**
  - [x] 🟩 Added root `package.json` with required gates.
  - [x] 🟩 Rehydrated source tree under `apps/`, `packages/`, `scripts/`.
  - [x] 🟩 Added typecheck/build/runtime smoke scripts.

- [x] 🟩 **Step 2: Real DB + migration pipeline and persistence**
  - [x] 🟩 Added migration apply script and Phase 1 schema migration.
  - [x] 🟩 Added DB-backed runtime persistence (`engine_state_snapshots`, request traces, analytics events).
  - [x] 🟩 Wired API/worker to hydrate/persist live state through SQLite DB.

- [x] 🟩 **Step 3: Backend + worker runtime integration**
  - [x] 🟩 API server now runs with DB-backed state + trace capture hooks.
  - [x] 🟩 Worker loop closes due markets and delivers outbox notifications.
  - [x] 🟩 Added runtime smoke workflow script with reproducible artifacts.

- [x] 🟩 **Step 4: Admin surface implementation**
  - [x] 🟩 Implemented `/admin` web surface for login, candidate review, market ops, balance adjustment.
  - [x] 🟩 Added admin candidate ingestion endpoint for end-to-end candidate workflow verification.

- [x] 🟩 **Step 5: Mobile surface implementation (web harness)**
  - [x] 🟩 Implemented `/mobile` web surface for auth/onboarding/phone/home/trade/history/my-page.
  - [x] 🟩 Added quote-first trading UX and mapped error copy behavior.
  - [x] 🟩 Added analytics event emission to backend ingest endpoint.

- [x] 🟩 **Step 6: Verification and regression coverage**
  - [x] 🟩 Added unit/integration/contract/e2e suites mapped to AC and T matrix coverage.
  - [x] 🟩 Added persistence/runtime regression tests.
  - [x] 🟩 All required command gates pass.

- [x] 🟩 **Step 7: Operational artifacts and documentation**
  - [x] 🟩 Added runtime verification evidence artifacts in `artifacts/smoke/`.
  - [x] 🟩 Added mobile/admin screenshot artifacts for live runtime verification (`mobile-screenshot.png`, `admin-screenshot.png`).
  - [x] 🟩 Updated risk register with current mitigation status and evidence references.
  - [x] 🟩 Added local runtime/run-command documentation.
  - [x] 🟩 Added AC/T coverage evidence index (`docs/quality/phase1-rc-evidence.md`).

- [x] 🟩 **Step 8: Expo React Native productization uplift**
  - [x] 🟩 Added first-class Expo app package at `apps/mobile-expo` with Expo Router navigation.
  - [x] 🟩 Implemented real auth/onboarding/phone/home/market-trade/history/my-page flows against live backend.
  - [x] 🟩 Implemented secure token persistence, polling refresh, analytics event emission, and UX copy mapping.
  - [x] 🟩 Added API CORS handling for Expo web verification runtime.
  - [x] 🟩 Added `pnpm smoke:mobile` live runtime smoke with screenshots, request traces, and analytics evidence.
  - [x] 🟩 Tightened root release gates so `pnpm typecheck` and `pnpm build` also verify Expo app typecheck/build.
  - [x] 🟩 Updated docs/runbooks/evidence/risk register for Expo runtime behavior and operations.

- [x] 🟩 **Step 9: Expo mobile UX contract hardening**
  - [x] 🟩 Closed runtime gaps for market-not-found state, chart range normalization (`all` UI -> `ALL` API), and segment-local history loading/error handling.
  - [x] 🟩 Added My Page settings routing with dedicated settings surfaces (profile edit, invite-code apply, referral view, legal/support links).
  - [x] 🟩 Expanded mobile analytics action coverage (tab changes, retries, back/home transitions, submit/result events across auth/onboarding/phone/market/history/my-page/settings).
  - [x] 🟩 Added onboarding blocking age-gate modal and stricter phone input validation/back navigation behavior.
  - [x] 🟩 Stabilized runtime smoke harness SQLite startup by cleaning sidecar files and avoiding API/worker migration race during startup.
