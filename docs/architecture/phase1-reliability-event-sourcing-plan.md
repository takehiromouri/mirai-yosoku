# Phase 1 Plan: Scalable, High-Reliability Prediction Markets (No Real Money) + Event Sourcing + Outcome Validation

## Summary
Phase 1 must behave like “financial-grade” software even though points aren’t redeemable yet. We will:
- Treat **all point mutations** (seed grant, trade debits/credits, void payouts, settlement payouts, corrections, admin adjustments) as **critical transactions** with **atomicity, idempotency, auditability, and reversibility**.
- Use a **Postgres-backed job worker** for all asynchronous critical workflows (market close, settlement, notifications, ingestion), with **deduplication + retries**.
- Source new markets via **semi-automated feeds → candidate queue → human approval/publish**, enforcing **allowlisted sources** and a **structured resolution policy**.
- Validate outcomes via **admin evidence capture + server-side snapshot/hash**, and support a first-class **correction (re-resolve)** flow that reverses and re-settles deterministically.

## Locked Inputs (from `docs/spec.md` + preferences)
- Phase 1 uses **AMM market price** (LMSR): users buy/sell shares using points; balance never < 0.
- Shares pay fixed settlement: **100 points per winning share**, `0` otherwise.
- Admin resolution workflow: **single-admin + required evidence**.
- Phase 1 supports **built-in correction/re-resolve** (reverse + re-settle), not manual balance patching.
- Event sourcing: **semi-automated feeds + approval**, **allowlist-only** resolution sources, **rolling throughout day** cadence.
- Background jobs: **Postgres-backed worker** (not Redis/BullMQ for Phase 1).

## Scope
This plan covers:
1) Reliability/scalability architecture for critical transactions  
2) Event sourcing (how markets get created at volume)  
3) Outcome validation (how markets resolve correctly + defensibly)  
4) Concrete mitigations: invariants, constraints, testing, observability, runbooks  
5) The minimal admin/editor tooling needed to safely operate Phase 1  

Out of scope: real-money, redemption, ad-watch callbacks, offerwalls, SSE/WebSockets (per v2 Phase 1 deferrals).

---

## 1) Reliability Model: “Critical Transactions” and Core Guarantees

### 1.1 Define critical transactions (must be correct under retries, concurrency, partial failures)
- **T1: Onboarding seed grant** (~500 points)  
- **T2: Execute trade (buy/sell)** (debit/credit points + update AMM state + update position)  
- **T3: Close market for betting** (prevent late writes even if scheduler lags)  
- **T4: Resolve market → settlement** (compute deterministic payouts; write outcomes)  
- **T5: Void market** (neutral cancel payout, close positions; notify)  
- **T6: Correct (re-resolve)** (reverse prior settlement effects; re-run settlement)  
- **T7: Admin balance adjustment** (rare, guarded, fully audited)  

### 1.2 Non-negotiable guarantees (enforced in code + DB + monitoring)
- **Atomicity:** each critical transaction is one DB transaction (or a small, explicitly staged saga with outbox).
- **Idempotency:** every state-changing API and job handler accepts an **idempotency key**; duplicates are safe.
- **Auditability:** every balance change is recorded in an immutable **ledger** with references + reasons.
- **Reversibility:** all settlement effects can be reversed via compensating ledger entries (no silent edits).
- **Determinism:** settlement is reproducible from stored “inputs” (position snapshot at close, winning option, rules version).

