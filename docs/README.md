# Documentation Map

This directory is the canonical home for repository documentation.

## Structure

- `/Users/tank/Code/mirai-yosoku/docs/product`
  Product behavior, UX rules, scope notes, and feature definitions.
- `/Users/tank/Code/mirai-yosoku/docs/architecture`
  System design, module boundaries, data flow, and technical diagrams.
- `/Users/tank/Code/mirai-yosoku/docs/decisions`
  Architecture and product decisions with rationale and tradeoffs.
- `/Users/tank/Code/mirai-yosoku/docs/operations`
  Runbooks, incident procedures, deployment, and maintenance routines.
- `/Users/tank/Code/mirai-yosoku/docs/quality`
  Test strategy, quality gates, acceptance checklists, and risk logs.
- `/Users/tank/Code/mirai-yosoku/docs/research`
  Exploratory analysis, audits, comparisons, and discovery artifacts.
- `/Users/tank/Code/mirai-yosoku/docs/workflow`
  Agent/human collaboration process and execution workflow rules.
- `/Users/tank/Code/mirai-yosoku/docs/templates`
  Reusable markdown templates for recurring document types.

## Placement Rules

- Put long-term source-of-truth docs in topic folders, not the repo root.
- Keep exploratory work in `/docs/research` until promoted.
- When an exploratory doc becomes policy, migrate it to the target folder.
- Add or update cross-links when moving files.

## Naming Conventions

- Use lowercase kebab-case for files, e.g. `prediction-settlement-rules.md`.
- Prefix decision records with `adr-`, e.g. `adr-ledger-idempotency.md`.
- Prefix runbooks with `runbook-`, e.g. `runbook-market-settlement.md`.

## Required Maintenance

- Keep this map current whenever folders or ownership boundaries change.
- Remove stale docs or mark them explicitly as historical.
