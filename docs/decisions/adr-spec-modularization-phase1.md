# ADR: Modularize Phase 1 Specs Under `docs/product/spec`

## Context
The repository initially used `/Users/tank/Code/mirai-yosoku/product-spec-v2.md` as a single canonical Phase 1 product spec. As implementation begins with agents (Claude Opus 4.6, Codex 5.3), large monolithic specs increase the risk of:
- agents missing details,
- agents inventing behavior in gaps,
- inconsistent updates when behavior changes.

We need a structure that is:
- decision-complete,
- easy to reference by “topic owner” (API, economy, ops),
- easy to update without causing merge conflicts.

## Options considered
1. Keep a single monolithic spec in repo root.
2. Split into modular specs under `docs/` while retaining a canonical overview.
3. Move everything into an OpenAPI + schema-only approach.

## Decision
Use a **hybrid modular spec**:
- Keep `/Users/tank/Code/mirai-yosoku/product-spec-v2.md` as the canonical Phase 1 overview + locked decisions.
- Put decision-complete implementation specs in `/Users/tank/Code/mirai-yosoku/docs/product/spec/*`.
- Keep non-functional reliability and risk mitigations in `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md`.
- Maintain an entrypoint index at `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md` describing precedence and module ownership.

## Consequences
- Agents have a single “where do I look” entrypoint for decision-complete details.
- Changes to critical behavior can be localized (economy vs API vs ops) and reviewed more easily.
- We must keep cross-links current (AGENTS source-of-truth list + product-spec-v2 Spec Map).