### 1.3 Data correctness strategy (defense in depth)
- **Ledger-first:** balances are derived from the ledger; any cached balance is a projection, continuously reconciled.
- **No floats:** store all amounts as integers (`BIGINT`), never `number` math for persistence.
- **DB constraints for invariants:** “balance never negative”, “single-sided position per user per market”, “close_at < resolution_date”, “cannot trade if not open”, etc.
- **Explicit state machines:** markets/trades/positions have strict allowed transitions and rejection of invalid transitions.
- **Correction safety:** correction must not create negative balances; if reversal would overdraw, record `points_debt` and block trading until repaid.
- **Snapshot writer serialization (local SQLite harness):** state snapshot hydrate/persist path is wrapped in write transactions (`BEGIN IMMEDIATE`) across API and worker so concurrent writers do not silently overwrite each other.
- **Scale caveat:** full-state snapshot persistence in the local SQLite harness is correctness-oriented but not the target 1M-DAU runtime shape; production-scale path requires normalized Postgres transactional writes instead of per-request full-state blob serialization.
- **Hot-path index policy:** request-time critical paths must avoid whole-state scans (trade/ledger/job key lookups use maintained indexes and O(1) map access patterns).
- **Outbox bounded work + retention:** outbox delivery is attempted in bounded batches per worker tick, and terminal outbox events are pruned by housekeeping retention to prevent unbounded scan growth.
- **Worker lock discipline:** idle worker ticks must avoid acquiring write locks when no due jobs/outbox work exists, so trade latency SLOs are not degraded by background polling contention.

---

## 2) Proposed Architecture (Phase 1, scalable path without overbuilding)

### 2.1 Services (modular monolith deployables)
- `api`: REST APIs (users, markets, trades, admin)
- `worker`: Postgres-backed background jobs (close, settlement, ingestion, notifications)
- `scheduler`: enqueue periodic jobs (or worker runs cron-like schedules)
- `admin`: admin/editor UI surface (market create/edit, candidate review, resolve/correct, user search, adjustments)
- `mobile`: primary user app (Phase 1 UX)
- `web`: secondary user app track (post-Phase-1 parity target)

### 2.2 Postgres-backed jobs (reliability)
Use a Postgres-backed job system for Phase 1:
- **Decision:** Graphile Worker (see `/Users/tank/Code/mirai-yosoku/docs/decisions/adr-job-queue-graphile-worker.md`) with:
  - at-least-once delivery
  - job uniqueness keys / dedupe
  - visibility into retries + DLQ equivalents
  - concurrency controls per queue

Job handlers must be idempotent and keyed:
- `market.close:{market_id}`
- `market.settle:{market_id}:{settlement_run_id}`
- `market.void:{market_id}:{void_id}`
- `ingest.feed:{source_id}:{cursor_or_window}`
- `notify.market_resolved:{market_id}:{resolution_id}`

### 2.3 Outbox pattern (for side effects)
All external/async side effects are written to an **outbox table** inside the same DB tx as the state change:
- Settlement writes `outbox_events` for notifications.
- Ingestion writes `outbox_events` for “candidate_ready” if needed.

Worker consumes outbox and marks delivered; retries are safe.

### 2.4 Mobile client architecture (Phase 1 locked)
- Framework/workflow: **Expo React Native managed workflow**.
- Navigation: **Expo Router** with canonical tabs (`Home`, `History`, `My Page`) and typed deep-link paths.
- Data sync: query cache + polling model for server state (no SSE/WebSocket in Phase 1).
- Session/auth storage: refresh token in secure device storage; access token short-lived and rotated via API refresh contract.
- Push: `expo-notifications` token capture and backend registration via `POST /api/notifications/push-token`.
- Release model: EAS build/update environments for `development`, `staging`, and `production`; OTA only for non-breaking changes.
- Analytics: all screen views and user-triggered actions emit structured product analytics events.

---

## 3) Data Model Additions (minimal but correctness-oriented)

### 3.1 Core tables (Phase 1)
- `users` (profile, auth identities)
- `markets` (status, close_at, resolution_date, resolution_criteria, resolution_source, etc.)
- `market_options` (label, display_order, **q_points**, is_winner)
- `trades` (immutable buy/sell events)
- `positions` (current shares per user per market)
- `position_snapshots` (frozen shares per user per market at close for deterministic settlement/correction)

### 3.2 Ledger + idempotency (critical)
Add:
- `ledger_accounts` + `ledger_entries` (supports users + internal reserves)
  - `ledger_accounts`: `type` (`user` | `market_reserve` | `platform_reserve`), `user_id`/`market_id` uniqueness where applicable
  - `ledger_entries`: `account_id`, `currency='points'`, `amount` (signed BIGINT), `type`, `reference_type`, `reference_id`, `idempotency_key`, `created_at`
