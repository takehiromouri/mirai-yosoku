# Diff: Screenshot-Derived Product vs Legacy Baseline Spec (Removed)

> Historical research artifact. Canonical decisions are now locked in `/Users/tank/Code/mirai-yosoku/product-spec-v2.md` and `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md`.
> Use this file for context only, not as implementation policy.

## Comparison Rules
- Baseline app behavior/UI = screenshot set in `/Users/tank/Code/mirai-yosoku/screenshots`.
- Baseline written spec = legacy `product-spec.md` (removed from repository).
- OS/system dialogs are excluded unless they change required product flow.

## A) Present in Screenshots, Missing or Under-specified in Legacy Baseline

| ID | Diff | Evidence | Impact |
|---|---|---|---|
| A1 | **Primary tab IA mismatch**: screenshots show `Home / Earn / Quiz Create / History / My Page`; spec defines `Home / LIVE / Mission / Results / Profile`. | `Home-Top1`, `Tab-ためる-ミッション1`, `Tab-クイズ作成1`, `Tab-履歴1` vs Spec 3.1 | High: affects routing, API contract expectations, and MVP screen set. |
| A2 | **Market type mismatch**: screenshots clearly show multi-option prediction markets; spec data model is YES/NO parimutuel only. | `Home-Top3`, `Home-WBC1`, `Home-WBC2` vs Spec 4.1/4.3/4.4 | Critical: requires different market schema, pricing logic, settlement logic. |
| A3 | **User quiz creation surface exists** with moderation warning + create CTA; spec places market creation in admin flows and treats community creation as future. | `Tab-クイズ作成1` vs Spec 7.1 and 10 Phase 4 | High: product capability conflict (UGC now vs later). |
| A4 | **Onboarding flow differs materially**: screenshot flow is profile-first social onboarding with optional skips; spec flow is tutorial + email/password + verification-centric. | `Onboarding6-16` vs Spec 3.10 | High: auth/profile data model and launch UX conflict. |
| A5 | **Invite code QR scanning** is present; spec mentions optional invite input but no QR scan path. | `Onboarding12` | Medium: extra scanner UX + parsing requirement. |
| A6 | **Home uses icon actions + two-tier chips** (category row + topic chips + sort dropdown), while spec describes search bar + generic filters. | `Home-Daily1`, `Home-トレンド1` vs Spec 3.2 | Medium: component/layout mismatch. |
| A7 | **Prediction cards carry metadata beyond spec detail** (comment count and source/publisher tag are prominent). | `Home-Top4`, `Home-Top6`, `Home-トレンド3` | Medium: card schema + API payload shape mismatch. |
| A8 | **Market detail interaction model is richer** than spec text: graph range toggles, graph collapse action, share/rules actions, bottom-sheet stepper + quick increments. | `Home-WBC2-4` vs Spec 3.3 | Medium: interaction design and component requirements under-specified. |
| A9 | **Earn tab includes offerwall/recommendation download flows** and points/coin earn mode switch, not only mission-based earners. | `Tab-ためる-ゲーム1`, `Tab-ためる-おすすめ1-4` vs Spec 3.6 | High: third-party partner/offers integration footprint increases. |
| A10 | **My Page includes explicit coupon-code and invite-code settings entries** not described in profile settings spec. | `Tab-マイページ5` | Medium: missing settings actions and backend endpoints. |
| A11 | **Profile rank card UX details** (rank metrics, global ranking CTA, share CTA) are explicit in screenshots but not specified as a concrete screen block. | `Tab-マイページ2` | Medium: leaderboard entry points and share semantics are under-specified. |
| A12 | **Ad surface pattern differs from spec wording**: persistent bottom banners and embedded ad units are visible in multiple tabs, beyond documented placement cadence. | `Home-Top*`, `Tab-マイページ3`, `Tab-履歴1` vs Spec 6.2 | Medium: monetization UX and frequency strategy mismatch. |

