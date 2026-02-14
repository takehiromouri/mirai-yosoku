# Scalability and Concurrency Hardening Plan

**Overall Progress:** `100%`

## Tasks

- [x] 🟩 **Step 1: Eliminate cross-process snapshot write races**
  - [x] 🟩 Add write-transaction primitives to persistence (`BEGIN IMMEDIATE`/`COMMIT`/`ROLLBACK`) and configure SQLite busy timeout.
  - [x] 🟩 Wire API request lifecycle to serialize non-read requests with transaction-backed hydrate/persist.
  - [x] 🟩 Wire worker tick lifecycle to use the same write-transaction guard.
  - [x] 🟩 Add integration coverage that reproduces concurrent-writer loss and verifies it is prevented.

- [x] 🟩 **Step 2: Add bounded retention for in-memory durability maps**
  - [x] 🟩 Add engine housekeeping for idempotency record TTL pruning.
  - [x] 🟩 Add engine housekeeping for expired fixed-window rate-limit counters.
  - [x] 🟩 Invoke housekeeping in API and worker hot loops with low-overhead cadence guards.
  - [x] 🟩 Add unit tests for both pruning behaviors.

- [x] 🟩 **Step 3: Optimize hot trading/read paths without changing behavior**
  - [x] 🟩 Add ledger account balance index to state and keep it in sync in ledger writes/reconciliation.
  - [x] 🟩 Reduce `GET /api/markets` participant counting to a single positions pass.
  - [x] 🟩 Replace market-detail user-position scan with direct key lookup.
  - [x] 🟩 Add/adjust tests to lock these semantics.

- [x] 🟩 **Step 4: Make outbox delivery retry-safe under transient failures**
  - [x] 🟩 Extend outbox event model with attempts/next-attempt metadata and reconcile defaults.
  - [x] 🟩 Implement exponential backoff retries with max-attempt terminal failure.
  - [x] 🟩 Add worker integration tests proving retry then success and terminal-failure paths.

- [x] 🟩 **Step 5: Update source-of-truth docs and verify**
  - [x] 🟩 Update architecture/spec docs to reflect implemented transaction guard, retention, and outbox retry behavior.
  - [x] 🟩 Update risk register verification notes for new concurrency and retry coverage.
  - [x] 🟩 Run targeted tests for changed behavior and report results.
