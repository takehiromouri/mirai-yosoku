# Anti-fraud: Device Identity and Initial Grant Enforcement (Phase 1)

Phase 1 includes an initial point grant (~500 points) and explicitly requires device-to-user association retention for fraud detection. This document defines a privacy-safe, stable device identity mechanism.

## 1) Device identity (decision)

### 1.1 Client-generated device id
- Client generates a random UUID `device_id` on first run.
- Persistence:
  - Web: `localStorage`
  - Mobile: secure storage/keychain
- Client sends `device_id` on relevant requests via header:
  - `X-Device-Id: <uuid>`

### 1.2 Server storage
- Server must never store raw `device_id`.
- Server stores:
  - `device_id_hash = sha256(device_id + server_salt)`
  - first_seen_at, last_seen_at
  - last_user_id

### 1.3 Retention (from v2)
- Retain `device_id_hash -> user_id` associations for **24 months after last activity**, then purge.

## 2) Initial grant enforcement

### 2.1 Grant rules (decision-complete)
Initial grant is applied **once per account** and also limited by device:
- A given `user_id` can receive the initial grant at most once (idempotent).
- A given `device_id_hash` can trigger at most one initial grant within the retention window (24 months).

### 2.2 Behavior on grant denial
If a new user signs up on a device that already received an initial grant:
- account creation is allowed,
- onboarding completes,
- initial grant is **not applied**,
- onboarding completion response returns `initial_grant.applied=false` with `reason_code=INITIAL_GRANT_NOT_ELIGIBLE_DEVICE`.

If onboarding is submitted without `X-Device-Id`:
- onboarding completion is still allowed,
- initial grant is not applied,
- onboarding completion response returns `initial_grant.applied=false` with `reason_code=INITIAL_GRANT_DEVICE_ID_REQUIRED`.

### 2.3 Support override (break-glass)
Support can grant points via `admin_adjustment` with mandatory reason and audit logging.

## 3) Device mapping table (schema expectation)
Create table `device_identities`:
- `device_id_hash` (PK)
- `first_seen_at`, `last_seen_at`
- `last_user_id`
- `initial_grant_user_id` (nullable) and `initial_grant_at` (nullable)

## 4) Security and privacy
- Do not implement fingerprinting (no UA/canvas/etc).
- Do not attempt to uniquely identify users beyond the provided device id.
- If `X-Device-Id` is missing:
  - allow browsing,
  - allow auth,
  - but treat initial grant as **ineligible** (return `INITIAL_GRANT_DEVICE_ID_REQUIRED`).
