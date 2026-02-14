# AGENTS.md

## Purpose
This repository uses an agent-first workflow:
- Humans define intent, constraints, and acceptance criteria.
- Agents execute implementation, validation, and documentation updates.

Keep this file short. Treat it as a map to source-of-truth documents.

## Source of Truth (Read in order)
1. `/Users/tank/Code/mirai-yosoku/docs/spec.md` (current product spec)
2. `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md` (Phase 1 decision-complete spec entrypoint)
3. `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md` (reliability + scalability plan)
4. `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-database-schema-and-migrations.md` (schema + migration source of truth)
5. `/Users/tank/Code/mirai-yosoku/docs/architecture/ledger-and-idempotency.md` (ledger source-of-truth + idempotency rules)
6. `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-env-config-contract.md` (env/config contract)
7. `/Users/tank/Code/mirai-yosoku/docs/quality/phase1-acceptance-cases.md` (feature acceptance criteria)
8. `/Users/tank/Code/mirai-yosoku/docs/quality/test-matrix-critical-transactions.md` (critical transaction verification matrix)
9. `/Users/tank/Code/mirai-yosoku/docs/quality/risk-register.md` (active release risks and mitigations)
10. `/Users/tank/Code/mirai-yosoku/docs/product/spec/ux-screen-contracts-phase1.md` (screen states + accessibility baseline)
11. `/Users/tank/Code/mirai-yosoku/docs/README.md` (documentation map and placement rules)
12. `/Users/tank/Code/mirai-yosoku/docs/workflow/agent-harness-workflow.md` (task loop and harness practices)

## Working Agreement
- Prefer small, scoped tasks with explicit success criteria.
- Every behavior-changing decision must be written in repo docs.
- If required context is missing, add/update docs before broad implementation.
- Keep changes verifiable: include checks, artifacts, or evidence in each task.
- Avoid long-lived, ambiguous branches of work; close scope quickly and iterate.

## Standard Task Loop (Required)
1. Define goal, constraints, and acceptance criteria in plain language.
2. Identify source-of-truth docs and capture assumptions.
3. Plan minimal changes before editing.
4. Implement and run relevant checks.
5. Update source-of-truth docs affected by the change.
6. Summarize outcomes, risks, and next steps.

## Definition of Done
- Acceptance criteria are met.
- Relevant checks were run or explicitly deferred with reason.
- Source-of-truth docs reflect the final behavior.
- User-facing behavior changes include required analytics tracking (or an explicit documented exception).
- Open risks or follow-ups are recorded in a repo file.

## Guardrails
- No hidden context: decisions in chats or memory must be encoded in repo markdown.
- No giant instruction dumps: place deep detail in focused docs under `/docs`.
- No style-only churn unless it unblocks correctness, legibility, or reliability.
- No merging uncertain behavior without a follow-up validation plan.
- No shipping user-facing behavior without analytics events per `/Users/tank/Code/mirai-yosoku/docs/product/spec/observability-and-slos.md` and `/Users/tank/Code/mirai-yosoku/docs/product/spec/ux-screen-contracts-phase1.md`.
- No shipping mobile UI without interaction quality patterns per `/Users/tank/Code/mirai-yosoku/CLAUDE.md` (AnimatedPressable, FadeInView, ShimmerView, animateLayout, RefreshControl, KeyboardAvoidingView).

## Recurring Maintenance
- Weekly: doc-gardening pass for stale docs, broken links, and drift from current plans.
- Weekly: small refactor pass to remove duplicated patterns and keep docs coherent.
- Monthly: review this file and trim or rewrite any stale guidance.

## Escalation
Escalate to a human decision when:
- Tradeoffs affect product scope, policy, or release risk.
- Multiple valid options exist with no clear source-of-truth preference.
- Required constraints conflict across docs and cannot be resolved mechanically.
