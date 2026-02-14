# Test Matrix: Critical Transactions (T1-T7)

This matrix is mandatory for Phase 1 release readiness.

## Scope
- T1 onboarding initial grant
- T2 execute trade (buy/sell)
- T3 market close guard
- T4 resolve + settlement
- T5 void
- T6 correction/re-resolve
- T7 admin balance adjustment

## Matrix

| Tx | Scenario | Test type | Fixtures | Assertions |
|---|---|---|---|---|
| T1 | First onboarding completion grants ~500 points once | integration | user without grant, device id hash | one `onboarding_grant` ledger entry; balance increases once |
| T1 | Retry same idempotency key | integration | same request twice | second request returns same outcome; no extra ledger entry |
| T1 | Device grant ineligible path | integration | second account on device with existing grant | account created; grant denied with `INITIAL_GRANT_NOT_ELIGIBLE_DEVICE` |
| T1 | Missing device id path | integration | onboarding request without `X-Device-Id` | onboarding completes; grant denied with `INITIAL_GRANT_DEVICE_ID_REQUIRED`; no grant ledger entry |
| T2 | Valid buy trade debit | integration | open market, verified phone, sufficient points | balance debited; trade inserted; AMM state updated atomically; position updated |
| T2 | Single-sided position conflict | integration | existing position on other option | `POSITION_SIDE_CONFLICT`; no mutations |
| T2 | Insufficient points | integration | balance below quoted cost | `INSUFFICIENT_BALANCE`; no mutations |
| T2 | Sell requires shares | integration | sell without sufficient shares | `INSUFFICIENT_SHARES`; no mutations |
| T2 | Slippage exceeded | integration | quote then move price | `SLIPPAGE_EXCEEDED`; no mutations |
| T2 | At/after close guard | integration | `now >= close_at` with status still `open` | `TRADING_CLOSED`; no mutations |
| T2 | Concurrent overspend attempts | integration/concurrency | two requests racing same user balance | at most one succeeds; no negative balance |
| T2 | Concurrent trades on same market | integration/concurrency | two users trading same option concurrently | AMM `q_points` updates are consistent; no lost updates |
| T3 | Scheduler closes market | integration | open market and close job | transition `open -> betting_closed` only |
| T3 | Late trade rejected pre-close job | integration | status open, time past close | server rejection enforced by time guard |
| T4 | Settlement payout correctness | integration | market with positions at close | payout = `100 * winning_shares_at_close` per user |
| T4 | Settlement idempotent rerun | integration | same settlement job replay | no duplicate credits/debits |
| T5 | Void unresolved market | integration | open/betting_closed market with positions | void payout = `floor((shares_at_close * 100) / option_count)`; credited once; positions closed; status voided |
| T5 | Void idempotent rerun | integration | same void request repeated | no double payouts |
| T6 | Correct resolved market | integration | prior settlement run + new winner | reversal entries present; new settlement from same snapshot |
| T6 | Correction payout check | integration | corrected market | post-correction payouts match new winner; no drift |
| T6 | Correction reversal overdraft | integration | corrected market where prior winners have spent points | `points_balance` never < 0; `points_debt` created for overdraft remainder; `POST /api/trades` blocked while debt > 0 |
| T7 | Super-admin adjustment with reason | integration | super-admin session | `admin_adjustment` ledger + audit log row |
| T7 | Non-super-admin adjustment denied | integration | market_admin/support session | `UNAUTHORIZED`; no balance mutation |

## Deterministic fixture requirements
- Seed users: verified and unverified phone variants.
- Seed markets: open, betting_closed, resolved, suspended.
- Seed options: binary and multi-option.
- Seed clocks: explicit UTC timestamps for close/resolution boundaries.
- Seed admin roles: `super_admin`, `market_admin`, `support`.

## Required invariant checks in test assertions
- No negative user balances.
- Single-sided position per user per market.
- `close_at < resolution_date` always true for created/edited markets.
- Settlement is deterministic and idempotent for normal and corrected runs.

## Exit criteria
- All matrix scenarios pass in CI.
- Any skipped scenario must include a tracked follow-up issue with owner and due date before release.
