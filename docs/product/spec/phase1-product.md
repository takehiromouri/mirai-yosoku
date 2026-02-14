# Phase 1 Product Spec (Decision-Complete Addendum)

This document clarifies Phase 1 behaviors that are easy to accidentally “fill in” incorrectly when implementing from UI screenshots alone.

## Canonical UX reference
The UI/flow details are defined in `/Users/tank/Code/mirai-yosoku/docs/spec.md`. This document only adds **hard rules** needed for correctness and reliability.

## Phase 1 scope invariants
- **No real money:** no deposits, no cash-out, no user-visible JPY equivalence.
- **Points-only trading (Phase 1):** users buy/sell shares using points; points are deducted immediately on buy.
- **Points are not redeemable in Phase 1:** no gift cards, no physical goods, no exchange UI.
- **Polling is acceptable:** realtime SSE/WebSocket is deferred; UI may poll for market aggregates and status updates.
- **Market types:** binary and multi-option markets are supported.
- **Local RC verification surfaces:** primary mobile runtime is the Expo app at `/Users/tank/Code/mirai-yosoku/apps/mobile-expo`; `/mobile` and `/admin` web surfaces remain verification fallback harnesses for clean-checkout runtime validation.

## Account initialization
- On first successful onboarding completion, user receives an initial grant of **~500 points**.
- Initial grant must be:
  - atomic and idempotent (no double grants on retries),
  - auditable (ledger entry with reference to onboarding),
  - applied exactly once per user.
- Phase 1 does not use a separate "claim bonus" endpoint.
- `POST /api/onboarding/complete` is the canonical write path:
  - onboarding profile completion and grant attempt happen in one transaction,
  - onboarding can succeed even when grant is denied by device eligibility/missing device id,
  - grant outcome is returned in `initial_grant.reason_code`.

## Prediction placement (Phase 1)
Phase 1 uses a simple “predict” UX backed by AMM trades:
- Users buy/sell **shares** on an option at a market price (AMM).
- A user may hold shares in **at most one option per market** at a time (single-sided position).
- Trades are immutable events; the user’s position is the aggregate result.
- Default trade UI should be “number of shares” with a points cost estimate.
- If a user has insufficient points to buy, the API must reject with a stable error code (see `api-contract.md`).

## Market lifecycle and resolution
- `close_at < resolution_date` must be enforced (validation + DB constraint).
- Trades must be rejected when `now >= close_at`, even if market status has not yet flipped (scheduler lag defense).
- Outcome resolution is **manual admin action** with required evidence (Phase 1).
- Phase 1 must support:
  - resolve (select winning option)
  - void (neutral cancel payout and close positions)
  - correct/re-resolve (reverse prior settlement effects then re-settle deterministically)

### Correction window (Phase 1 decision)
- Corrections are allowed **at any time** in Phase 1 (no 24h finality rule), but must be:
  - fully audited,
  - evidence-backed, and
  - alerting-visible (correction rate spikes should page/notify ops).

## Safety constraints
- User points balance must never go below **0**.
- Correction may create `points_debt` (owed points) when reversing prior payouts; users with debt cannot trade until repaid.
- All point changes must be ledgered and reversible.
- Settlement must be deterministic and reproducible from stored inputs.
