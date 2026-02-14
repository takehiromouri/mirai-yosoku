# Economy, Pricing, and Settlement (Phase 1, AMM Market Price)

Phase 1 uses **market price** (Kalshi-style concept) rather than parimutuel pool-share.
Pricing is provided by an **AMM** using the **LMSR (Logarithmic Market Scoring Rule)** algorithm.

This document is the authoritative Phase 1 spec for:
- share definition and pricing
- trades (buy/sell) and rounding
- settlement, correction, and void behavior
- invariants required for high reliability

## 0) Definitions
- **Points**: the only user-facing currency in Phase 1. Non-redeemable in Phase 1.
- **Share (contract)**: an integer unit a user can hold for an option.
- **Payout per share**: `PAYOUT_POINTS_PER_SHARE = 100` points if the option wins, else `0`.
- **Outstanding quantity (`q`)**: AMM state tracked per option in **payout-points units**:
  - `q_points = shares_outstanding * PAYOUT_POINTS_PER_SHARE`
- **Liquidity parameter (`b_points`)**: AMM liquidity in payout-points units.

## Phase 1 global parameters (decision)
- `PAYOUT_POINTS_PER_SHARE = 100`
- Options per market: `2`–`10`
- `b_points` bounds: min `200`, max `2000`
- Default `b_points`: `500`
- Share limits:
  - min shares per trade: `1`
  - max shares per trade: `20`
- max shares per user per market: `50`

## Phase 1 market initialization (decision)
- On publish (`status=open`), initialize every option’s `q_points = 0`.
- Therefore, before any trades, initial price is equal across options (e.g., binary starts at 50/50).
- Phase 1 does **not** support editorial “starting odds” / priors; the price moves only via user trades.
- `q_points` must always be:
  - non-negative, and
  - a multiple of `PAYOUT_POINTS_PER_SHARE` (since all trades move in whole shares).
- Invariant: for each option, `q_points == (sum of all user shares held for that option) * PAYOUT_POINTS_PER_SHARE` (reconcilable integrity check).

## 1.6 Price vs. cost (critical AMM pitfall)
The displayed per-share “price” is **not** the same as the total cost for buying `shares` shares. LMSR is non-linear; buying moves the price.

**Rule:** UI and server-side validation must use `POST /api/trades/quote` for the chosen `shares`. Do not estimate cost as `shares * price_points_per_share`.

Example (binary, `b_points=500`, starting `q_points=(0,0)`):
- Initial displayed price: 50 points/share (50%).
- Buy 5 shares (adds `500 q_points`):
  - `raw_cost ≈ 310.057...`, so `cost_points = ceil(raw_cost) = 311`.
  - New displayed price is ~73 points/share (73%).
  - Average paid was ~62.2 points/share, not 50 or 73.
- Selling those 5 shares back yields `proceeds_points = floor(raw_proceeds) = 310` (rounding spread).

## 1) Market pricing model (LMSR)

### 1.0 Numerical determinism requirements (critical)
- Do not use floating point `Math.exp`/`Math.log` for pricing or cost calculations.
- Use a deterministic arbitrary-precision decimal library:
  - **Decision:** `decimal.js` with explicit configuration (precision and rounding).
- Configure:
  - `precision = 40`
  - `rounding = ROUND_HALF_UP` for intermediate decimal operations
- Persist only integer results (points, shares, `q_points`); derived decimal values are computed on demand.
- Use a numerically stable log-sum-exp approach for `ln(sum(exp(...)))` to avoid overflow, even with small Phase 1 limits.

### 1.1 Price / implied probability
For a market with options `i = 1..N` and AMM state `q_points[i]`, the implied probability is:

```
p_i = exp(q_points[i] / b_points) / sum_j exp(q_points[j] / b_points)
```

Displayed price per share in points is:
```
price_points_per_share_i = PAYOUT_POINTS_PER_SHARE * p_i
```

UI displays this as a percentage:
```
percent_i = round(price_points_per_share_i)%
```

