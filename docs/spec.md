# MIRAIMA Clone Product Specification (Screenshot-Reconciled)

**Revision date:** 2026-02-12  
**Status:** Canonical source of truth for implementation  
**Supersedes:** prior legacy baseline specs and plans

## 0. Spec Map (Phase 1)
This file is the canonical Phase 1 product overview and locked decisions. Decision-complete implementation details live in:
- `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md` (Phase 1 spec entrypoint)
- `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md` (reliability + scalability + risk mitigations)

## 1. Purpose
This spec reconciles:
1. The actual app behavior and UI patterns captured in `/Users/tank/Code/mirai-yosoku/screenshots`.
2. The Phase 1 decision-complete modules in `/Users/tank/Code/mirai-yosoku/docs/product/spec`.
3. A 1-month, AI-only initial shipping strategy (Codex 5.3 + Opus 4.6) with explicit scope cuts.

If any document conflicts with this spec and the precedence declared in `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md`, this spec wins.

## 2. Locked Product Decisions

1. **Primary tab IA is simplified for Phase 1:** `Home / History / My Page`.
2. **Market model supports multi-option outcomes** (not only YES/NO).
3. **Onboarding is social-first profile setup flow** (Google + Apple first; email/password deferred).
4. **OS/system dialogs are not a product surface** unless needed for execution details.
5. **Phase 1 (month 1) defers high-risk infra/integrations** listed in Section 15.
6. **Core economy/legal constraints remain:** no real-money deposits, no Phase 1 redemption, liability controls.
7. **Point-first value loop in Phase 1:** users begin with points (about `500` points) and trade shares to create visible point gains/losses, but points are not convertible to money or physical goods initially.
8. **Points are the Phase 1 trading currency:** points decrease immediately when buying shares; point balance cannot go below `0`.
9. **Phone verification gate (Phase 1):** phone verification is required to execute any trade (buy/sell), but not required to browse markets.
10. **Age gate is enforced in onboarding (Phase 1):** users must be age `>= 18`.
11. **Anti-fraud posture:** track device identifiers mapped to `user_id` to detect multi-account abuse of initial point grants, with defined retention limits.
12. **Phase 1 mobile framework is locked:** user mobile app is built with **Expo React Native**.
13. **Phase 1 mobile architecture is locked:** use Expo managed workflow, Expo Router navigation, secure token storage on device, and polling-based data refresh.
14. **Behavior analytics is mandatory in Phase 1 mobile:** all user-visible behavior (screen views + user actions) must emit structured analytics events.
15. **Local RC harness exception (verification-only):** this repository includes `/mobile` and `/admin` web-hosted runtime surfaces to run clean-checkout end-to-end verification; production target architecture remains decisions 12-14.
16. **Phase 1 RC repository now ships a first-class Expo app package:** `apps/mobile-expo` is the canonical mobile runtime implementation used for local end-to-end verification (`pnpm smoke:mobile`) against the same backend contracts.

## 2.1 Phase 1 Guardrails (to prevent risky implementation variance)
These rules are enforced server-side regardless of UI/scheduler behavior:
1. **Trading close is authoritative:** `POST /api/trades` must reject if `now >= close_at` even if market status is still `open`.
2. **Single-sided position per market:** a user may hold shares in at most one option per market at a time (must sell to 0 before switching).
3. **Phone gate:** trade execution requires `phone_verified=true`.

## 3. Product Overview
MIRAIMA clone is a prediction platform where users:
1. Start with an initial point balance and participate in markets.
2. Spend points to buy shares on an option (points are deducted immediately on buy).
3. Receive rewards from resolved outcomes.
4. Accumulate points that may later be exchangeable for rewards in a later phase (not available in Phase 1).

### 3.1 Legal/Economic posture
- No user cash deposit functionality.
- `points` are redeemable rewards in later phases, subject to policy/caps.
- Phase 1 intentionally limits points to a closed loop: they are earned/adjusted through prediction outcomes and can fluctuate, but cannot be exchanged for goods or cash during this stage.
- Reward liability must be bounded by caps and payout controls.

### 3.2 Time and locale
- Server timestamps in UTC.
- User-facing times in JST (`Asia/Tokyo`).
- Daily reset at 00:00 JST.
- UI language for Phase 1: Japanese-first copy, English developer docs.

