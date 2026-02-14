# ADR: Market Pricing via AMM (LMSR) Instead of Parimutuel Pool Share

## Context
The initial Phase 1 spec used a parimutuel pool-share model where the displayed “probability” was the share of stake on an option and settlement distributed the pool (minus a cut).

We want to plan for “top US player” semantics (Kalshi-style) where:
- the displayed number behaves like a **market price**,
- users buy/sell **shares** that pay out a fixed amount if correct.

We also want to keep UX simple, so we avoid a full order book in Phase 1.

## Options considered
1. Parimutuel pool-share (simple, but % is not a tradable price).
2. Full order book (Kalshi-like, but complex; still needs a market maker early).
3. AMM market price (guaranteed liquidity; simpler than order book).

## Decision
Use an **AMM with LMSR** for Phase 1 market pricing:
- Users trade integer **shares** on an option.
- Each share pays `100` points if the option wins, else `0`.
- Price/probability is derived from LMSR state:
  - `p_i = exp(q_i / b) / sum exp(q / b)`
  - price per share is `100 * p_i` points.

## Consequences
- We must implement:
  - trade endpoint(s), positions, and settlement from position snapshots,
  - bounded market-maker subsidy per market (`max_loss = b * ln(N)`).
- We remove parimutuel “house cut” and pool settlement logic from Phase 1.
- We can keep the UI simple by:
  - using market-order-style buy/sell against the AMM,
  - enforcing a single-sided position per market in Phase 1.

## Spec references
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/economy-and-settlement.md`
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/probability-and-charts.md`
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/api-contract.md`

