# Agent Harness Workflow

## Intent
Apply the key ideas from OpenAI's "Harness engineering" article to this repository in a practical way.

This file is the operating procedure referenced by `/Users/tank/Code/mirai-yosoku/AGENTS.md`.

## Practice Fit Matrix

| # | Recommended practice | Fit for this repo now | Decision | How we apply it |
|---|---|---|---|---|
| 1 | Humans steer, agents execute | High | Adopt now | Humans provide goals and constraints; agents own execution and evidence. |
| 2 | Work depth-first (reusable capabilities before wide feature spread) | High | Adopt now | Build reusable patterns, templates, and checklists before broad expansion. |
| 3 | Keep AGENTS.md short; use repo docs for detail | High | Adopt now | AGENTS is a map; deep guidance lives in focused docs under `/docs`. |
| 4 | Progressive disclosure for context | High | Adopt now | Read only the docs needed for the current task and avoid loading everything. |
| 5 | Mechanical quality checks and harness scoring | Medium | Adopt later | Start lightweight with manual checklists, then add automation when codebase grows. |
| 6 | Agent legibility (clear logs, state, and artifacts) | Medium | Adopt now (docs-first) | In this doc-heavy stage, ensure decisions and outputs are explicit and reproducible. |
| 7 | Enforce architecture and invariants with tools | Medium | Adopt later | Add lint/type/test/CI gates once implementation repos are scaffolded. |
| 8 | Encode style and product taste as rules | Medium | Adopt later | Introduce UI/API conventions after first implementation slice is stable. |
| 9 | Throughput-oriented merge philosophy (small, less-blocking reviews) | Low-Medium | Partial now | Keep changes small and reviewable; avoid heavy process until team scale requires it. |
| 10 | Track and raise agent autonomy over time | Medium | Adopt now | Increase task scope gradually only when reliability is proven. |
| 11 | Continuous garbage collection and simplification | High | Adopt now | Run regular doc and workflow cleanup to reduce drift and dead guidance. |
| 12 | Keep context in repo, not in memory | High | Adopt now | Any durable decision must be written in repo markdown before closing tasks. |

## Default Task Workflow

1. Define:
   Write task goal, constraints, acceptance criteria, and non-goals.
2. Ground:
   Identify source-of-truth files and explicit assumptions.
3. Plan:
   Choose the smallest complete slice; list checks to run.
4. Execute:
   Implement changes and validate with relevant commands/artifacts.
5. Record:
   Update source-of-truth specs/docs so future tasks do not depend on chat memory.
6. Close:
   Summarize outcomes, unresolved risks, and next recommended action.

## Per-Task Checklist

- [ ] Acceptance criteria are explicit and testable.
- [ ] Source-of-truth files were reviewed before editing.
- [ ] Changes are scoped to one coherent outcome.
- [ ] Verification was run (or deferred with reason).
- [ ] Docs were updated for any behavior or decision change.
- [ ] Follow-ups are recorded in repo, not left implicit.

## Weekly Maintenance Checklist

- [ ] Remove stale instructions from `/Users/tank/Code/mirai-yosoku/AGENTS.md`.
- [ ] Keep `/Users/tank/Code/mirai-yosoku/docs/README.md` aligned with current folder structure.
- [ ] Fix drift between `/Users/tank/Code/mirai-yosoku/product-spec-v2.md` and `/Users/tank/Code/mirai-yosoku/docs/product/spec/*`.
- [ ] Consolidate duplicate guidance in `/Users/tank/Code/mirai-yosoku/docs`.
- [ ] Archive or rewrite outdated notes that no longer match decisions.

## Upgrade Path (When Code Implementation Starts)

1. Add repo-level quality gates:
   lint, typecheck, tests, and required CI checks.
2. Add architecture checks:
   enforce module boundaries and forbidden dependencies.
3. Add implementation scorecards:
   track task pass/fail trends and common failure modes.
4. Add stricter release checks:
   require explicit verification evidence for critical paths.