## 4. Information Architecture (IA)

### 4.1 Bottom tabs (canonical)
1. `Home`
2. `History`
3. `My Page`

> Legacy split `LIVE` and standalone `Results` are merged into `History` segmented states.

### 4.2 Global shell components
- Top wallet chip: points (`P`) visible on core tabs.
- Top-right utility icons where applicable: help, notifications, search.
- Persistent/adaptive ad placements allowed in footer/banners (frequency limits apply).

## 5. Screen Specifications

### 5.1 Onboarding and Auth
Sequence is based on screenshot evidence.

1. Splash / launch state.
2. Sign-in screen with:
   - Google sign-in.
   - Apple sign-in.
   - Separate new registration entry.
3. Profile setup flow with step indicator:
   - Nickname.
   - Avatar set/change.
   - Gender selection (including no-answer option).
   - Birthdate input (picker).
   - Age gate validation (blocks if age is `< 18`).
   - Optional invite code entry.
   - Invite code QR scan shortcut.
   - Tracking permission pre-prompt.
   - Push permission pre-prompt.
   - Phone verification prompt (can be deferred; required before placing a prediction).
4. Registration progress/loading states.
5. Registration completion and bonus outcome flow (grant ~`500` points once per account, with device eligibility checks).
6. Entry to Home.

### 5.1.1 Auth providers in Phase 1
- In scope: Google, Apple.
- Deferred: LINE, email/password + email verification.

### 5.1.2 Data captured in onboarding
- `display_name`
- `avatar_url` (or preset)
- `gender` (`male` | `female` | `no_answer`)
- `birth_date`
- `age_gate_passed` (boolean)
- `invite_code_entered` (optional)
- `phone_verified` (boolean + masked value)
- `device_id_hash` (stable per-install identifier hash)

### 5.2 Home
Home is a discovery feed with category navigation.

### 5.2.4 Zero-point empty state
- If the user has `0` points, Home shows an empty-state/banner explaining they cannot place new predictions until they have points again.
- This state should not promise redemption; it should explain the gameplay loop (points are spent on predictions and earned by correct outcomes; no exchange in Phase 1).
- Suggested JP copy:
  - Title: `ポイントが0です`
  - Body: `ポイントが不足しているため、予測を行えません。結果確定でポイントが増えることがあります。※ポイント交換は提供開始後にご案内します。`

### 5.2.1 Top nav and filters
- Horizontal category tabs (examples in captures: TOP, Daily, Soccer, Trend, Winter Olympics, Basketball, WBC).
- Secondary chip row beneath category (for subtopics or quick filters).
- Sort dropdown (default: recommended).
- Search affordance via icon action.

### 5.2.2 Card/feed behavior
Cards must support both binary and multi-option markets:
- Title/question.
- Option chips/buttons.
- Leading probability/arc gauge.
- Metadata: participants, comments, close date/time.
- Source/publisher label.
- Optional thumbnail/media.

### 5.2.3 Featured module
- Hero/featured carousel at top with quick predict CTA.

### 5.3 Market Detail and Predict Interaction

### 5.3.1 Detail content
- Market title and publisher.
- Option probability list.
- Probability history chart.
- Range filters (`all`, `1M`, `1W`, `1D`).
- Rules link.
- Share action.

### 5.3.2 Predict bottom sheet
- Selected option state.
- Share amount controls:
  - decrement/increment
  - quick add (`+1`, `+5`, `Max`)
- Trade constraints:
  - minimum `1` share
  - default `5` shares
  - maximum by market config (default `20` shares per trade)
- Show estimated cost in points based on current market price (include slippage warning).
- **Critical (AMM):** estimated cost must come from `POST /api/trades/quote` for the selected `shares` (LMSR cost is non-linear; do not approximate as `shares * price_points_per_share`).
- Submit CTA.
- If insufficient points (or `0` points), disable submission and show a clear message (JP example: `ポイントが不足しています`).
- Optional bonus mode entry point (UI placeholder allowed in Phase 1).

### 5.6 History tab
- Segmented states:
  - `Participating`
  - `Results`
- Empty states + CTA required.
- This tab replaces the legacy split between LIVE and Results screens.

