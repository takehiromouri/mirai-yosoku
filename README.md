# Mirai Yosoku Phase 1 RC

## Quick Start (clean checkout)

1. `pnpm install`
2. `cp .env.example .env` (optional, defaults are local-safe)
3. `pnpm db:migrate`
4. `pnpm start:api`
5. `pnpm start:worker` (separate terminal)

Runtime surfaces:
- Expo mobile app (primary):
  - Native: `pnpm start:mobile`
  - Web runtime for local verification: `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3000 pnpm start:mobile:web`
- Admin web: `http://127.0.0.1:3000/admin`
- Legacy mobile web harness (verification fallback): `http://127.0.0.1:3000/mobile`
- API health: `http://127.0.0.1:3000/healthz`

## Required Quality Gates

- `pnpm lint`
- `pnpm typecheck` (includes Expo app typecheck)
- `pnpm test:unit`
- `pnpm test:integration`
- `pnpm test:contract`
- `pnpm test:e2e`
- `pnpm db:migrate:check`
- `pnpm build` (includes Expo web export validation)

## Runtime Smoke Evidence

Run end-to-end smoke and artifact capture:

- Backend/admin runtime smoke: `pnpm smoke:runtime`
- Expo mobile live smoke: `pnpm smoke:mobile`

Artifacts are written to:
- `artifacts/smoke/` (backend/admin runtime)
- `artifacts/smoke/mobile-expo/` (Expo runtime)
