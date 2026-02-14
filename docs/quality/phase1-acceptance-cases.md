# Phase 1 Acceptance Cases

This document defines release-blocking behavior checks for agent-built implementation.

## AC-01 Onboarding and social sign-in
- Given a new user signs in with Google or Apple
- When onboarding profile is completed with valid data
- Then account is activated, age gate passes, and user reaches Home
- And onboarding completion is handled by `POST /api/onboarding/complete`
- And initial grant logic runs exactly once per user and device rules

## AC-02 Age gate failure
- Given a user enters a birth date that makes age < 18 in JST
- When onboarding completion is submitted
- Then API returns `AGE_GATE_FAILED`
- And onboarding remains incomplete
- And no initial grant is applied

## AC-03 Phone gate on predictions
- Given an authenticated user with `phone_verified=false`
- When they submit `POST /api/trades`
- Then API returns `PHONE_NOT_VERIFIED`
- And no points are debited

## AC-04 Trade (buy) happy path
- Given an open market and verified user with sufficient points
- When they buy a valid number of shares on an option
- Then points are debited immediately
- And exactly one trade row is created
- And AMM option state is updated atomically
- And user position shares are updated atomically

## AC-05 Single-sided position guard
- Given a user has non-zero shares in option A for a market
- When they attempt to buy shares in option B for the same market
- Then API returns `POSITION_SIDE_CONFLICT`
- And no mutations are applied

## AC-06 Late trade guard
- Given market status remains `open` but current time is >= `close_at`
- When a user executes a trade
- Then API rejects trade execution as trading closed
- And no mutations are applied

## AC-07 Settlement normal path
- Given a resolved market with a winning option
- When settlement job runs
- Then winner payouts equal `100 points per share` held at close
- And settlement uses the same close snapshot deterministically
- And results appear in history results view

## AC-08 Event candidate review and conversion
- Given ingestion creates candidates in `new` status
- When admin approves and converts a candidate
- Then candidate state transitions follow `new|reviewing -> approved -> converted`
- And conversion creates a linked market draft
- And all actions are audit logged with actor and reason where required

## AC-09 Void path
- Given a market in `open`, `betting_closed`, or `suspended`
- When admin voids with reason
- Then positions are closed and void payouts are credited once using `floor((shares_at_close * 100) / option_count)`
- And market state is `voided`

## AC-10 Correction path
- Given a previously resolved market
- When admin submits correction with required evidence
- Then prior settlement outputs are reversed
- And re-settlement uses the same close snapshot
- And updated outcomes are visible in history
- And if any reversal would overdraw a user, their `points_balance` clamps to `0` and `points_debt` is recorded (and the user cannot trade until debt is repaid)

## AC-11 Home zero-point state
- Given user point balance is 0
- When Home renders
- Then zero-point explanatory state is shown
- And trade submission controls are blocked

## AC-12 History segmentation
- Given user has open and resolved positions
- When switching history segments
- Then participating and results lists load independently
- And ordering is stable by contract

## AC-13 My Page core surfaces
- Given authenticated user
- When My Page loads
- Then rank summary card, point balance, referral surface, and settings list render
- And unsupported Phase 1 actions (exchange) remain unavailable

## AC-14 Admin RBAC
- Given admin roles `super_admin`, `market_admin`, `support`
- When each role attempts privileged actions
- Then permissions match the RBAC matrix
- And only `super_admin` can adjust balances

## AC-15 Observability and runbook readiness
- Given synthetic failures in settlement, drift, and ingestion
- When alerts trigger
- Then required metrics and alert conditions are produced
- And corresponding runbooks are actionable without tribal knowledge
