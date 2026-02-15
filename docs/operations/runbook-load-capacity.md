# Runbook: Runtime Load and Capacity Validation

## Purpose
Provide a reproducible load test harness for Phase 1 hot paths (trade execution + outbox fanout) and a standard way to evaluate readiness against 1M-DAU assumptions.

## Scope
- In scope:
  - concurrent `POST /api/trades` load against one hot market
  - outbox fanout drain check via market void
  - latency/error/throughput artifacts under `artifacts/load/<run-id>/`
- Out of scope:
  - cross-region network latency
  - production Postgres planner/IO behavior when run only on local SQLite
  - mobile client rendering performance

## Preconditions
- Repository root: `/Users/tank/Code/mirai-yosoku`
- Dependencies installed (`pnpm install`)
- No long-running API/worker process using the same `DATABASE_URL`

## Commands
- Standard run:
  - `pnpm load:runtime`
- Fast smoke run:
  - `pnpm load:runtime:quick`

## Key env knobs
- `LOAD_USERS` (default `200`)
- `LOAD_WORKER_STAGES` (default `5,8,12,16,20`; trade load concurrency stages to probe)
- `LOAD_DURATION_SECONDS` (default `20`; measured duration per stage)
- `LOAD_TRADE_RATE_LIMIT_PER_USER_PER_MINUTE` (default `20`; aligns harness traffic with API limiter budget)
- `LOAD_INITIAL_GRANT_POINTS` (default `5000`; gives synthetic users enough balance for sustained churn tests)
- `LOAD_OUTBOX_PRIME_USERS` (default `200`)
- `LOAD_TARGET_DAU` (default `1000000`)
- `LOAD_ASSUMED_TRADES_PER_DAU_PER_DAY` (default `6`)
- `LOAD_ASSUMED_PEAK_FACTOR` (default `8`)
- `LOAD_API_INSTANCES` (default `12`; planned production API instance count)
- `LOAD_REQUIRED_CAPACITY_FACTOR` (default `1.15`; required peak buffer multiplier)

## Artifacts
Each run writes:
- `artifacts/load/<run-id>/summary.json`
- `artifacts/load/<run-id>/api.log`
- `artifacts/load/<run-id>/worker.log`
- `artifacts/load/<run-id>/failed-requests.json`

## Gate interpretation
`summary.json` includes boolean gates:
- `trade_latency_safe_stage_found`
- `trade_server_error_rate_under_0_1_percent`
- `trade_network_error_rate_under_0_1_percent`
- `outbox_drain_completed`
- `cluster_peak_headroom_at_or_above_1x`

A run is considered passing only if all gates are true.

## 1M-DAU interpretation notes
- The harness computes required throughput using:
  - `required_average_rps = target_dau * trades_per_dau_per_day / 86400`
  - `required_peak_rps = required_average_rps * peak_factor`
- The harness computes `sustainable_rps_per_instance` from the fastest stage that still satisfies latency and error SLOs.
- Cluster capacity gate uses:
  - `required_peak_rps_with_buffer = required_peak_rps * required_capacity_factor`
  - `estimated_cluster_peak_rps = sustainable_rps_per_instance * api_instances`
- This is an assumption-based estimate, not proof of production readiness.
- Final sign-off for 1M DAU requires production-like Postgres and infra-level load/soak evidence.

## Escalation triggers
Escalate to platform lead if any of:
- `overall_pass` is false
- `trade_server_error_rate_under_0_1_percent` is false
- `trade_network_error_rate_under_0_1_percent` is false
- `outbox_drain_completed` is false
- `cluster_peak_headroom_at_or_above_1x` is false
- p95 latency regresses by >20% compared with last approved baseline

## Follow-up actions when failing
1. Inspect `failed-requests.json` for dominant `error.code`.
2. Inspect API/worker logs for lock contention, queue backlog, or repeated retries.
3. Apply scoped fixes, rerun harness with same parameters, and compare summaries.
4. Record result and remaining risk in `/Users/tank/Code/mirai-yosoku/docs/quality/risk-register.md`.
