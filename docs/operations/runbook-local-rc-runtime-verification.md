# Runbook: Local RC Runtime Verification

## Purpose
Reproduce Phase 1 release-candidate runtime verification from a clean checkout with evidence artifacts.

## Preconditions
- Node 23+
- pnpm 10+
- no external services required for local RC

## Commands
1. `pnpm install`
2. `pnpm db:migrate`
3. `pnpm lint`
4. `pnpm typecheck`
5. `pnpm test:unit`
6. `pnpm test:integration`
7. `pnpm test:contract`
8. `pnpm test:e2e`
9. `pnpm db:migrate:check`
10. `pnpm build`
11. Backend/admin runtime smoke: `pnpm smoke:runtime`
12. Expo mobile runtime smoke (live UI + backend): `pnpm smoke:mobile`
13. Optional manual runtime:
   - API: `pnpm start:api`
   - Worker: `pnpm start:worker`
   - Expo web runtime: `EXPO_PUBLIC_API_BASE_URL=http://127.0.0.1:3000 pnpm start:mobile:web`

## Expected Runtime Outputs
- API up on `http://127.0.0.1:3000` for manual start.
- Worker polling and auto-closing due markets.
- Expo mobile runtime available from `apps/mobile-expo` (`pnpm start:mobile` for native, `pnpm start:mobile:web` for web verification).
- Admin surface available at `/admin`.
- Legacy verification fallback mobile surface available at `/mobile`.

## Evidence Artifacts
Backend/admin smoke writes:
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-smoke-summary.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-smoke-requests.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/request-traces-db.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-api.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/runtime-worker.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-page.html`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/admin-page.html`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-screenshot.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/admin-screenshot.png`

Expo mobile smoke writes:
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-smoke-summary.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-requests.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-request-traces.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-analytics-events.json`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-home.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-history.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-my-page.png`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-api.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-worker.log`
- `/Users/tank/Code/mirai-yosoku/artifacts/smoke/mobile-expo/mobile-expo-web.log`

## Troubleshooting
- If smoke fails with `EADDRINUSE`, rerun with `SMOKE_PORT=<free-port> pnpm smoke:runtime` or set `MOBILE_SMOKE_API_PORT` / `MOBILE_SMOKE_EXPO_PORT` for `pnpm smoke:mobile`.
- If migration fails, delete local DB plus SQLite sidecar files (`.sqlite`, `.sqlite-shm`, `.sqlite-wal`) and rerun `pnpm db:migrate`.
- If Expo web cannot reach API, verify `EXPO_PUBLIC_API_BASE_URL` and CORS policy (`CORS_ALLOWED_ORIGINS`).
- If worker appears stale, ensure API and worker share the same `DATABASE_URL`.
