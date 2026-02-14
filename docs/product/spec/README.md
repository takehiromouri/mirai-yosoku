# Phase 1 Spec Entry Point (Agents)

This folder is the **decision-complete** specification for Phase 1 implementation, intended for execution by **Claude Opus 4.6** and **Codex 5.3**.

## Precedence (source of truth order)
When documents conflict, resolve in this order:
1. `/Users/tank/Code/mirai-yosoku/docs/spec.md` (canonical Phase 1 product overview + locked decisions)
2. Files in this folder (`docs/product/spec/*`) (decision-complete implementation specs)
3. `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md` (non-functional requirements and risk mitigations)
4. `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-database-schema-and-migrations.md` (schema and migration constraints)
5. `/Users/tank/Code/mirai-yosoku/docs/architecture/ledger-and-idempotency.md` (authoritative ledger/idempotency ownership and invariants)
6. `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-env-config-contract.md` (runtime/config contract)
7. ADRs in `/Users/tank/Code/mirai-yosoku/docs/decisions` (tie-breakers where explicitly referenced)

## Legacy guardrail
- `/Users/tank/Code/mirai-yosoku/docs/spec.md` is the single authoritative root product spec for Phase 1.
- `/Users/tank/Code/mirai-yosoku/docs/plan.md` may exist as a planning artifact, but it is **not** authoritative for Phase 1 behavior.
- Agents must not “fill gaps” by copying legacy parimutuel/refund/redemption behaviors; implement only what is defined by the precedence list above.
- Current repo runtime note: primary mobile implementation lives in `/Users/tank/Code/mirai-yosoku/apps/mobile-expo`; `/mobile` remains a verification fallback harness.

## What lives here (and why)
This folder exists to prevent agents from inventing behavior in “gaps” by making key areas **explicit and testable**.

## Phase 1 spec modules
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/phase1-product.md` — phase scope, UX invariants, and “what is/isn’t true” statements.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/auth-and-admin-rbac.md` — user auth, admin auth, RBAC matrix, and audit requirements.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/phone-and-age-gates.md` — decision-complete age gate + phone verification gate.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/anti-fraud-device-identity.md` — device identity and initial grant anti-abuse rules.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/economy-and-settlement.md` — authoritative AMM pricing + economy rules (shares, buy/sell, settlement, void, correction).
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/state-machines.md` — allowed transitions for markets, trades/positions, candidates, settlement runs, and outbox events.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/api-contract.md` — REST contract expectations (schemas, idempotency, pagination, error codes).
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/probability-and-charts.md` — probability computation and chart sampling/retention rules.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/event-sourcing-pipeline.md` — ingestion → candidate queue → approval → publish (semi-automated + allowlist).
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/admin-ops-workflows.md` — operational workflows/checklists (create, publish, resolve, void, correct, adjust).
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/ux-screen-contracts-phase1.md` — normative UI/UX behavior for loading/error/empty/validation states.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md` — SLOs, metrics, alerts, and required runbooks.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/rate-limiting.md` — rate-limit matrix and enforcement rules.
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/ranking-and-stats.md` — ranking metric and timeframe boundaries (JST).

## Phase 1 technical specs (architecture)
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md` — reliability/scalability plan and critical transaction controls.
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-database-schema-and-migrations.md` — DB schema/invariants, indexes, and migration safety rules.
- `/Users/tank/Code/mirai-yosoku/docs/architecture/ledger-and-idempotency.md` — ledger source-of-truth, projections, and idempotency requirements.
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-env-config-contract.md` — environment variable contract and defaults.

## Agent execution rules (Phase 1)
- Any change to a **critical transaction** (balance mutation, settlement, correction, admin adjustment) must update both:
  - the implementation, and
  - the relevant spec module(s) + test matrix in `/Users/tank/Code/mirai-yosoku/docs/quality`.
- New endpoints must add:
  - request/response schema + error codes to `api-contract.md`, and
  - idempotency requirements if state-changing.
- If you must choose between multiple valid behaviors, record an ADR in `/Users/tank/Code/mirai-yosoku/docs/decisions` and then update the spec.