Source of truth for chart sampling and probability display rules:
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/probability-and-charts.md`

### 1.2 Cost function (currency charged in points)
The LMSR cost function (in points) is:

```
C(q) = b_points * ln( sum_i exp(q_points[i] / b_points) )
```

### 1.3 Buying shares (exact shares in, points out)
When buying `shares` on option `k`:
- `delta_q_points = shares * PAYOUT_POINTS_PER_SHARE`
- new state: `q'_k = q_k + delta_q_points`

Raw cost:
```
raw_cost = C(q') - C(q)
```

Rounding rule (decision):
- `cost_points = ceil(raw_cost)`

Buy must be rejected if user does not have sufficient points for `cost_points`.

### 1.4 Selling shares (exact shares in, points out)
When selling `shares` on option `k`:
- `delta_q_points = shares * PAYOUT_POINTS_PER_SHARE`
- new state: `q'_k = q_k - delta_q_points`

Raw proceeds:
```
raw_proceeds = C(q) - C(q')
```

Rounding rule (decision):
- `proceeds_points = floor(raw_proceeds)`

Sell must be rejected if the user does not have sufficient shares.

### 1.5 Fees (Phase 1 decision)
- `amm_fee_bps = 0` in Phase 1 (no fees), to keep UX simple.
- Fee support is reserved for later phases (feature-flagged).

## 2) Phase 1 trading rules (to keep UX simple)

### 2.1 Single-sided position per market (decision)
To preserve a “simple prediction UX”:
- A user may hold shares in **at most one option** per market at a time.
- If user holds shares in option A, they must sell down to 0 before buying option B.

### 2.2 Trade limits (risk control)
Defaults (Phase 1):
- max shares per trade: `20`
- max shares per user per market: `50`

These limits exist to bound abuse and reduce incident blast radius.

### 2.3 Close-at guard (critical)
- `POST /api/trades` must reject if `now >= close_at` regardless of stored market status.

### 2.4 Slippage guard defaults (decision)
To keep UX simple, trades are “market orders” against the AMM with explicit slippage bounds.

Client default behavior:
- The client must call `POST /api/trades/quote` immediately before submitting `POST /api/trades`.
- For **buy**:
  - `max_cost_points = quote.cost_points + max(5, ceil(quote.cost_points * 0.02))`
- For **sell**:
  - `min_proceeds_points = quote.proceeds_points - max(5, ceil(quote.proceeds_points * 0.02))`

Rationale: prevents “tap buy → fail” UX under small price moves, while still bounding worst-case cost.

### 2.5 Concurrency and locking (decision)
Trade execution must be serialized per market to keep AMM math deterministic under concurrency.

In `POST /api/trades`, the DB transaction must lock rows in a consistent order:
1. Lock the `markets` row `FOR UPDATE`.
2. Lock **all** `market_options` rows for the market `FOR UPDATE`, ordered by `display_order` (or `id`) to prevent deadlocks.
3. Lock the user’s `balance_projections` row `FOR UPDATE`.
4. Lock the user’s `positions` row for this market `FOR UPDATE` (or lock via `SELECT ... FOR UPDATE` on the unique key).

Then:
- compute quote/cost using the locked AMM state (`q_points` vector),
- apply debits/credits and state updates,
- commit.

Rationale: avoids “two trades read same q, both apply” errors and ensures quotes are reproducible in tests.

## 3) Market maker subsidy (bounded liability)

Unlike parimutuel pools, LMSR can incur bounded loss. Phase 1 funds each market with a deterministic subsidy:

```
max_loss_points = ceil(b_points * ln(N))
```

Market creation must:
- set `b_points` (default: `500`; configurable per market within bounds),
- compute and record `max_loss_points`,
- transfer `max_loss_points` from platform reserve into the market maker reserve account.

Observability must track subsidy spend per day to avoid unbounded platform point issuance.

### 3.1 Market maker reserve accounting (decision-complete)
Represent the market maker reserve as an internal ledger account per market (e.g., `market_reserve:{market_id}`).

Cashflow rules:
- On **buy**:
  - user pays `cost_points`
  - market reserve receives `cost_points`
- On **sell**:
  - market reserve pays `proceeds_points`
  - user receives `proceeds_points`
- On **resolve settlement**:
  - market reserve pays `shares_winner_at_close * PAYOUT_POINTS_PER_SHARE`
  - winners receive the payout
