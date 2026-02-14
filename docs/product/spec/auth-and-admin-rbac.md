# Auth, Sessions, and Admin RBAC (Phase 1)

This document defines Phase 1 authentication and authorization rules that protect **critical transactions** (market resolution/correction and balance mutations).

## 1) User auth (Phase 1)

### 1.1 Supported providers
Phase 1 supports:
- Google
- Apple

Email/password is deferred.

### 1.2 Token model (decision-complete)
- **Access token:** JWT, 15 minute expiry.
- **Refresh token:** opaque random token, 30 day expiry, **rotated on every refresh**.
- Refresh tokens are stored server-side as **SHA-256 hashes**; the raw token is only returned to the client.
- Logout revokes the current refresh token; logout-all revokes all refresh tokens for the user.

Rationale: stateless access tokens simplify scaling; hashed refresh tokens limit blast radius if DB is leaked.

### 1.3 Refresh rotation and replay detection
On `POST /api/auth/refresh`:
- The provided refresh token must match an unrevoked row.
- A successful refresh:
  - revokes the old refresh token row (sets `revoked_at`),
  - inserts a new refresh token row,
  - returns a new access token + refresh token.
- If a refresh token is used after being revoked, treat it as a potential replay:
  - revoke **all** refresh tokens for that user, and
  - require re-auth.

### 1.4 Session identity for auditing
- JWT includes `sub` (user id) and `sid` (session id / refresh token id).
- All critical writes (trades, settlements, admin actions) must persist `request_id` and, where applicable, `sid` for audit correlation.

## 1.5 Account linking across Google/Apple (decision)
Phase 1 does **not** implement an account-linking UI.

Rules:
- Primary identity is `(provider, provider_user_id)` (never email alone).
- If a social login comes in with an email that matches an existing user **who does not have that provider linked**, the API must **not** auto-link.
  - Instead return error code `ACCOUNT_EXISTS_DIFFERENT_PROVIDER` and include the existing providers for that email in response details.
- If provider does not provide an email (or user hides email), account collision checks are skipped and identity is provider_user_id only.

Rationale: prevents unsafe auto-linking and reduces accidental duplicate accounts while we lack verified email ownership.

## 2) Admin auth (Phase 1)

### 2.1 Separate admin surface
Admin endpoints are separate from user endpoints:
- `/api/admin/*`

Admin auth is distinct from user auth and uses its own token audience.

### 2.2 Admin token model (decision-complete)
- **Admin access token:** JWT, 15 minute expiry, audience `admin`.
- **Admin refresh token:** opaque random token, 30 day expiry, rotated on use.
- Admin refresh tokens are hashed at rest (same model as user refresh tokens).

### 2.3 Admin account bootstrap
Phase 1 requires an explicit bootstrap procedure:
- First admin is created via a one-time “bootstrap” command or migration seed.
- Bootstrap must require an environment secret (e.g., `ADMIN_BOOTSTRAP_SECRET`) and must be disabled after initial creation.

## 3) RBAC (Role-Based Access Control)

### 3.1 Roles (Phase 1)
Phase 1 uses these roles:
- `super_admin`
- `market_admin`
- `support`

### 3.2 Permission matrix (decision-complete)

#### Market operations
- Create/edit/publish market:
  - `super_admin`, `market_admin`
- Resolve market:
  - `super_admin`, `market_admin`
- Void market:
  - `super_admin`, `market_admin`
- Correct/re-resolve market:
  - `super_admin`, `market_admin`

#### Event sourcing (candidate pipeline)
- View candidates:
  - `super_admin`, `market_admin`
- Start review on candidate:
  - `super_admin`, `market_admin`
- Approve/reject candidate:
  - `super_admin`, `market_admin`
- Convert candidate → market:
  - `super_admin`, `market_admin`

#### User support
- User search/view:
  - `super_admin`, `support`
- Ban/unban:
  - `super_admin`, `support`
- Balance adjustment (break-glass):
  - `super_admin` only

Rationale: balance adjustments are the highest-risk operation and should not be available to non-super-admins in Phase 1.

### 3.3 Mandatory reason + audit for high-impact actions
These actions must require a non-empty `reason` and must create an audit log record:
- resolve, void, correct/re-resolve
- publish market
- ban/unban
- balance adjustment
- enabling/disabling an event source allowlist entry

## 4) Authorization enforcement rules
- All `/api/admin/*` endpoints require `aud=admin` tokens.
- Admin tokens must not be accepted on user endpoints and vice versa.
- Authorization checks must be performed in the API handler layer (before DB mutations).
- DB writes for high-impact actions must also validate state machine guards (defense in depth).

## 5) Rate limiting hooks
Admin endpoints must be rate limited separately from user endpoints (see `rate-limiting.md`).