- `balance_projections`
  - `user_id`, `points_balance` (cached), `points_debt` (cached), `updated_at`
- `settlement_runs`
  - `id`, `market_id`, `status`, `started_at`, `finished_at`, `trigger` (resolve/void/correct), `inputs_hash`
- `market_state_snapshots`
  - `market_id`, `snapshot_type='close'|'settle'`, `captured_at`
  - per-option `q_points` and per-user position snapshot hashes
- `admin_audit_log`
  - `admin_id`, `action`, `entity_type`, `entity_id`, `request_id`, `diff`, `reason`, timestamps

### 3.3 Outcome evidence (defensible resolution)
Add:
- `market_resolutions`
  - `id`, `market_id`, `resolved_by_admin_id`, `resolved_at`, `winning_option_id`, `resolution_note`
- `resolution_evidence`
  - `resolution_id`, `source_url`, `source_domain`, `captured_at_utc`
  - `http_status`, `content_type`, `content_sha256`
  - `extracted_fact` (short text), `raw_snapshot_location` (optional, e.g., blob store key)

### 3.4 Event sourcing (candidate pipeline)
Add:
- `event_sources` (allowlist config persisted)
  - `id`, `name`, `type` (RSS/JSON/manual), `base_url/domain`, `enabled`, `category_tags`
- `event_candidates`
  - `id`, `source_id`, `external_id` (or URL), `title`, `url`, `published_at`, `summary`
  - `dedupe_hash`, `raw_payload` (JSON), `status` (new/reviewing/approved/rejected/converted)
- `event_candidate_decisions`
  - `candidate_id`, `decided_by_admin_id`, `decision`, `reason`, `created_at`
- `candidate_to_market_links`
  - `candidate_id`, `market_id` (once converted)

---

## 4) Event Sourcing Plan (Semi-automated feeds + approval, rolling cadence)

### 4.1 Phase 1 workflow (end-to-end)
1. **Ingest**: worker fetches feed items from `event_sources` on a rolling schedule (e.g., every 5–15 minutes per source).
2. **Normalize + dedupe**:
   - compute `dedupe_hash = sha256(normalized_title + canonical_url + date_bucket)`
   - enforce unique constraint to prevent duplicate candidates
3. **Queue for review**:
   - create `event_candidates(status='new')`
4. **Editorial review in Admin**:
   - list “New Candidates”
   - actions: Approve → Convert to Market, Reject, Snooze
5. **Convert candidate → market draft**:
   - create a **market draft** prefilled with title/description/source link
   - editor must complete structured fields (below) and run validation checklist
6. **Publish market**:
   - transition `market.status='open'`
   - schedule `market.close` job at `close_at`

### 4.2 Market creation templates (reduce errors, increase throughput)
Create **market templates** by category (sports/finance/weather/politics/etc.) that prefill:
- recommended `close_at` offset rules
- `resolution_date` rules
- required evidence source types
- option patterns (binary vs multi-option)

### 4.3 Editorial quality gates (hard validation + checklist)
Hard validation (API rejects publish):
- `close_at < resolution_date`
- status transitions valid
- options count >= 2
- option labels unique within market
- resolution criteria present and structured (not free-form only; see 4.4)
- resolution source domain is allowlisted (see 5.2)
- AMM configuration is valid:
  - `pricing_model = AMM_LMSR`
  - `payout_points_per_share = 100`
  - `b_points` present and within global bounds
  - per-trade and per-user share limits present and within global bounds

Checklist (UI requires acknowledgement, stored in audit log):
- “Outcome is objectively resolvable”
- “Source is stable and accessible”
- “No ambiguous wording”
- “Time window clear”
- “Option set complete and mutually exclusive”

### 4.4 Structured resolution criteria (to enable consistent validation)
Add fields in market creation UI (and persist):
- `resolution_method`: `manual_evidence` (Phase 1 default) | `auto_check` (Phase 2+)
- `resolution_fact_type`: enum by category (e.g., `final_score`, `closing_price`, `official_result`)
- `resolution_fact_path`: optional pointer for future auto-check (JSONPath-like or “value to extract” notes)
- `resolution_source_hint`: allowlist entry reference (not just a raw URL)