### 5.7 My Page tab
Must include:
- Rank summary card (loading and loaded states).
- Point balance.
- Point-related action buttons (exchange is not available in Phase 1).
- Campaign pending reflection count.
- Referral promo surface.
- Settings list entries:
  - profile edit
  - SMS verification state
  - push notification state
  - invite friend
  - coupon code input
  - invite code input
  - app rating
  - support/contact
  - privacy policy
  - terms
  - account withdrawal
  - logout

## 6. Economy Model (v2)

### 6.1 Currencies
### Points
- Reward currency with seed + settlement dynamics in the point loop.
- Redeemable only after the Phase-1-to-post-Phase-1 exchange gate.
- No direct redemption/cash-out, gift-card, or item conversion paths are exposed in Phase 1.
- Liability controlled via caps.

### 6.2 Base rates and thresholds
- Exchange rate and thresholds are **TBD** until redemption is introduced (post-Phase 1).
- Any JPY equivalence is non-binding until a redemption policy is approved.

### 6.3 Caps
- Redemption-related caps apply only once exchange is introduced (post-Phase 1).
- User daily points mint cap: `5,000`.
- User monthly points mint cap: `100,000`.
- Platform daily points mint cap: `5,000,000`.
- Exchange cooldown: `1` exchange per `24h`.
- Exchange monthly cap: `3` exchanges per user.
- KYC-lite trigger: when monthly exchange value reaches `>= JPY 2,000` at the then-current exchange rate/policy.

### 6.4 Expiration policy
- Points expire `12 months` after earning.
- Expiration accounting is lot-based (`point_lots` model).

### 6.5 Phase 1 reward policy simplification
To reduce complexity and align with screenshot evidence:
- Phase 1 uses **AMM market price**: users buy/sell **shares** in an option using points.
- Points are debited immediately on **buy** and credited immediately on **sell**.
- Users receive an initial grant of about `500` points at onboarding (once per account), then point balances change based on trading and settlement.
- Point balance cannot go below `0` (insufficient balance blocks placement).
- No Earn tab / mission faucet exists in Phase 1. If a user reaches `0` points with no pending predictions, they cannot place new predictions until a replenishment policy is introduced (or via admin balance adjustment).
- Reward-choice timers/auto-claim logic are deferred.

### 6.6 Point exchange rollout (post-Phase 1)
- Point redemption/cash-out/exchange is intentionally unavailable in Phase 1.
- A later phase may introduce conversion once product, compliance, and support readiness are approved.

## 7. Market, Pricing, and Settlement Model (Multi-option, AMM)

### 7.1 Market types
- `BINARY` (2 options)
- `MULTI_OPTION` (3+ options)

Both share the same AMM pricing and settlement mechanics.

Phase 1 constraint:
- Options per market: `2`–`10`.

### 7.2 Core entities

```ts
interface Market {
  id: string;
  title: string;
  description: string;
  category: string;
  status: 'draft' | 'open' | 'betting_closed' | 'resolved' | 'voided' | 'suspended';
  close_at: string; // UTC ISO
  resolution_date: string; // UTC ISO
  resolution_source: string;
  resolution_criteria: string;
  pricing_model: 'AMM_LMSR';
  b_points: number; // default 500
  payout_points_per_share: 100;
  featured: boolean;
  created_at: string;
  updated_at: string;
}

interface MarketOption {
  id: string;
  market_id: string;
  label: string; // e.g., 'Japan', 'USA', 'Draw'
  display_order: number;
  q_points: number; // outstanding in payout-points units
  is_winner: boolean | null;
}

interface Trade {
  id: string;
  user_id: string;
  market_id: string;
  option_id: string;
  side: 'buy' | 'sell';
  shares: number;
  cost_points: number | null;
  proceeds_points: number | null;
  created_at: string;
}
```

### 7.3 Pricing algorithm (LMSR AMM)
Let `q_points[i]` be outstanding for option `i` (in payout-points units) and `b_points` the liquidity parameter.

```ts
const p_i = exp(q_points[i] / b_points) / sum_j exp(q_points[j] / b_points);
const price_points_per_share_i = 100 * p_i;
```

### 7.4 Settlement
- Shares pay a fixed payout:
  - winning option: `100 points per share`
  - losing options: `0`
- Positions are snapshotted at close for deterministic settlement and correction.

