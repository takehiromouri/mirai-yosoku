# Phase 1 Implementation Plan (from `docs/spec.md`)

**Overall Progress:** `100%`

## Dependency-ordered backlog (risk-first)

1. Critical transactions and invariants (`T1`-`T7`) first.
2. Auth/RBAC/idempotency/rate-limits second.
3. Market lifecycle + settlement/void/correction third.
4. Mobile tab contracts + analytics + admin minimum fourth.
5. Release command gates, migration checks, and runbook readiness last.

## Tasks

- [x] 🟩 **Step 1: Lock Phase 1 boundaries and contracts**
  - [x] 🟩 Lock Phase 1 delivery targets to `mobile` user app + `admin` surface.
  - [x] 🟩 Lock mobile framework to `Expo React Native` for Phase 1.
  - [x] 🟩 Lock mobile client architecture: Expo managed workflow, Expo Router, secure token storage, polling state sync, EAS env channels.
  - [x] 🟩 Keep `web` user app scope as a secondary post-Phase-1 delivery track.
  - [x] 🟩 Enforce canonical IA (`Home / History / My Page`) and Phase 1 guardrails server-side.
  - [x] 🟩 Keep UTC storage + JST display/reset behavior consistent across APIs and UI.
  - [x] 🟩 Mark all Section 15.2 items as explicitly deferred (`NOT_IN_PHASE_1` / feature-flagged).

- [x] 🟩 **Step 2: Build auth and onboarding gates**
  - [x] 🟩 Implement Google/Apple social auth flows and session lifecycle.
  - [x] 🟩 Implement onboarding profile capture and age gate (`>= 18`).
  - [x] 🟩 Implement one-time initial grant (~`500` points) with device/account anti-abuse checks.
  - [x] 🟩 Implement phone verification flow and gate trade execution on `phone_verified=true`.

- [x] 🟩 **Step 3: Build markets and AMM trading core**
  - [x] 🟩 Implement markets/options APIs for binary + multi-option markets and detail/history views.
  - [x] 🟩 Implement quote-first LMSR trading (`POST /api/trades/quote` -> `POST /api/trades`) with slippage guard.
  - [x] 🟩 Enforce trade constraints: close-time rejection, single-sided positions, min/max shares, non-negative balance.

- [x] 🟩 **Step 4: Build lifecycle, settlement, and admin minimum**
  - [x] 🟩 Implement market lifecycle transitions (`draft/open/betting_closed/resolved/voided/suspended`) with `close_at < resolution_date`.
  - [x] 🟩 Implement deterministic close snapshot + settlement + void payout rules.
  - [x] 🟩 Implement minimum admin actions: create/edit markets, resolve/void/suspend/correct, basic user lookup/balance adjustment.

- [x] 🟩 **Step 5: Deliver Phase 1 mobile app surfaces**
  - [x] 🟩 Implement Home feed, Market Detail, and Predict bottom sheet with quote-driven estimated cost.
  - [x] 🟩 Implement History segmented states (`Participating` / `Results`) with empty/loading/error states.
  - [x] 🟩 Implement My Page essentials (point balance, rank summary card, settings, invite/coupon entries).
  - [x] 🟩 Implement zero-point and insufficient-point UX copy/behavior (trade blocked).

- [x] 🟩 **Step 6: Add Phase 1 supporting features**
  - [x] 🟩 Implement referral basics (`code generate/apply`) and onboarding/settings integration.
  - [x] 🟩 Implement Expo push token registration and basic push delivery for core events (resolved/security).
  - [x] 🟩 Implement analytics instrumentation for all mobile screen views and user actions with required event schema.
  - [x] 🟩 Implement ranking metric for My Page (`points_earned` timeframe logic).

- [x] 🟩 **Step 7: Verify release readiness**
  - [x] 🟩 Enforce atomic/idempotent state-changing APIs with auth + rate limits + admin audit trail.
  - [x] 🟩 Validate analytics coverage and data quality thresholds for all Phase 1 mobile flows.
  - [x] 🟩 Validate Phase 1 acceptance criteria in Section 17 end-to-end.
  - [x] 🟩 Confirm out-of-scope exclusions from Section 15.2 are not required for launch.