---

## 5) Outcome Validation Plan (Allowlist sources + evidence snapshots + correction)

### 5.1 Phase 1 resolution workflow (safe by default)
- Markets enter **Pending Resolution** queue when `now >= resolution_date` and status is `betting_closed`.
- Admin resolves by selecting winning option(s) (exactly one for Phase 1) and providing evidence:
  - at least 1 allowlisted `source_url`
  - short extracted fact (“Team A 3–1 Team B”, “USD/JPY 151.23 at close”, etc.)
- On resolve:
  1) create `market_resolutions` + `resolution_evidence`
  2) system fetches `source_url` server-side and stores snapshot hash (and optionally blob snapshot)
  3) enqueue `market.settle`

### 5.2 Allowlist-only sources (enforced)
- Maintain `event_sources` and a separate `resolution_source_allowlist` (or reuse `event_sources` domains) per category.
- Admin UI only allows selecting from allowlisted sources (can paste URL but must match allowlist domain).
- If a source becomes unavailable, resolution must either:
  - use an alternate allowlisted source, or
  - void market with reason “source unavailable” (audited)

### 5.3 Settlement correctness (AMM, points-only)
Settlement inputs must be stored and hashed:
- position snapshot at betting close (per user shares per option)
- AMM state snapshot at betting close (`q_points` per option, `b_points`)
- winning option id
- payout per share points (Phase 1: `100`)

Settlement behavior (idempotent):
- mark market resolved
- for each user:
  - credit `shares_on_winner * 100` points
- enforce invariants post-settlement:
  - no user balance negative
  - market maker reserve never negative
  - total payout equals `100 * total_winning_shares_at_close`

### 5.4 Correction (re-resolve) flow (first-class)
Admin action “Correct Outcome”:
- requires reason and evidence (same allowlist rules)
- creates a new `market_resolutions` record with `supersedes_resolution_id`
- triggers `market.correct` job:
  1) compute reversal entries by referencing the prior settlement run outputs (do not recompute from current state)
  2) write compensating ledger entries to reverse prior payouts
  3) re-run settlement with new winner against the **same close snapshot**
  4) mark result records updated (new winner and payout totals)
- Notify affected users (outbox event)

Constraints:
- Correction is allowed anytime in Phase 1 (since no real money) and must be heavily audited and alerting-enabled.

---

## 6) Risk Analysis → Concrete Mitigations (Phase 1)

### 6.1 Critical bug classes (and mitigations)
1) **Double debit/credit from retries**
   - idempotency keys + unique constraints (`ledger_entries.idempotency_key`)
   - job uniqueness keys; handler idempotency
2) **Race conditions on trade execution near close**
   - DB-side guard: reject if `market.status != open` OR `now >= close_at`
   - transaction uses row lock on market + user balance projection
3) **Incorrect settlement due to mutable positions/state**
   - freeze inputs: close snapshot stored once; settlement uses snapshot only
4) **Rounding / conservation errors**
   - deterministic rounding rules; store per-market reconciliation totals; alert on mismatch
5) **Numeric instability (AMM math)**
   - deterministic decimal arithmetic + log-sum-exp; forbid float math for pricing/cost
5) **Admin mis-resolution**
   - evidence required; allowlist enforced; snapshot/hash stored; correction flow supported
6) **Silent drift between cached balances and ledger**
   - nightly (and on-demand) reconciliation job + alert; admin tooling to inspect diffs
7) **Bad migrations/data corruption**
   - expand/contract migrations; CI migration checks; backups + restore drills
8) **Timezone errors (UTC/JST)**
   - store UTC; convert for UI; tests around JST midnight; scheduler uses explicit timezone handling
9) **Ingestion spam/duplicates/low-quality events**
   - dedupe hashes; per-source rate caps; candidate review required; start-review/approve/reject tooling