### 7.5 Lifecycle
- Admin creation flow: `draft -> open` (publish).
- `open -> betting_closed -> resolved`
- Admin paths: `open -> suspended`, `open|betting_closed|suspended -> voided`
- `close_at < resolution_date` enforced.
- If a market is `voided`, positions are closed and a neutral void payout is applied: `void_payout_points = floor((shares_at_close * 100) / option_count)`; void payouts do NOT count as "points earned" for ranking.

## 8. Ads and Monetization (v2)

### 8.1 In Phase 1
- Ad placements in feed/footer may be static or provider-agnostic.

### 8.2 Deferred from Phase 1
- Ad-watch free prediction entries with phantom stake + payout budget factor.
- Full interstitial cadence optimization and advanced mediation.

## 9. Referral, Coupon, and Invite

### 9.1 Phase 1 in scope
- Basic invite code generation and storage.
- Invite code input in onboarding/settings.
- Referral promo UI surfaces.

### 9.2 Deferred
- Advanced referral fraud controls and edge campaign variants.
- Complex coupon program lifecycle.

## 10. Notifications

### 10.1 Phase 1
- Basic push token registration.
- Basic push delivery is in scope using Expo push integration for iOS/Android.
- Core in-app/push events:
  - market resolved
  - account/security notices

### 10.2 Deferred
- Full per-event preference matrix beyond core Phase 1 events.
- Long-tail campaign and nudge automations.

## 11. Leaderboard and Ranking

### 11.1 Phase 1
- Rank summary card in My Page.
- Ranking metric is **total points earned** in the selected timeframe.
- Timeframes: daily / weekly / monthly.
- Definition: `points_earned = sum(max(market_net_points, 0))` over the timeframe, where `market_net_points = (sell_proceeds + settlement_payout + void_payout) - buy_cost` (initial `500` points and admin adjustments do not count as earned).

### 11.2 Deferred
- Automated leaderboard reward distribution jobs.

## 12. Admin Surface (Phase 1 minimum)

### 12.1 Required admin capabilities
- Create/edit markets.
- Manage multi-option choices.
- Close/resolve/void/suspend markets.
- Basic user search and balance adjustment.

### 12.2 Deferred admin capabilities
- Deep audit explorer workflows.
- Full campaign management suite.
- Advanced exchange operations and correction analytics tooling.

## 13. API Surface (Phase 1)

Representative endpoints (contract-level):

### Auth
- `POST /api/auth/social` (google/apple)
- `POST /api/auth/refresh`
- `POST /api/auth/logout`
- `POST /api/onboarding/complete` (profile completion + initial grant attempt)

### Markets
- `GET /api/markets` (category, sort, cursor)
- `GET /api/markets/:id`
- `GET /api/markets/:id/history` (probability chart data)
- `POST /api/trades/quote` (option_id + side + shares)
- `POST /api/trades` (option_id + side + shares + slippage guard)

### History
- `GET /api/positions/participating`
- `GET /api/positions/results`

### Profile
- `GET /api/users/me`
- `PUT /api/users/me/profile`
- `POST /api/users/me/avatar`
- `GET /api/referral/code`
- `POST /api/referral/apply`

### Notifications
- `POST /api/notifications/push-token`
- `GET /api/notifications`

### Admin
- `POST /api/admin/markets`
- `PUT /api/admin/markets/:id`
- `POST /api/admin/markets/:id/resolve`
- `POST /api/admin/markets/:id/void`
- `POST /api/admin/markets/:id/correct`
- `GET /api/admin/candidates`
- `POST /api/admin/candidates/:id/start-review`
- `POST /api/admin/candidates/:id/approve`
- `POST /api/admin/candidates/:id/reject`
- `POST /api/admin/candidates/:id/convert`
- `POST /api/admin/event-sources/:id/enable`
- `POST /api/admin/event-sources/:id/disable`

### Phone verification
- `POST /api/phone/start`
- `POST /api/phone/confirm`

## 14. Data Model Baseline (Phase 1)

1. Use `market_options` to support both binary and multi-option predictions.
2. Prediction references selected `option_id`.
3. Keep ledger/idempotency/audit patterns from `/Users/tank/Code/mirai-yosoku/docs/product/spec/economy-and-settlement.md`.
4. Keep UTC/JST handling, reset policies, and accounting guards from this spec and `/Users/tank/Code/mirai-yosoku/docs/architecture/phase1-reliability-event-sourcing-plan.md`.
5. Keep point-lot expiration architecture (implementation may activate post-Phase 1 if needed).

