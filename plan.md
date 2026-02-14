# Phase 1 Implementation Plan (from `product-spec-v2.md`)

**Overall Progress:** `0%`

## Tasks

- [ ] 🟥 **Step 1: Lock Phase 1 boundaries and contracts**
  - [ ] 🟥 Lock Phase 1 delivery targets to `mobile` user app + `admin` surface.
  - [ ] 🟥 Lock mobile framework to `Expo React Native` for Phase 1.
  - [ ] 🟥 Lock mobile client architecture: Expo managed workflow, Expo Router, secure token storage, polling state sync, EAS env channels.
  - [ ] 🟥 Keep `web` user app scope as a secondary post-Phase-1 delivery track.
  - [ ] 🟥 Enforce canonical IA (`Home / History / My Page`) and Phase 1 guardrails server-side.
  - [ ] 🟥 Keep UTC storage + JST display/reset behavior consistent across APIs and UI.
  - [ ] 🟥 Mark all Section 15.2 items as explicitly deferred (`NOT_IN_PHASE_1` / feature-flagged).

- [ ] 🟥 **Step 2: Build auth and onboarding gates**
  - [ ] 🟥 Implement Google/Apple social auth flows and session lifecycle.
  - [ ] 🟥 Implement onboarding profile capture and age gate (`>= 18`).
  - [ ] 🟥 Implement one-time initial grant (~`500` points) with device/account anti-abuse checks.
  - [ ] 🟥 Implement phone verification flow and gate trade execution on `phone_verified=true`.

- [ ] 🟥 **Step 3: Build markets and AMM trading core**
  - [ ] 🟥 Implement markets/options APIs for binary + multi-option markets and detail/history views.
  - [ ] 🟥 Implement quote-first LMSR trading (`POST /api/trades/quote` -> `POST /api/trades`) with slippage guard.
  - [ ] 🟥 Enforce trade constraints: close-time rejection, single-sided positions, min/max shares, non-negative balance.

- [ ] 🟥 **Step 4: Build lifecycle, settlement, and admin minimum**
  - [ ] 🟥 Implement market lifecycle transitions (`draft/open/betting_closed/resolved/voided/suspended`) with `close_at < resolution_date`.
  - [ ] 🟥 Implement deterministic close snapshot + settlement + void payout rules.
  - [ ] 🟥 Implement minimum admin actions: create/edit markets, resolve/void/suspend/correct, basic user lookup/balance adjustment.

- [ ] 🟥 **Step 5: Deliver Phase 1 mobile app surfaces**
  - [ ] 🟥 Implement Home feed, Market Detail, and Predict bottom sheet with quote-driven estimated cost.
  - [ ] 🟥 Implement History segmented states (`Participating` / `Results`) with empty/loading/error states.
  - [ ] 🟥 Implement My Page essentials (point balance, rank summary card, settings, invite/coupon entries).
  - [ ] 🟥 Implement zero-point and insufficient-point UX copy/behavior (trade blocked).

- [ ] 🟥 **Step 6: Add Phase 1 supporting features**
  - [ ] 🟥 Implement referral basics (`code generate/apply`) and onboarding/settings integration.
  - [ ] 🟥 Implement Expo push token registration and basic push delivery for core events (resolved/security).
  - [ ] 🟥 Implement analytics instrumentation for all mobile screen views and user actions with required event schema.
  - [ ] 🟥 Implement ranking metric for My Page (`points_earned` timeframe logic).

- [ ] 🟥 **Step 7: Verify release readiness**
  - [ ] 🟥 Enforce atomic/idempotent state-changing APIs with auth + rate limits + admin audit trail.
  - [ ] 🟥 Validate analytics coverage and data quality thresholds for all Phase 1 mobile flows.
  - [ ] 🟥 Validate Phase 1 acceptance criteria in Section 17 end-to-end.
  - [ ] 🟥 Confirm out-of-scope exclusions from Section 15.2 are not required for launch.
