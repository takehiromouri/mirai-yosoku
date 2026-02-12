# Product Implementation Plan

**Overall Progress:** `0%`

## Principles

- Build fast with a modular monolith in one TypeScript monorepo.
- Keep scale path open from day 1 with separate deployables: `api`, `worker`, `scheduler`, `web`, `admin`, `mobile`.
- Treat economy logic as financial-grade: ledger-first, idempotent, auditable, reversible.
- Keep release risk low with feature flags, canaries, SLOs, and rollback playbooks.

## Locked Decisions (From Spec Review)

- [ ] 🟥 Redemption threshold is `50,000 points = ¥500` everywhere.
- [ ] 🟥 Settlement stores `base_coin_payout`; conversion happens at claim/default time.
- [ ] 🟥 Ad-watch payouts are capped by market budget with pro-rata scaling (`market_ad_payout_factor`).
- [ ] 🟥 Points expiration uses `point_lots` + scheduled expiry jobs (not exchange-time-only logic).
- [ ] 🟥 SSE auth uses short-lived opaque session token (no JWT in URL).
- [ ] 🟥 Referral code applies only during auth register/social endpoints.

## Workstreams

- [ ] 🟥 **Step 1: Monorepo Foundation and Engineering Standards**
  - [ ] 🟥 Initialize workspace structure for `apps/*` and `packages/*`.
  - [ ] 🟥 Add shared TypeScript config, linting, formatting, testing, commit hooks.
  - [ ] 🟥 Add env templates, secrets contract, config validation.
  - [ ] 🟥 Add CI pipelines for lint/typecheck/test/build and migration checks.

- [ ] 🟥 **Step 2: Architecture Baseline (Fast + Scalable)**
  - [ ] 🟥 Create deployable services: `api`, `worker`, `scheduler`, `web`, `admin`, `mobile`.
  - [ ] 🟥 Define domain modules: auth, markets, predictions, economy, exchange, social, notifications, admin.
  - [ ] 🟥 Add event/outbox pattern for reliable async side effects.
  - [ ] 🟥 Add feature flag framework and environment-based rollout controls.

- [ ] 🟥 **Step 3: Data Model and Migration Strategy**
  - [ ] 🟥 Implement revised schema from `product-spec.md` including deferred FKs and indexes.
  - [ ] 🟥 Add `point_lots`, ad payout budget fields, inflight exchange unique constraint.
  - [ ] 🟥 Add balance projection + reconciliation jobs.
  - [ ] 🟥 Add migration safety pattern (expand/contract) and seed fixtures.

- [ ] 🟥 **Step 4: Economy Engine (Critical Path)**
  - [ ] 🟥 Implement atomic coin/point mutation primitives with idempotency keys.
  - [ ] 🟥 Implement prediction placement transaction with market/user row locks and guarded writes.
  - [ ] 🟥 Implement settlement pipeline: normal, sweep, void, correction.
  - [ ] 🟥 Implement reward claim flow (`POINTS`/`COINS`) using `base_coin_payout`.
  - [ ] 🟥 Implement points expiry (lot consumption/refund preservation/expiration job).

- [ ] 🟥 **Step 5: Auth and Identity**
  - [ ] 🟥 Email/password auth, refresh rotation, verify email, password reset.
  - [ ] 🟥 Social auth (LINE/Google/Apple abstraction), invite-code-on-register/social only.
  - [ ] 🟥 Device/session management and logout-all.
  - [ ] 🟥 Admin auth with TOTP and strict role-based access control.

- [ ] 🟥 **Step 6: User-Facing API (Phase 1 + 1b)**
  - [ ] 🟥 Markets listing/search/detail/comments/probability history.
  - [ ] 🟥 Predictions (coin entry first, then ad-watch with callback verification).
  - [ ] 🟥 Missions (daily login + make prediction + ad mission in 1b).
  - [ ] 🟥 Profile/stats/transactions/exchange APIs.
  - [ ] 🟥 Notification APIs and push token registration.

- [ ] 🟥 **Step 7: Exchange and Fulfillment Reliability**
  - [ ] 🟥 Giftee integration adapter with retry, timeout, dedup, refund safety.
  - [ ] 🟥 Enforce cooldown/monthly limits/KYC-lite threshold at >=¥2,000 month-to-date.
  - [ ] 🟥 Encrypt gift card codes with AES-256-GCM and key rotation policy.
  - [ ] 🟥 Add exchange state machine invariants and admin retry/refund controls.

