# Phone Verification and Age Gate (Phase 1)

Phase 1 requires:
- **Age gate:** user must be age **>= 18** during onboarding.
- **Phone verification gate:** phone verification is required to **execute trades**, but not required to browse markets.

This document makes those gates decision-complete to prevent insecure or inconsistent implementations.

## 1) Age gate (>= 18)

### 1.1 Data model
- `birth_date` is stored as a **date-only** value (YYYY-MM-DD), not a timestamp.
- `age_gate_passed` is stored as a boolean.

### 1.2 Calculation rules (decision)
- Age is calculated using the user’s `birth_date` and the **current date in JST (`Asia/Tokyo`)** at the time onboarding is completed.
- Pass if `age_years >= 18`.

### 1.3 Mutability
- `birth_date` is **not editable** by the user after onboarding in Phase 1.
- Support can correct it via an admin-only break-glass procedure (audited).

### 1.4 Failure behavior
- If user is under 18:
  - onboarding completion is blocked,
  - server returns error code `AGE_GATE_FAILED`,
  - no account grant is applied.

## 2) Phone verification (required for trade execution)

### 2.1 Scope (Phase 1)
- Verify ownership of a phone number via SMS OTP.
- Store only:
  - `phone_verified` boolean,
  - `phone_e164_masked` (e.g., `+81******1234`),
  - `phone_e164_hash` (sha256 with server pepper),
  - verification timestamps.

### 2.2 Country scope (Phase 1 decision)
- Phase 1 supports **JP (+81) numbers only**.
- Non-JP numbers are rejected with `PHONE_COUNTRY_NOT_SUPPORTED`.

### 2.3 OTP rules (decision-complete)
- OTP length: 6 digits.
- OTP TTL: 10 minutes.
- Max verify attempts per OTP: 5.
- Max send attempts per phone hash:
  - 3 per hour
  - 10 per day
- Max send attempts per IP:
  - 10 per hour
- On repeated failures/excess sends:
  - return `RATE_LIMITED` with `retry_after_seconds`.

### 2.4 Provider abstraction (Phase 1 decision)
- Implement a provider-agnostic interface `SmsOtpProvider`.
- Phase 1 production provider: **Twilio Verify** (adapter).
- Dev/staging provider: **Fake OTP provider** (logs OTP and accepts a configured test code).

If Twilio Verify is not available at launch, swap adapter without changing API contracts.

### 2.5 Verification flow (API contract)
Endpoints (authenticated user):
- `POST /api/phone/start`
  - body: `{ "phone_e164": "+81..." }`
  - sends OTP, returns `verification_id`.
- `POST /api/phone/confirm`
  - body: `{ "verification_id": "…", "otp": "123456" }`
  - on success sets `phone_verified=true` for the user.

### 2.6 Required gating behavior
- `POST /api/trades` must reject if `phone_verified=false` with error code `PHONE_NOT_VERIFIED`.
- Browsing endpoints (`GET /api/markets`, `GET /api/markets/:id`, etc.) must not require phone verification.

### 2.7 Privacy and retention
- Do not store raw OTPs.
- Store `phone_e164_hash = sha256(normalized_phone_e164 + server_pepper)` for dedupe/rate limiting.
- Retain phone verification audit data for 24 months after last activity, matching device mapping retention.