## B) Present in Legacy Baseline, Not Evidenced in Screenshots

| ID | Spec Item Not Evidenced | Spec Reference | Impact |
|---|---|---|---|
| B1 | Dedicated **LIVE** tab with active-position tracking and sorting. | 3.1, 3.5 | High: either missing screenshots or wrong IA target. |
| B2 | **Results reward-choice flow** (Points vs Coins selection, 72h auto-default). | 3.7, 4.5 | High: core economy decision UX not shown. |
| B3 | Full **gift-card exchange flow** (provider selection, denomination, code retrieval). | 3.8, 6.4 | High: redemption UX absent in captures. |
| B4 | **Comment threads/likes/reports** on market detail. | 3.3, 5.1 | Medium: social scope may be over-described vs UI baseline. |
| B5 | Full **leaderboard screen** (weekly/monthly/all-time + ranked list). | 3.9 | Medium: only rank entry points are visible, not full leaderboard UI. |
| B6 | **Email/password + LINE + email verification** onboarding path. | 3.10 | High: conflicts with screenshot-first auth experience. |
| B7 | **Tutorial carousel (4 screens)** before signup. | 3.10 | Medium: not visible in onboarding captures. |
| B8 | Detailed **mission matrix** (weekly/one-time/campaign progress, streak, expiry rules). | 3.6 | Medium: screenshots show a narrower daily-centric view. |
| B9 | **Voided/won/lost results filters** and earnings summary widgets. | 3.7 | Medium: not visible in captured history state. |
| B10 | Most **admin surfaces and operational dashboards**. | 7.x | Low for UI clone; high for full platform execution. |
| B11 | **SSE/WebSocket behavior** and advanced non-functional controls (security/monitoring/rate controls) are not UI-evident. | 8.x, 9.x | Low for UI parity; high for production architecture. |

## Must Align Now (Before Implementation Starts)
1. Choose canonical tab architecture (`LIVE` vs `Quiz Create`, `Mission` vs `Earn`).
2. Decide market model for phase 1: YES/NO only or true multi-option.
3. Lock onboarding/auth source of truth (social-only profile flow vs full email-verified flow).
4. Decide whether offerwall/recommendation flows are in initial MVP.
5. Decide whether user quiz creation is real functionality or UI placeholder in phase 1.

## Can Defer (Without Blocking a Screenshot-Faithful Phase 1)
1. Full gift-card provider integrations and advanced exchange operations.
2. Full comment moderation and social graph behaviors.
3. Advanced leaderboard reward mechanics.
4. Real-time SSE/WebSocket; polling can cover initial interactive needs.
5. Full campaign system and deep analytics dashboarding.

## Recommended Scope-Out for a 1-Month AI-Only Initial Phase

1. Scope out **real redemption integrations** (Giftee/Eraberu Pay ops, retry/refund workflows); keep point accrual and a mock exchange ledger state.
2. Scope out **ad-watch prediction overlay settlement complexity** (budget factor/pro-rata) and keep only simple mission-based coin rewards first.
3. Scope out **offerwall partner integrations** and retain static/reviewable placeholder cards until partner contracts and callbacks are stable.
4. Scope out **full social/comments/reports** and keep read-only market feed + prediction interactions.
5. Scope out **full leaderboard periods/reward distribution jobs**; keep rank summary card only.
6. Scope out **LINE + email/password + verification stack**; ship with one or two social providers (Google/Apple) matching screenshots.
7. Scope out **user-generated quiz publishing backend**; keep the create screen as waitlist/submission capture unless moderation workflow is ready.
8. Scope out **SSE/WebSocket real-time infra** and use timed polling for probabilities/history in month 1.
9. Scope out **advanced admin tooling** (re-resolve, audit explorer, campaign analytics) to minimal market CRUD + manual resolution.
10. Scope out **coupon/referral edge programs** beyond a basic invite code path.
