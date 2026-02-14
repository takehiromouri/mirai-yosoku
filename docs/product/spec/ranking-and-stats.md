# Ranking and Stats (Phase 1)

Phase 1 shows a rank summary card in My Page. This document makes the ranking metric decision-complete under AMM trading.

## 1) Timeframes
Timeframes use **JST** boundaries:
- daily: 00:00–23:59 JST
- weekly: Monday 00:00 JST – Sunday 23:59 JST
- monthly: calendar month in JST

## 2) Market-level net result
For a given market, define a user’s net points result as:

```
market_net_points =
  (sum(sell_proceeds_points) + settlement_payout_points + void_payout_points)
  - sum(buy_cost_points)
```

Where:
- `sell_proceeds_points` and `buy_cost_points` come from trade ledger entries
- `settlement_payout_points` is `shares_at_close_on_winner * 100`
- `void_payout_points` is the neutral cancel payout for voided markets

## 3) Ranking metric (decision)
Ranking is based on **total points earned** in a timeframe, defined as:

```
points_earned = sum_over_markets( max(market_net_points, 0) )
```

This keeps the Phase 1 ranking semantics aligned with the earlier “only count wins” posture.

## 4) Exclusions
These are excluded from `points_earned`:
- onboarding initial grant (~500 points)
- admin adjustments
- corrections (re-resolve) reversal entries (they may change `market_net_points` but are not separately counted)

## 5) Data source of truth
- `points_earned` is computed from ledger/trade records, not from client-side cached values.
- Recomputations are deterministic and idempotent.
