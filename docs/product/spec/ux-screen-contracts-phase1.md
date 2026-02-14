# UX Screen Contracts (Phase 1)

This document is normative for screen-level behavior. If any UI is ambiguous in other docs, this file wins for loading, empty, error, validation, navigation, and success behavior.

## Scope
- User app screens: onboarding/auth, home, market detail, prediction sheet, history, my page.
- Admin screens: candidate review, market publish, resolve, void, correct, break-glass adjustment.
- Local RC runtime in this repository includes:
  - Expo mobile app package at `/Users/tank/Code/mirai-yosoku/apps/mobile-expo` (primary Phase 1 mobile runtime),
  - verification fallback web surfaces at `/mobile` and `/admin` for clean-checkout harness reproducibility.

## Global interaction rules
- All user-visible timestamps are rendered in JST; APIs remain UTC.
- All mutation actions show a pending state and prevent duplicate submits while in-flight.
- API error `code` is mapped to deterministic UI copy key; no raw backend message is shown directly.
- Disabled CTAs must include a short reason text adjacent to the control.
- Every user-app screen view and user-triggered action (tap, submit, retry, tab change, filter/sort change) must emit a structured analytics event.

## Screen behavior matrix

| Screen | Loading | Empty | Error | Validation | Navigation | Success |
|---|---|---|---|---|---|---|
| Sign-in (`/auth/sign-in`) | Provider buttons show spinner while auth request is pending | N/A | Show retry panel with `copy.auth.signInError` | Provider callback payload must include provider user id | Success routes to onboarding step resolver | Session established and `request_id` logged |
| Onboarding profile steps | Skeleton for profile defaults | N/A | Step-level inline error + retry | Required: display name, birth date; age must be >= 18 in JST | Next/back within stepper only | Completion routes to Home and shows initial grant outcome (applied/denied) |
| Age gate failure state | N/A | N/A | Blocking modal `copy.onboarding.ageGateFailed` | Birth date immutable after completion in Phase 1 | User can return to birth date step only before final submit | Account is not activated; no grant applied |
| Phone verification (`/phone`) | Start/confirm buttons show spinner | N/A | OTP errors mapped by code (`RATE_LIMITED`, `PHONE_COUNTRY_NOT_SUPPORTED`) | JP E.164 only, OTP 6 digits, max attempts per spec | Return to previous screen allowed; placement remains gated | `phone_verified=true` badge appears in My Page |
| Home feed (`/home`) | Feed skeleton cards + wallet placeholder | If point balance is 0 show `copy.home.zeroPoints.*` banner; if no markets show `copy.home.noMarkets` | Inline retry row for feed section | Category/sort params must be valid enum values | Card tap -> market detail; tab switch persists feed cursor | Feed renders cards with option summaries and metadata |
| Market detail (`/markets/:id`) | Detail skeleton + chart skeleton | If market missing return not-found state | Show recoverable error with retry and back-to-home CTA | Range filter accepts `all`,`1M`,`1W`,`1D` only | Back preserves feed scroll when possible | Current probabilities and chart load from API contracts |
| Predict bottom sheet | Option and share controls disabled until market/phone checks pass | If user has 0 points show blocked submit state | Submit error toast + inline message with copy key | `shares >= 1`, `shares <= max`, single-sided per market, now < close_at, slippage guard (default 2% + 5pt buffer) | Close sheet returns to detail | Successful buy/sell closes sheet and refreshes wallet + displayed prices |
| History (`/history`) segmented | Segment skeleton while first page loads | Empty state per segment with CTA to Home | Segment-local retry action | Segment key must be `participating` or `results` | Switch segment preserves each cursor independently | New position appears in participating; resolved/voided appears in results |
| My Page (`/my`) | Rank card skeleton + settings skeleton | If no rank data show `copy.my.rankUnavailable` non-blocking card | Inline panel error with retry | Profile edits enforce same validation as onboarding rules | Settings entries route to dedicated flows or legal pages | Balance, rank summary, invite surfaces render consistently |
| Admin candidate review | Table skeleton | Empty queue state with filter reset CTA | Recoverable load error with retry | Approve/reject requires explicit decision action | Candidate -> draft market flow | Decision audit row created |
| Admin resolve/void/correct | Market action panel locked while mutation pending | N/A | Action result panel shows deterministic failure reason | Resolve/correct require evidence; void requires reason | Return to market details with updated state | Settlement/correction job enqueued and visible in status |
| Admin balance adjustment | N/A | N/A | Blocking error for non-super-admin | Requires reason + incident reference id | Action stays in same screen with confirmation summary | Ledger + audit entries created |