### 6.2 Security/abuse minimums (Phase 1)
- Auth required for all state-changing APIs
- Rate limiting by user + IP for trade execution and admin endpoints
- Strict RBAC for admin actions; 2FA optional later but log all admin activity now
- Input validation schemas for all endpoints; reject unknown fields

---

## 7) Validation Strategy (tests + checks that prove reliability)

### 7.1 Unit tests (determinism)
- LMSR pricing tests (multi-option): prices sum to 100 points per share across options
- buy cost / sell proceeds monotonicity tests
- rounding direction tests (buy uses ceil; sell uses floor)
- bounded loss calculation tests (`max_loss = b * ln(N)`)
- void payout formula tests (`floor((shares_at_close * 100) / option_count)`)
- idempotency behavior for each critical transaction type

### 7.2 Integration tests (DB + concurrency)
- placing trade twice with same idempotency key returns same result and does not double-debit
- two concurrent trades cannot overspend user balance
- trade at/after close_at is rejected even if status not yet flipped
- settlement job re-run is no-op (idempotent)
- correction reverses prior settlement exactly and re-applies new settlement correctly

### 7.3 E2E scenarios (happy paths)
- onboarding → seed grant → buy shares → close → resolve → settlement → history shows result
- void flow applies neutral cancel payout and closes positions
- correction flow updates outcomes and balances

### 7.4 Load & scalability checks (Phase 1 targets)
- market listing pagination and query plans
- trade write throughput under contention on hot markets
- worker job backlog processing time under bursts
- reproducible runtime harness evidence (`pnpm load:runtime`) captured under `artifacts/load/`, including staged concurrency probes and cluster headroom estimation

---

## 8) Observability + Operations (prevent “unknown wrong balances”)

### 8.1 Metrics and alerts (Phase 1 must-have)
- settlement queue lag / age of oldest job
- count of failed settlement runs
- reconciliation drift count and magnitude
- negative-balance invariant violations (should be impossible; alert if ever observed)
- admin correction rate spikes
- ingestion failure rate per source

### 8.2 Runbooks (docs to create)
- `docs/operations/runbook-settlement-incident.md` (what to do if settlement stuck/failed)
- `docs/operations/runbook-balance-drift.md` (reconcile, re-run jobs, escalation)
- `docs/operations/runbook-ingestion-source-failure.md` (disable source, fallback process)

---

## 9) Documentation Deliverables (required by repo workflow)
Create/update these source-of-truth docs as part of implementation:
- `docs/architecture/ledger-and-idempotency.md` (patterns, schemas, invariants)
- `docs/product/spec/event-sourcing-pipeline.md` (ingestion → candidate review → publish)
- `docs/product/spec/admin-ops-workflows.md` (resolve/void/correct workflows + evidence rules)
- `docs/quality/test-matrix-critical-transactions.md` (T1–T7 mapped to tests)
- `docs/quality/risk-register.md` (tracked risks, mitigations, owners)
- `docs/decisions/adr-job-queue-graphile-worker.md` (why Graphile Worker)
- `docs/decisions/adr-outcome-evidence-snapshots.md` (why snapshot/hash, storage approach)

---

## 10) Acceptance Criteria (Phase 1 “high reliability” bar)
- All critical transactions T1–T7 are atomic + idempotent + audited.
- Settlement is deterministic and reproducible from stored inputs (snapshots + resolution).
- System prevents late trades after `close_at` even under scheduler lag.
- Admin cannot resolve without allowlisted evidence; evidence capture produces a stored hash.
- Correction flow reverses prior settlement and re-settles without manual balance edits.
- Reconciliation detects any drift; alerts fire; runbooks exist.
- Event sourcing pipeline ingests candidates, dedupes, and requires approval to publish.

## Assumptions / Defaults (explicit)
- Phase 1 resolution is primarily **manual** but evidence is captured in a structured, enforceable way to enable later automation.
- We start with RSS/JSON feeds that are legally usable for ingestion; candidate creation stores minimal metadata and links rather than scraping full articles by default.
- Correction window is unrestricted in Phase 1 (audited + alerting).
