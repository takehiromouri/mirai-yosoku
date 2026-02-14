# Probability/Price Display and History Charts (Phase 1, AMM)

This document defines how the user-visible percentage/price is computed for AMM-priced markets and how history charts are sampled, to avoid inconsistent UI and unbounded storage growth.

## 1) Probability and price computation (decision)

### 1.1 Inputs
- AMM state uses LMSR with:
  - `q_points[i]` per option (outstanding in payout-points units)
  - `b_points` liquidity parameter
- Payout per share is fixed:
  - `PAYOUT_POINTS_PER_SHARE = 100`

### 1.2 Probability
For each option:
```
p_i = exp(q_points[i] / b_points) / sum_j exp(q_points[j] / b_points)
```

### 1.3 Price per share (points)
```
price_points_per_share_i = PAYOUT_POINTS_PER_SHARE * p_i
```

### 1.4 UI display rules
- The user-facing display is the integer **price in points per share** (0–100), shown as a percent.
- Server computes an integer `price_points_per_share` per option by:
  1) computing raw `price_points_per_share_raw_i = PAYOUT_POINTS_PER_SHARE * p_i` as a Decimal,
  2) rounding each option to nearest integer (half-up),
  3) if the rounded integers do not sum to `100`, adjusting the **highest-raw-probability** option by the delta so the integers sum to `100`.
     - tie-break: lowest `display_order`, then lowest `option_id`.
- Clients must **not** re-normalize; they render the server-provided integers.

### 1.5 API representation (decision)
- API returns:
  - `price_points_per_share` as integer points (0–100), normalized to sum to 100 across options,
  - `probability` as `price_points_per_share / 100` (so displayed prices and probabilities are consistent and sum to 1).

## 2) Probability history chart

### 2.1 Snapshot strategy (decision)
Do not write a snapshot on every prediction.

Phase 1 uses:
- periodic snapshots every **5 minutes** for markets in `open` state
- a snapshot at:
  - `betting_closed` transition
  - `resolved` transition
  - `voided` transition

### 2.2 Storage model (decision)
Store one row per snapshot with per-option probabilities/prices and AMM state in JSON:
- table: `market_probability_snapshots_v2`
- fields:
  - `market_id`
  - `snapshot_at`
  - `b_points`
  - `options` JSON array: `{ option_id, q_points, probability, price_points_per_share }`

Rationale: avoids a row explosion for multi-option markets while keeping API reads straightforward.

### 2.3 Retention and downsampling
- Retain raw snapshots for 90 days.
- `GET /api/markets/:id/history` must downsample server-side by range:
  - `1D`: return every snapshot (5 min)
  - `1W`: return at most 336 points (~30 min step)
  - `1M`: return at most 360 points (~2h step)
  - `ALL`: return at most 500 points (adaptive step)

### 2.4 Consistency requirements
- The chart must be derived from snapshot rows only.
- The current probability list on market detail should be derived from current AMM state (not necessarily latest snapshot).
