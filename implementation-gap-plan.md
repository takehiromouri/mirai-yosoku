# Phase 1 Implementation Gap Plan (G-01..G-11)

**Overall Progress:** `100%`

## Scope
Implement the Phase 1 gaps listed in `docs/quality/phase1-implementation-gap-catalog.md` end-to-end, aligned to the source-of-truth docs in `AGENTS.md`.

## Locked Decisions (From This Thread)
- Human approval/publish remains required in Phase 1 (no auto-publish).
- Ingestion uses “free” sources for breadth; ToS risk is accepted for now.
- We may fetch article text and send it to OpenRouter for LLM draft generation.
- If OpenRouter fails: retry up to 3 times; if still failing, drop the item (no candidate).
- Settlement is blocked until evidence capture fetch+hash succeeds.
- Evidence storage is metadata + `content_sha256` only (no body snapshot).
- Push notifications: participants-only.
- Analytics in production: accept unknown `event_name`, measure unknown-rate (“B” behavior).

## Tasks

- [x] 🟩 **Step 1: Add OpenRouter Integration (Config + Client)**
  - [x] 🟩 Add env/config entries for OpenRouter (`OPENROUTER_API_KEY`, model id, timeouts).
  - [x] 🟩 Implement a minimal OpenRouter client (JSON schema prompt, retry x3, fail closed).
  - [x] 🟩 Define the LLM output schema for “candidate → market draft” (title, description, category, options, resolution criteria, close_at/resolution_date suggestions).

- [x] 🟩 **Step 2: Extend Event Source + Candidate Data Model for Feed Ingestion**
  - [x] 🟩 Update DB schema + engine state to store per-source `feed_url` and ingestion settings (RSS/JSON).
  - [x] 🟩 Store candidate provenance needed for audit and determinism:
    - [x] 🟩 canonical URL + deterministic `dedupe_hash` (spec algorithm).
    - [x] 🟩 hash of extracted article text sent to LLM (`llm_input_sha256`) and LLM output metadata (`model`, `prompt_hash`, `output_sha256`).
  - [x] 🟩 Enforce allowlist rules for candidate URLs (domain matching policy).

- [x] 🟩 **Step 3: Implement Durable Job Execution for Phase 1 Worker Semantics**
  - [x] 🟩 Implement the Phase 1 job API/abstraction that supports:
    - [x] 🟩 unique job keys (e.g., `ingest.feed:{source_id}:{window}`, `market.close:{market_id}`, `evidence.capture:{resolution_id}:{evidence_id}`, `market.settle:{market_id}:{settlement_run_id}`).
    - [x] 🟩 retries + failure status surfaced for ops.
  - [x] 🟩 Integrate Graphile Worker for Postgres environments (per ADR), while preserving the local SQLite RC harness behavior.
  - [x] 🟩 Update worker entrypoint to execute jobs instead of `setInterval` polling-only logic.

- [x] 🟩 **Step 4: Implement Feed Ingestion Jobs (G-01, G-02, G-06, G-09)**
  - [x] 🟩 Add `ingest.feed:{source_id}:{window}` job handler:
    - [x] 🟩 fetch feed (RSS/JSON) on cadence, normalize items.
    - [x] 🟩 compute `dedupe_hash` deterministically; insert `event_candidates(status='new')` idempotently.
    - [x] 🟩 fetch article text when configured; send to OpenRouter; retry x3; drop on persistent failure.
  - [x] 🟩 Update failure controls:
    - [x] 🟩 increment `failure_streak`, set `last_fetched_at` on success, auto-disable after threshold.
  - [x] 🟩 Wire `POST /api/admin/candidates/ingest` to true idempotency-key semantics (not header-only).

- [x] 🟩 **Step 5: Make Resolve/Correct Async With Evidence Capture Gate (G-04, G-05, G-10)**
  - [x] 🟩 Change admin resolve/correct to:
    - [x] 🟩 write resolution + evidence rows immediately.
    - [x] 🟩 create `settlement_runs(status='queued')`.
    - [x] 🟩 enqueue evidence capture jobs; enqueue settlement only after evidence capture succeeds.
  - [x] 🟩 Implement `evidence.capture:{resolution_id}:{evidence_id}` job:
    - [x] 🟩 fetch URL with timeout/size caps; store `http_status`, `content_type`, `content_sha256`, `captured_at_utc`.
    - [x] 🟩 mark capture failure and surface alerting signal when retries exhausted.
  - [x] 🟩 Implement `market.settle:{market_id}:{settlement_run_id}` and correction job semantics to drive:
    - [x] 🟩 settlement run state machine (`queued/running/succeeded/failed`).
    - [x] 🟩 outbox event state machine (`pending/delivered/failed`).

- [x] 🟩 **Step 6: Push Delivery via Expo (Participants-Only) (G-07)**
  - [x] 🟩 Implement push provider selection (`PUSH_PROVIDER=noop|expo`) using existing push token registration.
  - [x] 🟩 Deliver pushes only to participants/affected users (positions at close / corrected users list).
  - [x] 🟩 Handle provider errors by marking outbox delivery failed and disabling bad tokens when appropriate.

- [x] 🟩 **Step 7: Analytics Catalog Enforcement (“B” in Prod) + Unknown Rate (G-08)**
  - [x] 🟩 Create an event catalog source-of-truth file and wire server-side validation:
    - [x] 🟩 accept unknown names in production, but record unknown-rate.
    - [x] 🟩 support strict mode for staging/CI (reject unknown).
  - [x] 🟩 Extend `/api/analytics/events` response to include unknown-rate signal alongside existing required/forbidden checks.

- [x] 🟩 **Step 8: Minimal Metrics + Alerts Plumbing (G-02, G-11)**
  - [x] 🟩 Implement minimal counters/timers for:
    - [x] 🟩 ingestion freshness + failures/auto-disables.
    - [x] 🟩 job retries/failures and oldest-job age by type.
    - [x] 🟩 settlement run status counts and failed runs.
    - [x] 🟩 analytics unknown-rate.
  - [x] 🟩 Implement a minimal “alert event” path (durable record + logs) for runbooks:
    - [x] 🟩 ingestion failure streak threshold hit.
    - [x] 🟩 evidence capture failure blocking settlement.
    - [x] 🟩 settlement job failure.

- [x] 🟩 **Step 9: Update Tests + Docs Artifacts**
  - [x] 🟩 Update integration tests to reflect async resolve/correct (worker/job execution required in test harness).
  - [x] 🟩 Add tests for ingestion retries (OpenRouter retry x3 then drop) and source auto-disable behavior.
  - [x] 🟩 Update source-of-truth docs impacted by final behavior (pipeline, env contract, observability, state machines).
  - [x] 🟩 Update `docs/quality/phase1-implementation-gap-catalog.md` statuses for implemented gaps.
