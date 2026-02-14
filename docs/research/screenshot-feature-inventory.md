# Screenshot Feature Inventory (De-duplicated)

## Scope and Method
- Source set: `57` files in `/Users/tank/Code/mirai-yosoku/screenshots`.
- Exact duplicates: `0` (SHA-256 check).
- Language: English descriptions; original UI labels are Japanese.
- Exclusion rule used: OS/system dialogs are not treated as product features unless they affect app execution flow.

## Coverage Groups (De-duplication)

| Group | Files | Notes |
|---|---|---|
| Onboarding | `Onboarding1-24` | Full auth + profile setup + registration bonus sequence. |
| Home Top | `Home-Top1-8` | Same feed shell, different scroll positions/content. |
| Home Daily | `Home-Daily1` | Daily category with secondary chips. |
| Home Trend | `Home-トレンド1-4` | Same category template, different cards/positions. |
| Home WBC | `Home-WBC1-4` | List + market detail + prediction bottom sheet states. |
| Home Basketball | `Home-バスケ1` | Sports category variant. |
| Home Winter Olympics | `Home-冬季オリンピック1` | Sports category variant. |
| Earn / Mission | `Tab-ためる-ミッション1` | Daily mission list + claim CTAs. |
| Earn / Game | `Tab-ためる-ゲーム1` | Game/offer style earn page. |
| Earn / Recommend | `Tab-ためる-おすすめ1-4` | Offerwall list + modal flows. |
| Quiz Create | `Tab-クイズ作成1` | User quiz creation entry screen. |
| History | `Tab-履歴1` | Empty state for participation/results. |
| My Page | `Tab-マイページ1-5` | Wallet, rank card, settings, referral surfaces. |

## Extracted Features and Specs

### 1) App Shell and Navigation
- Bottom tab bar has 5 tabs: Home, Earn (`ためる`), Quiz Create, History, My Page.
- Top wallet chips show Points (`P`) and Coins (`C`) balances on most main screens.
- Global top-right actions appear repeatedly: help (`?`), notifications bell, search icon.
- Evidence: `Home-Top1`, `Tab-ためる-ミッション1`, `Tab-履歴1`, `Tab-マイページ1`.

### 2) Authentication and Onboarding
- Login entry presents Google + Apple sign-in and a separate new-registration link.
- Profile setup flow uses step dots and includes:
  - Nickname input + avatar upload/change.
  - Gender selection (male/female/no answer) with skip path.
  - Birthdate input with date picker and privacy note.
  - Invite code input plus QR scan action.
  - Tracking permission pre-prompt.
  - Push notification pre-prompt.
  - Optional phone number registration (can skip; says configurable later in My Page).
- Registration shows multi-step progress/loading screens, then a claim-bonus sequence.
- Welcome bonus shown explicitly as `500` coins.
- Evidence: `Onboarding2`, `Onboarding6`, `Onboarding9`, `Onboarding10-16`, `Onboarding17-24`.

### 3) Home Discovery Experience
- Horizontal top category tabs (example: TOP, Daily, Soccer, Trend, Winter Olympics, Basketball, WBC).
- Secondary chip row under category (example: All, topic chips) plus sort dropdown (`おすすめ`).
- Featured hero carousel card with image, current split bar, stats, and CTA (`予想する`).
- Feed cards support:
  - Binary options (`Yes/No`) and multi-option outcomes (3-4+ options visible).
  - Right-side arc gauge with percentage + leading option label.
  - Metadata row: participant count, comment count, end date/time.
  - Source/publisher tag on each card.
- Persistent bottom ad banners are visible across multiple feed states.
- Evidence: `Home-Top1-8`, `Home-Daily1`, `Home-トレンド1-4`, `Home-バスケ1`, `Home-冬季オリンピック1`.

### 4) Market Detail and Prediction Entry
- Detail page (WBC sample) includes:
  - Multi-outcome percentages list.
  - Multi-line probability history chart with time-window toggles (`all/1M/1W/1D`).
  - Rules link and share action.
  - Collapsible/closable graph behavior.
- Prediction entry uses a bottom sheet with:
  - Selected option marker.
  - Coin amount stepper (`-` / `+`) and quick increment buttons (`+10`, `+100`, `Max`).
  - Submit button and bonus mode link.
- Evidence: `Home-WBC2`, `Home-WBC3`, `Home-WBC4`.

### 5) Earn Tab (`ためる`)
- Section tabs: Mission, Game, Recommend.
- Mission view shows daily claim items with explicit coin rewards and CTA buttons.
- Game view includes promotional offer cards and mode switch for points vs coins earning.
- Recommend view behaves like an offerwall:
  - Service list with coin rewards.
  - Modal for offer selection/recommendation.
  - Download CTA for offer app.
- Evidence: `Tab-ためる-ミッション1`, `Tab-ためる-ゲーム1`, `Tab-ためる-おすすめ1-4`.

### 6) Quiz Create
- Dedicated tab for creating user quizzes.
- Includes warning/notice text that implies moderation/review before publication.
- Primary CTA to create a quiz.
- Evidence: `Tab-クイズ作成1`.

### 7) History / Results
- Two-state segmented control: participation and results.
- Empty state with CTA to challenge future quizzes.
- Evidence: `Tab-履歴1`.

### 8) My Page / Account
- Rank card area (loading + loaded states) with user avatar and rank-related metrics.
- Quick actions: view global ranking and share own ranking.
- Asset rows for coins and points with dedicated action buttons (earn/exchange).
- Campaign pending reflection counter.
- Referral promo banner with explicit `400pt` messaging.
- Account/settings list includes:
  - Profile edit.
  - SMS verification state.
  - Push notification permission state.
  - Friend invite entry.
  - Coupon code input.
  - Invite code input.
  - App rating, contact, privacy policy, terms, account withdrawal, logout.
- Evidence: `Tab-マイページ1-5`.

## Near-Duplicate Evidence Sets
- `Onboarding10` + `Onboarding11`: same birthdate step (collapsed/expanded picker).
- `Onboarding17-21`: same registration progress screen at different percentages.
- `Home-Top1-8`: same layout and component family, different scroll offsets/content.
- `Home-トレンド1-4`: same trend layout and component family.
- `Home-WBC2-4`: same market detail with bottom sheet state changes.
- `Tab-ためる-おすすめ1-4`: same offerwall flow with modal/list variants.
- `Tab-マイページ1-5`: same profile/settings flow at different scroll depths.