### Market chart range normalization (Phase 1 RC decision)
- Client-visible range options remain: `all`, `1M`, `1W`, `1D`.
- API transport normalizes `all` -> `ALL` for `GET /api/markets/:id/history`.
- No other client range values are allowed.

### My Page settings routing (Phase 1 RC decision)
- Settings entries must navigate to a dedicated screen or a legal/support destination.
- Implemented Phase 1 routes:
  - `profile`: editable display name/gender via `PUT /api/users/me/profile`
  - `invite-code`: apply code via `POST /api/referral/apply`
  - `referral`: view/share referral code via `GET /api/referral/code`
  - `privacy`, `terms`: legal page links
  - `notification`, `coupon`, `account-delete`: dedicated support/ops guidance screen with explicit external action

## Validation and copy mapping
- `AGE_GATE_FAILED` -> `copy.onboarding.ageGateFailed`
- `PHONE_NOT_VERIFIED` -> `copy.trade.phoneRequired`
- `PHONE_VERIFICATION_NOT_FOUND` -> `copy.phone.verificationNotFound`
- `INSUFFICIENT_BALANCE` -> `copy.trade.insufficientPoints`
- `INSUFFICIENT_SHARES` -> `copy.trade.insufficientShares`
- `POINTS_DEBT_PRESENT` -> `copy.trade.pointsDebtPresent`
- `POSITION_SIDE_CONFLICT` -> `copy.trade.singleSidedRequired`
- `TRADING_CLOSED` -> `copy.trade.marketClosed`
- `SLIPPAGE_EXCEEDED` -> `copy.trade.slippageExceeded`
- `MARKET_NOT_FOUND` -> `copy.market.notFound`
- `RATE_LIMITED` -> `copy.common.rateLimited`
- `INITIAL_GRANT_NOT_ELIGIBLE_DEVICE` -> `copy.onboarding.initialGrantIneligibleDevice`
- `INITIAL_GRANT_DEVICE_ID_REQUIRED` -> `copy.onboarding.initialGrantDeviceRequired`

Grant outcome copy keys:
- `APPLIED` -> `copy.onboarding.initialGrantApplied`

## Predict sheet pricing rules (AMM critical)
- The sheet must request a server quote (`POST /api/trades/quote`) for the currently selected:
  - `option_id`, `side`, and `shares`.
- The displayed “estimated cost/proceeds” is the quote’s `cost_points` / `proceeds_points` (not `shares * price_points_per_share`).
- Disable the submit CTA until a fresh quote is loaded for the current `shares` value.
- Debounce re-quote on share changes (e.g., 150–300ms) to avoid unnecessary load.

### `Max` shares button (Phase 1 decision)
Because LMSR cost is non-linear, `Max` must be quote-driven:
- Compute `max_shares = min(max_shares_per_trade, max_shares_per_user_remaining)`.
- Find the largest `s` in `1..max_shares` such that the buy quote’s `cost_points <= current_points_balance`.
  - Phase 1 may implement this as a simple descending loop (max 20 quotes) or a binary search.

## Navigation invariants
- Bottom tabs available in Phase 1 are only `Home`, `History`, and `My Page`.
- Auth-required route access without session routes to sign-in.
- Trade placement never routes to hidden/deferred surfaces (exchange, mission, quiz create).

## Accessibility baseline (Phase 1)
- Keyboard: all actionable elements reachable and operable with keyboard-only input.
- Focus: visible focus indicator on every focusable element.
- Semantics: interactive controls have accessible names; form fields include labels.
- Contrast: text/icon contrast meets WCAG 2.1 AA.
- Target size: touch targets are at least 44x44 CSS pixels.
- Error announcement: form and submit errors are announced via `aria-live` regions.
- Motion: non-essential animation must respect reduced-motion preference.