- [ ] 🟥 **Step 8: Web App (Next.js) - Phase 1 UX**
  - [ ] 🟥 Build onboarding, auth, home, market detail, live, results, profile, exchange history.
  - [ ] 🟥 Implement payout estimate UI and reward choice UX with 72h timer states.
  - [ ] 🟥 Implement PWA shell, offline banner, install prompt, analytics hooks.
  - [ ] 🟥 Add optimistic updates with server reconciliation.

- [ ] 🟥 **Step 9: Admin App (Next.js, Separate Surface)**
  - [ ] 🟥 Market CRUD + resolve/void/suspend/re-resolve.
  - [ ] 🟥 User management (ban/unban/adjust balances with mandatory reason).
  - [ ] 🟥 Exchange operations and moderation queue.
  - [ ] 🟥 Audit log explorer with filters/export.

- [ ] 🟥 **Step 10: Mobile App (Expo) - Parallel Track**
  - [ ] 🟥 Scaffold Expo app with shared API client/contracts.
  - [ ] 🟥 Implement Phase 1 parity screens with mobile-native navigation.
  - [ ] 🟥 Add push notification support and deep-link handling.
  - [ ] 🟥 Add ad SDK wrappers and callback confirmation UX (Phase 1b).

- [ ] 🟥 **Step 11: Real-time, Jobs, and Schedulers**
  - [ ] 🟥 SSE session endpoint + market stream endpoint + polling fallback.
  - [ ] 🟥 Jobs: market close, daily/weekly resets (JST), auto-claim, settlement, reconciliation.
  - [ ] 🟥 Jobs: points-lot expiry, snapshot compression, notification fanout.
  - [ ] 🟥 Add dead-letter queues and replay tooling.

- [ ] 🟥 **Step 12: Security and Compliance Hardening**
  - [ ] 🟥 Rate limiting matrix, anti-abuse controls, idempotency enforcement.
  - [ ] 🟥 Security headers, CSP, CORS policies, input sanitization.
  - [ ] 🟥 Secrets management and key rotation runbook.
  - [ ] 🟥 Data retention and account deletion grace-period workflows.

- [ ] 🟥 **Step 13: Observability and SLOs**
  - [ ] 🟥 Instrument tracing/logging/metrics for API, worker, scheduler, SSE.
  - [ ] 🟥 Add product analytics events aligned to funnel and KPI targets.
  - [ ] 🟥 Define alerts: payout anomalies, exchange failure spikes, queue lag, error budgets.
  - [ ] 🟥 Build operational dashboards for economics and liability monitoring.

- [ ] 🟥 **Step 14: Testing and Quality Gates**
  - [ ] 🟥 Unit tests for payout formulas, caps, and conversion edge cases.
  - [ ] 🟥 Integration tests for atomic transactions and race conditions.
  - [ ] 🟥 End-to-end tests for core loops (predict -> resolve -> claim -> exchange).
  - [ ] 🟥 Load tests for market listing, prediction writes, SSE fanout.
  - [ ] 🟥 Chaos/failure tests for Giftee outage and worker retries.

- [ ] 🟥 **Step 15: Launch Strategy and Scale Readiness**
  - [ ] 🟥 Staged rollout: internal -> closed beta -> public.
  - [ ] 🟥 Define runbooks (incident, rollback, data correction, support escalations).
  - [ ] 🟥 Capacity plan for success scenario (10x DAU and prediction throughput).
  - [ ] 🟥 Post-launch backlog for Phase 2/3 features and WebSocket migration trigger criteria.

## Milestone Sequence

- [ ] 🟥 **M1 (Core Engine Ready):** Steps 1-4 complete.
- [ ] 🟥 **M2 (MVP Functional):** Steps 5-9 complete.
- [ ] 🟥 **M3 (Mobile + Ads + Realtime):** Steps 10-11 complete.
- [ ] 🟥 **M4 (Production Hardening):** Steps 12-15 complete.

## Risks and Mitigations

- [ ] 🟥 **Economy drift risk:** enforce ledger + reconciliation + invariant alarms.
- [ ] 🟥 **Fraud risk (ads/exchange/referrals):** layered anti-abuse + review queues.
- [ ] 🟥 **Latency risk under growth:** caching + query tuning + queue backpressure controls.
- [ ] 🟥 **Operational risk:** SLO dashboards, on-call runbooks, replayable jobs.

## Out of Scope for Initial Build

- [ ] 🟥 Real-money order-book trading.
- [ ] 🟥 Community-created markets without moderation gate.
- [ ] 🟥 Full social follow feed (kept for later phase unless needed for launch).
