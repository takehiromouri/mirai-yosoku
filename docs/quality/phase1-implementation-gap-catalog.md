# Phase 1 Implementation Gap Catalog

Last reviewed: 2026-02-14

## Purpose

Catalog high-confidence gaps between current implementation and Phase 1 source-of-truth docs so planning and execution can reference one file.

## Status Legend

- `missing`: required behavior is not present in runtime code.
- `partial`: some behavior exists, but key required parts are not implemented.
- `deferred`: explicitly deferred by Phase 1 scope docs.

## Gap Catalog

| ID | Area | Spec Requirement | Current Implementation Evidence | Status |
|---|---|---|---|---|
| G-01 | Event sourcing ingestion | Worker should run `ingest.feed:{source_id}:{window}` and ingest from allowlisted feeds (`/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:19`, `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md:79`). | Candidate creation is manual via `POST /api/admin/candidates/ingest` (`/Users/tank/Code/mirai-yosoku/apps/api/src/app.js:605`). Worker only closes markets and delivers outbox (`/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js:37`). | `missing` |
| G-02 | Ingestion failure controls | Repeated source failures should auto-disable after threshold and alert (`/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:63`, `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-env-config-contract.md:57`). | `ingestFailureDisableThreshold` exists in config (`/Users/tank/Code/mirai-yosoku/packages/core/src/config.js:22`) and source fields exist in state (`/Users/tank/Code/mirai-yosoku/packages/core/src/state.js:125`), but no runtime code updates `failureStreak`/`lastFetchedAt` or auto-disables on failures. | `missing` |
| G-03 | Job system architecture | Phase 1 decision requires Graphile Worker with durable job semantics (`/Users/tank/Code/mirai-yosoku/docs/decisions/adr-job-queue-graphile-worker.md:18`, `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md:67`). | No Graphile Worker dependency in root package (`/Users/tank/Code/mirai-yosoku/package.json`), and worker is `setInterval` polling (`/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js:57`). | `missing` |
| G-04 | Resolve/correct scheduling | Resolve workflow should enqueue settlement job (`/Users/tank/Code/mirai-yosoku/docs/product/spec/admin-ops-workflows.md:59`). | `adminResolveMarket` and `adminCorrectMarket` run settlement inline (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:1545`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:1746`) instead of enqueueing. | `missing` |
| G-05 | Evidence capture | On resolve, server should fetch evidence URL and store snapshot hash from fetched content (`/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md:213`). | Evidence record hash is computed from `source_url + extracted_fact`, with fixed `httpStatus=200` and `contentType='text/plain'` (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:1445`). No fetch implementation. | `missing` |
| G-06 | Source allowlist enforcement for ingest | Ingestion should be allowlist-driven by source/domain policy (`/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:11`). | `ingestCandidate` validates only source existence and enabled state (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:2062`). It does not enforce candidate URL domain matches source domain. | `partial` |
| G-07 | Push delivery | Phase 1 includes basic push delivery via Expo integration (`/Users/tank/Code/mirai-yosoku/docs/spec.md:336`). | Push token registration exists (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:828`), but worker only creates in-app notification rows from outbox (`/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js:20`). No provider send path. | `missing` |
| G-08 | Analytics catalog checks | Unknown/unregistered event name rate should be measured and event catalog should be enforced (`/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:48`, `/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:55`). | Server analytics validation checks only required and forbidden fields (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:2130`). No event-name catalog validation in ingest path. | `partial` |
| G-09 | Candidate ingest idempotency contract | State-changing endpoints marked idempotent should persist key/body contract (`/Users/tank/Code/mirai-yosoku/docs/product/spec/api-contract.md:87`, `/Users/tank/Code/mirai-yosoku/docs/architecture/ledger-and-idempotency.md:29`). | Endpoint requires `Idempotency-Key` (`/Users/tank/Code/mirai-yosoku/apps/api/src/app.js:607`) but does not pass it to engine idempotency store (`/Users/tank/Code/mirai-yosoku/apps/api/src/app.js:618`). Dedupe is hash-based only (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:2069`). | `partial` |
| G-10 | Settlement/outbox state machines | Settlement runs should support `queued/running/succeeded/failed`; outbox should support `pending/delivered/failed` (`/Users/tank/Code/mirai-yosoku/docs/product/spec/state-machines.md:79`, `/Users/tank/Code/mirai-yosoku/docs/product/spec/state-machines.md:91`). | Runtime uses only subset: settlement runs written as `running/succeeded` for resolve/correct and direct `succeeded` for void (`/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:1536`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:1630`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js:1718`); worker sets outbox to `delivered` only (`/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js:16`). | `partial` |
| G-11 | Operational metrics and alerts | Phase 1 observability doc defines required metrics and alerts (`/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:11`, `/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:75`). | Runtime has request trace persistence (`/Users/tank/Code/mirai-yosoku/apps/api/src/persistence.js:51`) and worker console summaries (`/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js:47`), but no implemented metrics/alert pipeline in app code. | `missing` |

## Explicitly Deferred (Not Release Gaps for Phase 1)

| ID | Item | Source | Status |
|---|---|---|---|
| D-01 | Candidate `snooze` state/action | `/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:44` | `deferred` |
| D-02 | SSE/WebSocket realtime infra | `/Users/tank/Code/mirai-yosoku/docs/spec.md:452` | `deferred` |
| D-03 | Full leaderboard payout distribution jobs | `/Users/tank/Code/mirai-yosoku/docs/spec.md:450` | `deferred` |

## Notes

- This document tracks implementation gaps only; it does not change product scope.
- Update this file when any listed gap is implemented, removed, or reclassified.