- On **void**:
  - market reserve pays the neutral void payout described in Section 5

Invariant:
- market reserve points balance must never go below `0`.
- If an operation would make it negative, it must fail and page/alert (this should be impossible if implemented correctly).

## 4) Settlement

### 4.1 Settlement input snapshot
At `betting_closed` (or immediately before settlement), capture:
- `q_points` per option
- per-user position shares per option

Settlement must use the snapshot so it is deterministic and safe under retries/corrections.

### 4.2 Resolve payout
When a market resolves with winning option `w`:
- For each user with `shares_w > 0` at close:
  - credit `shares_w * PAYOUT_POINTS_PER_SHARE` points.
- Users with other options receive 0.

### 4.3 Conservation/invariants
Settlement must enforce:
- no user balance negative
- market maker reserve account balance never negative
- total payouts are exactly `PAYOUT_POINTS_PER_SHARE * total_winning_shares_at_close`

## 5) Void behavior (cancel market)
Void is a neutral “cancel” settlement that avoids clawbacks while keeping the market maker reserve safe.

Void payout (decision):
- Let `N = number_of_options`.
- For each user with a position at close:
  - `user_void_payout_points = floor(user_q_points_total / N)`
  - where `user_q_points_total = shares_at_close * PAYOUT_POINTS_PER_SHARE`
- Close the user’s position to 0.
- Any remainder points from integer division stay in the market maker reserve and are returned to platform reserve when the market is finalized.

Properties:
- Total void payout is `<= max(q_points[i])`, so it is always payable whenever normal settlement is payable.
- No user debits are required on void (no negative-balance risk).

Void must be idempotent (no double payouts).

## 6) Correction (re-resolve) behavior
Correction changes only the winning option:
- Trades are **not** unwound.

### 6.1 Deterministic inputs
Correction must use the same frozen close snapshot as the original settlement:
- per-user `shares_at_close` by option
- per-option `q_points_at_close`
- `b_points`

### 6.2 Reversal + re-apply (no negative balances)
Phase 1 guarantees **user-visible** `points_balance >= 0` at all times, even during correction.

Correction is implemented as:
1) **Reverse** prior settlement payout effects (ledgered), then
2) **Apply** the new settlement payout effects (ledgered),
using the same close snapshot.

However, if reversing a prior payout would cause a user’s `points_balance` to go below 0, the system must:
- clamp `points_balance` to `0`, and
- record the remainder as `points_debt` (a separate non-negative counter).

### 6.3 Debt semantics (Phase 1 decision)
- Users with `points_debt > 0`:
  - cannot execute `POST /api/trades` (reject with `POINTS_DEBT_PRESENT`), and
  - see wallet as `0` points with an explanatory message (copy key owned by UX contract).
- Any future credits (sell proceeds, settlement payouts, void payouts, admin adjustments) must:
  1) pay down `points_debt` first, then
  2) increase `points_balance`.

Rationale: enables correction anytime without negative balances or clawbacks that break invariants.

Implementation note (deterministic + audit-friendly):
- Ledger entries remain normal signed debits/credits.
- `points_balance` / `points_debt` are **projections** computed from the signed ledger sum:
  - `points_balance = max(ledger_sum_points, 0)`
  - `points_debt = max(-ledger_sum_points, 0)`
- Trades must be blocked when `points_debt > 0`.

## 7) Ledger requirements (Phase 1)
All point movements must create immutable ledger entries with:
- `type` (enum)
- `reference_type` and `reference_id`
- `idempotency_key` for retry safety
- `reason` for admin actions

### Ledger entry types (minimum set)
- `onboarding_grant`
- `amm_market_subsidy_fund` (platform -> market reserve)
- `amm_trade_buy_debit`
- `amm_trade_sell_credit`
- `amm_settlement_payout_credit`
- `amm_void_payout_credit`
- `settlement_reversal` (for correction flow)
- `admin_adjustment` (must require reason)

## 8) Caps (Phase 1)
Phase 1 does **not** enforce point mint caps on AMM payouts (to preserve contract integrity).
Risk controls are applied via:
- market subsidy bounds (`max_loss_points`)
- trade/position limits
- rate limiting (see `rate-limiting.md`)