## 15. Phase Plan (Approved)

### 15.1 Phase 1: 1-month AI-only ship (in scope)
- Mobile-first UX for 3 canonical tabs.
- Primary user client delivery target is mobile app in Phase 1.
- Mobile framework: Expo React Native.
- Social auth (Google/Apple) and onboarding profile flow.
- Enforced age gate during onboarding (`>= 18`) and phone verification gate for trade execution.
- Home discovery feed with category tabs, chips, and card variants.
- Market detail with chart + predict bottom sheet.
- AMM market-price trading (buy/sell shares) and multi-option settlement to points.
- History segmented views.
- My Page balances/settings/invite basics.
- Minimal admin for market operations.
- In-scope conversion behavior is intentionally capped: initial point distribution and prediction-based point changes only.

### 15.2 Explicitly out of scope in Phase 1
1. Real gift-card provider integrations (Giftee/Eraberu Pay), retry/refund ops.
2. Any user-facing money/item redemption in Phase 1.
3. Ad-watch prediction overlay settlement complexity (`ad_payout_budget_points`, pro-rata factor).
4. Earn tab features: missions, game, recommend, offerwall tracking, and callback reconciliation.
5. Quiz Create tab and UGC quiz publishing backend.
6. Full comments/social/reporting moderation stack.
7. Full leaderboard periods + payout distribution jobs.
8. LINE auth and email/password + verification stack.
9. SSE/WebSocket realtime infrastructure (use polling).
10. Advanced admin tooling (audit explorer, campaign analytics, correction analytics suites).
11. Complex coupon/referral edge programs.
12. User web app delivery (kept as a secondary phase after mobile Phase 1).

### 15.3 Phase 2 candidate expansions
- Secondary web user app track for core-flow parity with mobile.
- Real gift-card exchanges and exchange history details.
- Ad-watch prediction entries with liability budgets.
- Full leaderboard and comments/social layers.
- Exchange of points into non-cash rewards/items after staged launch gates (timing defined at rollout readiness).

## 16. Non-functional Requirements (Phase 1)

1. Mobile-first performance target for core screens: interactive under 2 seconds on typical 4G.
2. Trade execution and settlement must be atomic and idempotent.
3. All state-changing APIs require auth + rate limits.
4. Audit trail required for admin market resolution and balance adjustments.
5. Feature flags required for deferred features and staged rollout.
6. Initial point grant must be enforced once per account, and device-to-user associations must be retained for fraud detection and support workflows.
7. Device-to-user association retention: retain `device_id_hash -> user_id` mapping for `24 months` after last activity, then purge.
8. Mobile release workflow uses Expo/EAS environments (`development`, `staging`, `production`) with controlled OTA rollout.
9. Analytics events must include stable names and required context (`event_id`, `session_id`, `screen_id`, UTC timestamp, auth state, and user_id when available).

## 17. Acceptance Criteria

v2 is considered satisfied for Phase 1 when:
1. All three canonical tabs match the defined structure and major interactions.
2. Multi-option prediction markets are fully functional end-to-end.
3. Onboarding/social auth flow works with required age gate (`>= 18`), phone verification gate for trade execution, and optional invite code path.
4. History segmented states replace separate LIVE/Results UX.
5. Out-of-scope systems in Section 15.2 are not required for launch readiness.
6. In Phase 1, users can only gain/lose points through prediction mechanics and cannot redeem points for money or physical goods.
7. When a user has `0` points, trade execution is blocked with a clear empty-state explanation.
8. Phase 1 mobile app follows locked client architecture decisions (Expo managed workflow, router/navigation contract, secure token storage, polling updates).
9. Analytics coverage exists for all Phase 1 mobile screen views and user actions with required event fields and QA verification.

## 18. Implementation Notes for AI-only Delivery

1. Keep contracts narrow and deterministic (small API surfaces per screen flow).
2. Prefer vertical slices (screen + API + storage) over broad horizontal builds.
3. Gate deferred features behind flags and explicit `NOT_IN_PHASE_1` markers.
4. Favor generated test fixtures and contract tests for settlement and onboarding logic.
