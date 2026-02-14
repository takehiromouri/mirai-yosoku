# Phase 1 Implementation Gap Catalog

Last reviewed: 2026-02-14

## Purpose

Catalog high-confidence gaps between current implementation and Phase 1 source-of-truth docs so planning and execution can reference one file.

## Status Legend

- `implemented`: required behavior is present in runtime code and verified by tests.
- `missing`: required behavior is not present in runtime code.
- `partial`: some behavior exists, but key required parts are not implemented.
- `deferred`: explicitly deferred by Phase 1 scope docs.

## Gap Catalog

| ID | Area | Spec Requirement | Current Implementation Evidence | Status |
|---|---|---|---|---|
| G-01 | Event sourcing ingestion | Worker should run `ingest.feed:{source_id}:{window}` and ingest from allowlisted feeds (`/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:19`, `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md:79`). | Implemented recurring ingest jobs and handlers in `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js` and `/Users/tank/Code/mirai-yosoku/apps/worker/src/ingestion.js`. | `implemented` |
| G-02 | Ingestion failure controls | Repeated source failures should auto-disable after threshold and alert (`/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:63`, `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-env-config-contract.md:57`). | Implemented `failureStreak` updates, `lastFetchedAt`, auto-disable, and alert creation in `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js`; verified by `/Users/tank/Code/mirai-yosoku/tests/integration/ingestion-worker.integration.test.js`. | `implemented` |
| G-03 | Job system architecture | Phase 1 decision requires Graphile Worker with durable job semantics (`/Users/tank/Code/mirai-yosoku/docs/decisions/adr-job-queue-graphile-worker.md:18`, `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md:67`). | Implemented job abstraction in `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js`, worker job execution path in `/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js`, and Graphile Worker dependency/bootstrap for Postgres mode (`/Users/tank/Code/mirai-yosoku/package.json`, `/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js`). | `implemented` |
| G-04 | Resolve/correct scheduling | Resolve workflow should enqueue settlement job (`/Users/tank/Code/mirai-yosoku/docs/product/spec/admin-ops-workflows.md:59`). | Implemented queued settlement runs + evidence jobs from resolve/correct in `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js`; settlement executed by `market.settle` job handler in `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js`. | `implemented` |
| G-05 | Evidence capture | On resolve, server should fetch evidence URL and store snapshot hash from fetched content (`/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md:213`). | Implemented evidence capture job with fetch + hash metadata-only storage in `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js` and `/Users/tank/Code/mirai-yosoku/apps/worker/src/ingestion.js`; settlement blocked on capture success. | `implemented` |
| G-06 | Source allowlist enforcement for ingest | Ingestion should be allowlist-driven by source/domain policy (`/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:11`). | Implemented source domain enforcement in `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js` (`sourceDomainMatches`, ingest URL checks). | `implemented` |
| G-07 | Push delivery | Phase 1 includes basic push delivery via Expo integration (`/Users/tank/Code/mirai-yosoku/docs/spec.md:336`). | Implemented provider-based push delivery (`noop|expo`) in `/Users/tank/Code/mirai-yosoku/apps/worker/src/push.js` and participants-only outbox fanout in `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js`. | `implemented` |
| G-08 | Analytics catalog checks | Unknown/unregistered event name rate should be measured and event catalog should be enforced (`/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:48`, `/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:55`). | Implemented analytics event catalog + unknown-rate tracking in `/Users/tank/Code/mirai-yosoku/packages/core/src/analyticsCatalog.js`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js`, and strict-mode handling in `/Users/tank/Code/mirai-yosoku/apps/api/src/app.js`. | `implemented` |
| G-09 | Candidate ingest idempotency contract | State-changing endpoints marked idempotent should persist key/body contract (`/Users/tank/Code/mirai-yosoku/docs/product/spec/api-contract.md:87`, `/Users/tank/Code/mirai-yosoku/docs/architecture/ledger-and-idempotency.md:29`). | `POST /api/admin/candidates/ingest` now passes idempotency key to engine and uses idempotency store (`/Users/tank/Code/mirai-yosoku/apps/api/src/app.js`, `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js`). | `implemented` |
| G-10 | Settlement/outbox state machines | Settlement runs should support `queued/running/succeeded/failed`; outbox should support `pending/delivered/failed` (`/Users/tank/Code/mirai-yosoku/docs/product/spec/state-machines.md:79`, `/Users/tank/Code/mirai-yosoku/docs/product/spec/state-machines.md:91`). | Implemented full settlement run transitions + failure marking in `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js`; implemented outbox `pending/delivered/failed` delivery path in `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js`. | `implemented` |
| G-11 | Operational metrics and alerts | Phase 1 observability doc defines required metrics and alerts (`/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:11`, `/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md:75`). | Implemented metrics + alert record path (`operationalMetrics`, `operationalAlerts`) in `/Users/tank/Code/mirai-yosoku/packages/core/src/engine.js`; worker updates queue/settlement metrics and emits alert events in `/Users/tank/Code/mirai-yosoku/apps/worker/src/worker.js` and `/Users/tank/Code/mirai-yosoku/apps/worker/src/job-handlers.js`. | `implemented` |

## Explicitly Deferred (Not Release Gaps for Phase 1)

| ID | Item | Source | Status |
|---|---|---|---|
| D-01 | Candidate `snooze` state/action | `/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md:44` | `deferred` |
| D-02 | SSE/WebSocket realtime infra | `/Users/tank/Code/mirai-yosoku/docs/spec.md:452` | `deferred` |
| D-03 | Full leaderboard payout distribution jobs | `/Users/tank/Code/mirai-yosoku/docs/spec.md:450` | `deferred` |

## Notes

- This document tracks implementation gaps only; it does not change product scope.
- Update this file when any listed gap is implemented, removed, or reclassified.
