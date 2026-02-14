# CI Checks and Command Contract (Phase 1)

This document defines required check categories and command names for agent implementation PRs.

## Required check categories
1. Lint
2. Typecheck
3. Unit tests
4. Integration tests
5. API contract tests
6. End-to-end tests
7. Migration apply verification
8. Build

## Required command names
The repository implementation must expose these commands in package scripts (or equivalent wrappers):
- `pnpm lint`
- `pnpm typecheck`
- `pnpm test:unit`
- `pnpm test:integration`
- `pnpm test:contract`
- `pnpm test:e2e`
- `pnpm db:migrate:check`
- `pnpm build`

If the implementation stack does not use `pnpm`, provide a compatibility wrapper so these command names still run in CI.

Repository enforcement note:
- `pnpm typecheck` also runs Expo mobile app typechecking.
- `pnpm build` also runs Expo web export build validation for `/Users/tank/Code/mirai-yosoku/apps/mobile-expo`.

## Release gate
- A PR touching critical transactions (ledger, trade execution, settlement, void, correction, admin adjustment) must pass all eight categories.
- E2E suite must include at minimum AC-01, AC-04, AC-07, AC-10, and AC-14 coverage.
- Any temporarily deferred check requires:
  - explicit reason,
  - linked issue,
  - owner,
  - due date,
  - and approval from `super_admin` project owner.

## Evidence output
Each CI run must publish:
- check summary by category,
- failing test identifiers,
- migration verification result,
- and artifact references for integration/contract logs.
