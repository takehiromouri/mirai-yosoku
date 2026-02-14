# MIRAIMA Clone - Comprehensive Product Specification

> ⚠️ **Legacy document (not Phase 1 authoritative):** This file contains older parimutuel/coins/refund/redemption designs that conflict with the Phase 1 AMM (LMSR) spec. For Phase 1 implementation, use `/Users/tank/Code/mirai-yosoku/product-spec-v2.md` and `/Users/tank/Code/mirai-yosoku/docs/product/spec/README.md` instead.

**Purpose:** End-to-end copy of MIRAIMA (miraima.app) — a Japanese prediction market platform where users predict future events and earn redeemable points. This spec is designed to be handed to an AI coding agent (Codex 5.3 / Claude) for full implementation as a web + mobile app with a scalable backend.

**Reference products:** MIRAIMA (miraima.app), Kalshi (kalshi.com)

**Timezone standard:** All server timestamps in UTC. All user-facing times displayed in JST (Asia/Tokyo). Daily resets at 00:00 JST (15:00 UTC previous day).

**Revision notes (2026-02-12):**
- Redemption threshold standardized to **50,000 points = ¥500**.
- Settlement model standardized to store `base_coin_payout` first, then convert on reward claim.
- Ad-watch overlay payout now has explicit per-market liability controls (`ad_payout_budget_points`, pro-rata factor).
- Points expiry upgraded to lot-based accounting (`point_lots`) with scheduled expiration jobs.
- SSE auth upgraded from JWT-in-URL to short-lived opaque SSE session tokens.

---

## 1. Product Overview

### 1.1 What It Is
A free-to-use prediction market platform where users:
1. Earn virtual coins through app engagement (watching ads, completing missions, daily login)
2. Wager coins on YES/NO predictions about real-world events
3. Earn redeemable points when predictions are correct
4. Exchange points for gift cards (Amazon, PayPay, Rakuten, etc.)

### 1.2 Key Differentiator from Kalshi
- **No real money deposits** — users never pay to play (avoids gambling regulations)
- **Points-based economy** — dual currency (Coins + Points) instead of USD
- **Ad-supported** — revenue comes from video ads and brand sponsorships, not trading fees
- **Gamified** — missions, daily login bonuses, referral codes, leaderboards
- **Japanese market** — localized content, JP point ecosystems (d-Point, T-Point, Ponta, Rakuten)

### 1.3 Legal Model
MIRAIMA's legal compliance (verified by top JP law firms):
- Users **cannot deposit real money** — this is the critical distinction from gambling
- Coins (wagering currency) have **no monetary value** and cannot be cashed out
- Points (reward currency) can be exchanged for gift cards but are earned, not purchased
- Compliant with: Japanese Penal Code (gambling law), Advertising Standards Law, Money Settlement Act, Unfair Competition Prevention Act

---

## 2. Currency System (Dual Currency Model)

### 2.1 Coins (コイン)
- **Purpose:** Wagering currency used to participate in predictions
- **Earning methods:**
  - Daily login bonus (10 coins)
  - Watching rewarded video ads (10 coins per ad, 15-30 sec each)
  - Completing missions/tasks
  - Referral bonuses (100 coins per successful referral)
  - Choosing coins as prediction reward (instead of points)
- **Exchange rate:** 1 coin ≈ ¥0.1 equivalent (but NOT redeemable for cash)
- **Cannot be:** Purchased with real money, withdrawn, or transferred between users
- **Expiration:** Coins do not expire
- **Negative balance:** Not permitted. All wager transactions must check `coins_balance >= wager_amount` before debit.

### 2.2 Points (ポイント)
- **Purpose:** Redeemable reward currency
- **Earning methods:**
  - Correct predictions (primary method — see Section 2.4 for exact payout formula)
  - Campaign bonuses (e.g., election voting proof)
  - Referral bonuses (400 points for new user via invite code)
  - Consolation awards (1 point per incorrect prediction — flat, regardless of wager size)
- **Exchange rate:** 1 point = ¥0.01 (50,000 points = ¥500 gift card)
- **Redemption options:**
  - Amazon Gift Card
  - PayPay Points
  - d-Point
  - T-Point
  - Ponta Points
  - Rakuten Points
  - Via "Eraberu Pay" or "Giftee Box Select" platforms (see Section 6.4 for integration spec)
- **Expiration:** Points expire 12 months after earning. Expiry is tracked per earning lot, processed by scheduled jobs, and also enforced at exchange time as a defense-in-depth check.
- **Daily minting cap:** Maximum 5,000 points earned per user per day (across all sources). Prevents unbounded redemption liability.
- **Negative balance:** Not permitted.

### 2.3 Currency Flow
```
[User Engagement] → Coins (via ads, missions, login)
     ↓
[Wager on Prediction] → Coins debited from balance
     ↓
[Market Resolves]
  → Correct: User receives reward (Points OR Coins — user chooses within 72h, default: Points)
  → Incorrect: User receives 1 consolation point (flat)
  → Voided: Wagered coins refunded in full
     ↓
[Points Accumulation] → Gift Card Redemption (minimum 50,000 pts = ¥500)
```

### 2.4 Payout Formulas (Exact)

**Parimutuel pool payout (in coins):**
```
total_pool = yes_coins_total + no_coins_total
house_cut = floor(total_pool * 0.05)          // 5% platform fee retained as coins (covers consolation + ops)
net_pool = total_pool - house_cut

user_coin_payout = floor((user_coins_wagered / winning_side_coins_total) * net_pool)
```

**Conversion to points (if user chooses points):**
```
user_point_payout = user_coin_payout * 10     // 1 coin = 10 points (maintains ¥0.1 = 10 × ¥0.01)
```

**Conversion to coins (if user chooses coins):**
```
user_coin_reward = user_coin_payout           // Direct, no conversion needed
```

**Consolation for incorrect predictions:**
```
consolation = 1 point                         // Flat. Not per-coin-wagered. Keeps liability bounded.
```

**Ad-watch entry payout (see Section 2.5):**
```
ad_entry_coin_equivalent = 10 coins           // Fixed phantom stake
ad_entry_base_coin_payout = floor(user_coin_payout * 0.5)  // 50% of what a 10-coin wager would have earned
ad_entry_theoretical_points = ad_entry_base_coin_payout * 10
ad_entry_final_points = floor(ad_entry_theoretical_points * market_ad_payout_factor)
// market_ad_payout_factor ∈ [0,1], computed at settlement to keep total ad-watch payouts within market budget
// Always paid as points (no coin option for ad entries)
```

**Rounding:** All payouts use `floor()`. Remainder coins from rounding are retained by the platform (added to house_cut pool).

**Division by zero protection:** If winning_side_coins_total == 0 (everyone bet wrong), all wagers are refunded as coins. Market is resolved but treated as a "sweep" — no payouts, no consolation.

### 2.5 Ad-Watch Entry (Detailed Rules)

When a user watches an ad instead of spending coins:
- **Ad verification:** Server-side callback from ad SDK (AdMob/Adjoe) required. Endpoint: `POST /api/internal/ad-callback` with signed payload. User does NOT receive credit until server confirms completion.
- **Idempotency:** Each ad completion generates a unique `ad_completion_id` from the ad SDK. The server stores this in `ad_completions` table with a UNIQUE constraint to prevent double-crediting.
- **Phantom stake:** The system creates a prediction with `entry_method = 'AD_WATCH'` and `coins_wagered = 0`. For payout calculation, it is treated as a 10-coin wager against the pool, but NO coins are actually added to the pool.
- **Pool impact:** Ad-watch entries do NOT affect market probabilities or pool sizes. They are overlay bets.
- **Payout:** 50% of what a 10-coin coin-entry would have earned, always paid as points (no coin option).
- **Liability cap:** Every market has `ad_payout_budget_points` and `ad_payout_points_distributed`. At settlement, if total theoretical ad payouts exceed remaining budget, payouts are scaled pro-rata using `market_ad_payout_factor`.
- **Budget factor formula:** `market_ad_payout_factor = min(1, remaining_ad_budget_points / total_theoretical_ad_points)`. If `total_theoretical_ad_points = 0`, factor is treated as 1.
- **Entry gating:** If remaining ad budget for a market cannot cover at least one minimum payout unit, the "Watch ad to participate" action is disabled for that market.
- **Limit:** Maximum 3 ad-watch entries per user per day (across all markets).
- **Anti-fraud:** Minimum 15-second ad view time enforced by SDK. Repeated rapid completions from same device flagged for review. Users with >20% ad completion rate flagged.

### 2.6 Point Minting Budget Controls

To prevent unbounded redemption liability:
- **Per-user daily cap:** 5,000 points/day (≈ ¥50/day max)
- **Per-user monthly cap:** 100,000 points/month (≈ ¥1,000/month max)
- **Platform daily cap:** 5,000,000 points/day total across all users. If reached, new prediction payouts are queued and settled next day.
- **Exchange cooldown:** Maximum 1 gift card exchange per user per 24 hours.
- **Exchange monthly cap:** Maximum 3 exchanges per user per month.
- **KYC-lite trigger:** Users attempting an exchange that brings monthly exchange total to >=¥2,000 are prompted for identity verification (name + phone number). Required for continued exchanges.

---

## 3. Core Features & Screens

### 3.1 Navigation Structure (Bottom Tab Bar)

| Tab | Icon | Description |
|-----|------|-------------|
| **Home** | house | Browse and discover prediction markets |
| **LIVE** | signal | View active predictions user is participating in |
| **Mission** | target | Earn coins through tasks, ads, login bonuses |
| **Results** | chart | View resolved predictions and earnings |
| **Profile** | person | Account, points balance, settings, referral |

### 3.2 Home Screen
**Purpose:** Market discovery and prediction browsing

**UI Elements:**
- **Category tabs** at top (horizontal scroll):
  - All / Hot / Politics / Economics / Sports / Entertainment / Technology / Weather / Culture
- **Prediction cards** in vertical scroll feed (cursor-based pagination, 20 per page):
  - Each card displays:
    - Market title/question (e.g., "Will the Nikkei 225 close above 40,000 on Feb 14?")
    - Category tag
    - Current YES/NO probability (visualized as percentage bar)
    - Number of participants
    - Time remaining until betting closes (not resolution — see close_at)
    - Coin cost to participate (minimum wager)
    - Thumbnail image (related to the topic)
    - Status badge: OPEN (green), CLOSING SOON (amber, <2h), CLOSED (gray)
- **Featured/promoted markets** at top (carousel/banner)
- **Search bar** at top (full-text search on market title + description)
- **Sort/filter options:** Trending, New, Closing Soon, Most Participants
- **Native ad cards** inserted every 8th position in feed

### 3.3 Prediction Detail Screen
**Purpose:** View market details and place prediction

**UI Elements:**
- **Market question** (prominent, large text)
- **Category and tags**
- **Status badge** with countdown: "Betting closes in 2h 34m" or "Resolves Feb 15 18:00"
- **Current probability visualization:**
  - YES/NO bar chart showing aggregate predictions
  - Percentage split (e.g., YES 65% / NO 35%)
  - Total participants count
  - Total coins wagered
- **Probability history chart** (line graph showing probability over time, data from `market_probability_snapshots` table)
- **Prediction action area** (only shown when market status = OPEN):
  - YES button (green) / NO button (red)
  - Coin amount slider or input (min: 10, max: market-specific, default: 50)
  - "Watch ad to participate free" button (grayed out if daily ad limit reached)
  - Expected payout display: "If correct: ~X points or ~Y coins"
  - Estimated payout updates dynamically as user adjusts wager amount
- **Prediction action area** (when market status = CLOSED or BETTING_CLOSED):
  - "Betting is closed" message
  - If user has position: show their prediction and expected payout
- **Comment section:**
  - Threaded comments from other users
  - Like/upvote on comments
  - Sort by: Newest, Most Liked, Oldest
  - Users can only see aggregate predictions (not individual users' positions) until they place their own prediction
  - After placing prediction: can see comment authors' positions
  - Cursor-based pagination, 20 comments per page
- **Market info panel:**
  - Resolution criteria (clear description of what determines YES/NO)
  - Betting close date/time (close_at)
  - Resolution date/time (resolution_date)
  - Data source for resolution
  - Market creator (admin username)
- **Related markets** (carousel at bottom, same category)

### 3.4 Prediction Placement Flow
```
1. User taps YES or NO
2. Choose wagering method:
   a. Spend X coins (slider: 10 to max_wager, step 10)
      → System checks coins_balance >= X
      → If insufficient: show "Not enough coins" + link to Mission tab
   b. Watch video ad (free entry)
      → System checks daily ad entries < 3
      → If limit reached: show "Daily ad limit reached" + offer coin entry
      → Ad plays inline (15-30 sec)
      → Server verifies completion via SDK callback
      → On success: prediction created with entry_method=AD_WATCH
3. Confirmation modal:
   - "Predict YES on [market]?"
   - "Wager: X coins" or "Free entry (ad)"
   - "Estimated payout if correct: ~Y"
   - [Confirm] [Cancel]
4. On confirm:
   - Atomic transaction: debit coins → insert prediction → update market aggregates
   - Animation: coins flying from balance into the market
5. Prediction added to LIVE tab
6. Balance updated in header
```

**Rules:**
- Maximum 10 predictions per day (resets at 00:00 JST)
- One prediction per user per market (UNIQUE constraint)
- Minimum wager: 10 coins
- Maximum wager: market-specific (default 1,000 coins, admin-configurable per market)
- Predictions are immutable once placed (no changing position or adding to wager)
- Wrong predictions award 1 consolation point (flat, not per-coin)

### 3.5 LIVE Screen
**Purpose:** Track active predictions

**UI Elements:**
- **Active predictions list** (cards, sorted by close_at ascending by default):
  - Market question (truncated to 2 lines)
  - User's position (YES/NO badge)
  - Amount wagered (or "Free entry")
  - Current probability for user's side
  - Time remaining until resolution
  - Estimated payout at current odds
  - Status: "Betting open" / "Betting closed — awaiting result"
- **Sort by:** Closing Soon, Highest Stake, Most Recent
- **Real-time updates:** Probability changes via SSE (MVP) / WebSocket (Phase 3)
- **Quick action:** Tap to view full market detail
- **Empty state:** "No active predictions. Browse markets to get started!"

### 3.6 Mission Screen
**Purpose:** Earn coins through engagement activities

**Sections:**

#### Daily Missions (reset at 00:00 JST)
| Mission | Reward | Limit |
|---------|--------|-------|
| Daily login | 10 coins | 1/day |
| Watch video ad | 10 coins each | 3/day |
| Make 1 prediction | 5 coins | 1/day |
| Share a prediction | 5 coins | 1/day |

#### Weekly Missions (reset Monday 00:00 JST)
| Mission | Reward | Limit |
|---------|--------|-------|
| Make 5 correct predictions | 50 coins | 1/week |
| Comment on 3 markets | 15 coins | 1/week |

#### One-time Missions
| Mission | Reward |
|---------|--------|
| Complete onboarding tutorial | 50 coins |
| Set username and avatar | 20 coins |
| Invite a friend (per friend) | 100 coins |
| Verify phone number (KYC-lite) | 200 coins |

#### Special Campaigns
- Election campaigns (vote proof → lottery entry)
- Sports event tie-ins (predict World Cup results → bonus multiplier)
- Brand-sponsored missions (answer brand quiz → coins)

**UI Elements:**
- Progress bars for each mission (e.g., "2/3 ads watched")
- "Claim" buttons when mission complete (must be manually claimed)
- Auto-expire unclaimed rewards after 48h for daily missions, 7 days for weekly
- Video ad player (inline, 15-30 sec rewarded ads)
- Daily streak counter (consecutive login days)
- Coin balance prominently displayed at top

### 3.7 Results Screen
**Purpose:** View resolved predictions and earnings

**UI Elements:**
- **Resolved predictions list** (cursor-paginated, 20 per page):
  - Market question
  - Outcome (YES/NO — with green check or red X)
  - User's prediction (correct/incorrect indicator)
  - Coins wagered
  - Points/coins earned (or "1 consolation pt" if wrong)
  - Resolution date
- **Reward selection banner** (appears for unclaimed rewards):
  - "You have X unclaimed rewards! Choose Points or Coins."
  - Tapping opens reward selection for each unclaimed prediction
  - Auto-default to Points after 72 hours
- **Reward selection modal** (per prediction):
  - "Choose your reward:"
  - Option A: "X Points (≈ ¥Y)" — recommended badge
  - Option B: "Z Coins (for future predictions)"
  - [Choose Points] [Choose Coins]
- **Earnings summary:**
  - Total points earned this week/month
  - Prediction accuracy rate
  - Win/loss streak counter
- **Filter tabs:** All, Won, Lost, Voided
- **Voided market display:** Shows "Market voided — coins refunded" with refund amount

### 3.8 Profile / Account Screen
**Purpose:** Account management and point redemption

**Sections:**
- **Balance display:**
  - Coins balance (prominent, gold accent)
  - Points balance (prominent)
  - Points-to-yen conversion: "≈ ¥X"
  - "Exchange Points" CTA button (disabled if < 50,000 points)
- **Point exchange flow** (see Section 6.4 for full operational spec):
  - Gift card type selection (grid of provider logos)
  - Amount selection (¥500, ¥1,000 denominations)
  - Confirmation screen with points to be deducted
  - Processing state: "Generating your gift card..." (typically 5-30 sec)
  - Success: Gift card code displayed + copied to clipboard
  - Code re-access: Available in Exchange History for 30 days
  - Failure: "Something went wrong. Your points have been refunded. Please try again."
- **Exchange history:**
  - List of past exchanges with status (completed, pending, failed, refunded)
  - Gift card codes (tap to reveal, copy button)
- **Stats:**
  - Total predictions made
  - Accuracy rate (%)
  - Total points earned (all time)
  - Current rank on leaderboard
- **Referral / Invite:**
  - Personal invite code (large, copyable)
  - Share button (LINE, X/Twitter, copy link)
  - Referral history: list of users who joined via code
  - Total earned from referrals
- **Settings:**
  - Notification preferences (per-type toggles)
  - Language (JP only for now)
  - Account management:
    - Change email
    - Change password
    - Link/unlink social accounts (LINE, Google, Apple)
    - Linked accounts list
  - Help / FAQ
  - Terms of Service
  - Privacy Policy
  - Contact support
  - Delete account (with confirmation, 30-day grace period)
  - Logout (all devices option)

### 3.9 Leaderboard
**Purpose:** Gamification and social proof

**UI Elements:**
- **Ranking tabs:** Weekly / Monthly / All-time
- **User cards:**
  - Rank number (1-100 displayed)
  - Username + avatar
  - Points earned (in period)
  - Accuracy rate
  - Number of predictions
- **User's own rank highlighted** (even if outside top 100, shown in fixed footer)
- **Rewards for top rankers** (displayed at top of leaderboard):
  - #1: 1,000 bonus coins
  - #2-3: 500 bonus coins
  - #4-10: 200 bonus coins
  - Distributed at period end via automated job

### 3.10 Onboarding Flow
```
1. Splash screen → App logo + tagline ("Predict the future. Earn rewards.")
2. Tutorial carousel (4 screens, swipeable, skip button):
   a. "Predict the future" — what prediction markets are
   b. "Earn coins" — missions, ads, daily login
   c. "Win points" — correct predictions earn rewards
   d. "Get gift cards" — redeem points for real value
3. Sign up:
   a. Email + password (min 8 chars, 1 uppercase, 1 number)
   b. OR social login: LINE / Google / Apple (one-tap)
   c. Enter invite code (optional — "Have an invite code?" collapsed input)
   d. Accept Terms of Service + Privacy Policy (required checkbox)
4. Email verification (6-digit code, 10-min expiry, resend after 60s cooldown)
   - Social login users skip this step (email from provider is pre-verified)
5. Set username (unique, 3-20 chars, alphanumeric + underscore)
   - Real-time availability check
6. Welcome bonus: 100 coins credited (shown with animation)
7. Redirect to Home with featured markets + tooltip: "Tap a market to make your first prediction!"
```

### 3.11 Notification System

| Trigger | Notification | Channel |
|---------|-------------|---------|
| Market resolved (user participated) | "Your prediction on [market] was [correct/incorrect]! You earned X points." | Push + In-app |
| Unclaimed reward (24h after resolve) | "You have unclaimed rewards! Choose Points or Coins before auto-selection." | Push |
| Unclaimed reward (auto-defaulting, 72h) | "Your reward for [market] was auto-converted to X points." | In-app only |
| New hot market | "Trending now: [market question]. 1,234 people are predicting." | Push (if opted in) |
| Market closing soon (user hasn't predicted) | "Last chance! [market] closes in 1 hour." | Push (if opted in) |
| Daily login available | "Your daily coins are waiting! Log in to claim." | Push (if opted in, max 1/day) |
| Mission complete | "Mission complete! Tap to claim your coins." | In-app |
| Points milestone | "You've reached 50,000 points! Exchange for a ¥500 gift card." | Push + In-app |
| Gift card ready | "Your Amazon ¥500 gift card is ready! Tap to view code." | Push + In-app |
| Gift card failed | "There was an issue with your gift card. Your points have been refunded." | Push + In-app |
| Referral signup | "[username] joined using your code! You earned 100 coins." | In-app |
| Campaign launch | "New campaign: [name]. Predict and earn bonus points." | Push |
| Market voided | "Market voided: [market]. Your X coins have been refunded." | Push + In-app |
| Account security | "New login from [device/location]." | Push + Email |

---

## 4. Market / Prediction System

### 4.1 Market Structure

```typescript
interface Market {
  id: string;
  title: string;                    // "Will Nikkei 225 close above 40,000?"
  description: string;              // Detailed market description
  category: MarketCategory;
  status: MarketStatus;
  resolution_criteria: string;      // "Based on closing price from Yahoo Finance JP on Feb 14"
  resolution_source: string;        // URL or description of authoritative data source
  close_at: DateTime;               // When betting stops (MUST be before resolution_date)
  resolution_date: DateTime;        // When outcome is determined
  created_at: DateTime;
  updated_at: DateTime;

  // Prediction data (denormalized, updated atomically — see Section 8.5)
  yes_count: number;                // Total YES predictions
  no_count: number;                 // Total NO predictions
  yes_coins: number;                // Total coins wagered on YES (BIGINT in DB)
  no_coins: number;                 // Total coins wagered on NO (BIGINT in DB)
  total_participants: number;

  // Derived (computed, not stored)
  yes_probability: number;          // yes_coins / (yes_coins + no_coins), or 0.5 if pool empty
  no_probability: number;           // 1 - yes_probability

  // Display
  thumbnail_url: string;
  featured: boolean;
  tags: string[];
  max_wager: number;                // Max coins per prediction (default 1000)
  min_pool: number;                 // Minimum total pool before market can resolve (default 100)
  ad_payout_budget_points: number;  // Max points distributable to ad-watch winners for this market
  ad_payout_points_distributed: number; // Running total distributed to ad-watch winners

  // Resolution
  outcome: 'YES' | 'NO' | null;    // null until resolved
  void_reason: string | null;       // Non-null if voided
  resolved_at: DateTime | null;
  resolved_by: string | null;       // Admin user ID
  created_by: string;               // Admin user ID
}

enum MarketStatus {
  OPEN = 'open',                    // Accepting predictions
  BETTING_CLOSED = 'betting_closed', // close_at passed, awaiting resolution
  RESOLVED = 'resolved',            // Outcome determined, settlements processed
  VOIDED = 'voided',               // Cancelled — all wagers refunded
  SUSPENDED = 'suspended'          // Temporarily paused (admin action, investigation)
}

enum MarketCategory {
  POLITICS = 'politics',
  ECONOMICS = 'economics',
  SPORTS = 'sports',
  ENTERTAINMENT = 'entertainment',
  TECHNOLOGY = 'technology',
  WEATHER = 'weather',
  CULTURE = 'culture'
}
```

### 4.2 Market Lifecycle

```
OPEN → BETTING_CLOSED → RESOLVED
  ↓         ↓
  → SUSPENDED (admin)
  ↓    ↓
  → VOIDED
```

**State transitions:**
| From | To | Trigger | Action |
|------|----|---------|--------|
| OPEN | BETTING_CLOSED | `close_at` reached (cron job, every 1 min) | Stop accepting new predictions. Existing predictions remain. |
| OPEN | SUSPENDED | Admin action | Stop accepting predictions. Show "Under review" badge. |
| OPEN | VOIDED | Admin action | Refund all wagered coins. Notify all participants. |
| BETTING_CLOSED | RESOLVED | Admin resolves with outcome | Settle all predictions (see Section 4.5). |
| BETTING_CLOSED | VOIDED | Admin action (event cancelled, source unavailable, ambiguous result) | Refund all wagered coins. Notify all participants. |
| SUSPENDED | OPEN | Admin action | Resume accepting predictions. |
| SUSPENDED | VOIDED | Admin action | Refund all wagered coins. |
| SUSPENDED | BETTING_CLOSED | `close_at` reached while suspended | Remains suspended. Admin must explicitly transition. |

**Close-at vs Resolution-date:**
- `close_at`: When betting stops. Typically 1-24 hours before `resolution_date`. For sports: game start time. For elections: polls close time.
- `resolution_date`: When the outcome is knowable. Admin resolves manually after this time.
- Constraint: `close_at < resolution_date` (enforced in DB and API validation)

### 4.3 Prediction Structure

```typescript
interface Prediction {
  id: string;
  user_id: string;
  market_id: string;
  position: 'YES' | 'NO';
  coins_wagered: number;            // 0 for ad-watch entries
  entry_method: 'COINS' | 'AD_WATCH';
  ad_completion_id: string | null;  // From ad SDK, for idempotency
  created_at: DateTime;

  // Resolution (all null until market resolves)
  is_correct: boolean | null;
  base_coin_payout: number | null; // Deterministic settlement amount in coin-equivalent units
  reward_type: 'POINTS' | 'COINS' | null;  // User's choice (null = unclaimed)
  reward_amount: number | null;     // Final credited amount in the selected reward currency
  reward_claimed_at: DateTime | null;
  reward_auto_claimed: boolean;     // True if 72h auto-default applied
  settled_at: DateTime | null;

  // Voided
  coins_refunded: boolean;          // True if market was voided and coins returned
}
```

### 4.4 Odds / Probability Calculation

**Parimutuel-style (pool-based) with 5% house cut:**

```typescript
function calculateProbability(market: Market): { yes: number; no: number } {
  const total = market.yes_coins + market.no_coins;
  if (total === 0) return { yes: 0.5, no: 0.5 }; // Default when empty
  return {
    yes: market.yes_coins / total,
    no: market.no_coins / total,
  };
}

function calculateBaseCoinPayout(prediction: Prediction, market: Market): number {
  const totalPool = market.yes_coins + market.no_coins;
  const houseCut = Math.floor(totalPool * 0.05);
  const netPool = totalPool - houseCut;

  const winningSideCoins = market.outcome === 'YES' ? market.yes_coins : market.no_coins;

  // Division by zero: if nobody bet on winning side, refund everyone
  if (winningSideCoins === 0) return 0; // Handled as sweep — see Section 4.5

  if (prediction.entry_method === 'AD_WATCH') {
    // Phantom 10-coin stake and 50% adjustment.
    // Returned value is coin-equivalent and later converted to points with budget factor.
    const phantomCoinPayout = Math.floor((10 / winningSideCoins) * netPool);
    return Math.floor(phantomCoinPayout * 0.5);
  }

  return Math.floor((prediction.coins_wagered / winningSideCoins) * netPool);
}
```

**Estimated payout (shown to user before betting):**
Calculated using current pool state. Displayed with "~" prefix to indicate it's an estimate. Recalculated in real-time as pool changes (via SSE/polling).

### 4.5 Market Resolution

**Normal resolution flow:**
1. `close_at` reached → market status becomes BETTING_CLOSED (automated cron, every 1 min)
2. `resolution_date` reached → market appears in admin "Pending Resolution" queue
3. Admin verifies outcome against resolution criteria and source
4. Admin sets outcome (YES or NO) → triggers settlement job (async, via BullMQ queue)
5. Settlement job processes each prediction:
   - Calculate `base_coin_payout` using `calculateBaseCoinPayout()`
   - Set `is_correct`, `base_coin_payout`, `settled_at`
   - For ad-watch entries: convert to points, apply `market_ad_payout_factor`, auto-credit points, set `reward_type = 'POINTS'`, set `reward_amount`
   - For coin entries: leave `reward_type = null` and `reward_amount = null` (user must choose within 72h)
6. Push notification sent to all participants
7. 72h timer starts for unclaimed rewards

**Reward claim conversion (coin entries):**
- User chooses `POINTS` → credit `base_coin_payout * 10` points
- User chooses `COINS` → credit `base_coin_payout` coins
- If no choice in 72h, system auto-selects `POINTS`

**Sweep resolution** (nobody bet on winning side):
- Refund all wagered coins. No payouts. No consolation. Market treated as effectively voided.

**Void resolution:**
1. Admin voids market with reason (event cancelled, source unavailable, ambiguous result, error in market creation)
2. All wagered coins refunded to users (full amount, including what would have been house cut)
3. All predictions marked with `coins_refunded = true`
4. Push notification with void reason
5. Market shows in Results tab as "Voided" with reason

**Resolution correction:**
- If admin resolves incorrectly (e.g., data source later corrected), admin can re-resolve within 24 hours:
  1. Void the current resolution (reverse all settlements — clawback credited points/coins)
  2. Re-resolve with correct outcome
  3. Re-settle all predictions
  4. Notify affected users: "Market [X] outcome was corrected. Your rewards have been updated."
- After 24 hours, resolution is final. Disputes handled manually by support.

**Resolution sources:**
- Official government data (elections, economic indicators)
- Sports league official results
- News agency confirmations (Reuters, NHK)
- Financial data providers (Yahoo Finance JP, Bloomberg)
- Weather agencies (JMA)
- Manual admin verification for subjective markets

### 4.6 Market Categories & Examples

| Category | Example Markets |
|----------|----------------|
| **Politics** | "Will LDP win majority in next election?", "Will PM approval rating exceed 50%?" |
| **Economics** | "Will Nikkei 225 close above 40,000 this week?", "Will USD/JPY exceed 155?" |
| **Sports** | "Will Shohei Ohtani hit a home run today?", "Will [team] win the J-League?" |
| **Entertainment** | "Will [movie] gross over ¥10B?", "Who will win the M-1 Grand Prix?" |
| **Technology** | "Will Apple announce a foldable iPhone in 2026?", "Will ChatGPT-5 launch before April?" |
| **Weather** | "Will Tokyo have snow this week?", "Will Yamanote Line have delays tomorrow?" |
| **Culture** | "Will [celebrity] announce marriage?", "Will Japan's birth rate drop below X?" |

### 4.7 Minimum Pool Requirement

Markets with total pool < `min_pool` (default 100 coins) at `close_at`:
- Option A (default): Market auto-voids. All coins refunded. Rationale: thin pools create extreme payouts.
- Admin can override min_pool per market (e.g., set to 0 for promotional markets).

---

## 5. Comment / Social System

### 5.1 Comments
- Threaded comments on each market (1 level of nesting: parent + replies)
- Like/upvote system (one like per user per comment)
- Report/flag: users select reason (spam, harassment, misinformation, other)
- Reports create entries in `comment_reports` table for admin review
- User can see aggregate predictions (probabilities) before placing their own
- After placing prediction: can see individual commenter's positions (YES/NO badge next to username)
- Sort: Newest (default), Most Liked
- Cursor-based pagination, 20 comments per page
- Edit own comment (within 10 minutes of posting)
- Delete own comment (soft delete — content replaced with "[deleted]")
- Max comment length: 500 characters
- Rate limit: max 10 comments per user per hour

### 5.2 Social Features
- **User profiles:** Username, avatar (upload or select from presets), stats (total predictions, accuracy, rank), public prediction history
- **Follow system:** Follow other users to see their predictions in a "Following" feed (Phase 2+)
- **Share:** Share markets via:
  - LINE (deep link with OGP preview)
  - X/Twitter (auto-generated share text + link)
  - Copy link (universal link / deep link for app)
  - OGP meta tags on market pages for rich link previews
- **Referral system:**
  - Unique 10-char invite code per user (alphanumeric, generated at registration)
  - New user enters code at registration → 400 bonus points for new user
  - Inviter receives 100 bonus coins when invitee places first prediction (not just on signup — prevents gaming)
  - Self-referral prevention: invite code cannot be applied by the same email/device
  - Max 50 successful referrals per user (prevents professional referral farming)

---

## 6. Monetization (Revenue Model)

### 6.1 Revenue Streams

| Stream | Description | Priority |
|--------|-------------|----------|
| **Rewarded video ads** | Users watch 15-30 sec ads to earn coins | Primary |
| **Interstitial ads** | Between screen transitions (limited — max 1 per 5 min) | Secondary |
| **Brand-sponsored markets** | Companies pay to create branded prediction markets | High value |
| **Data/insights** | Aggregate prediction data sold as market research | Future |
| **Campaign partnerships** | Election boards, sports leagues, media companies | Seasonal |
| **Premium tier** (future) | Ad-free, bonus coins, exclusive markets | Future |

### 6.2 Ad Integration Points
- Mission tab: Watch ad → earn 10 coins (rewarded video, max 3/day)
- Prediction entry: Watch ad → free prediction entry (rewarded video, max 3/day)
- Results screen: Interstitial after viewing 3rd result (max 1 per session)
- Home feed: Native ad cards between prediction cards (every 8th card)

### 6.3 Ad SDK Integration

**Primary SDK:** Google AdMob (rewarded video + interstitial + native)
**Secondary SDK:** Adjoe (offerwalls, rewarded)

**Server-side ad verification flow:**
```
1. Client requests ad from SDK
2. User watches ad (SDK enforces minimum view time)
3. SDK sends completion callback to our server:
   POST /api/internal/ad-callback
   Headers: X-Ad-Provider-Signature: <HMAC signature>
   Body: { ad_completion_id, user_id, ad_type, reward_type, timestamp }
4. Server verifies:
   a. HMAC signature matches (provider secret)
   b. ad_completion_id not already processed (idempotency check)
   c. user_id exists and is not banned
   d. Timestamp within acceptable window (±5 min)
5. Server credits coins/creates prediction
6. Server responds 200 OK (or 409 Conflict if duplicate)
7. Client polls GET /api/missions/progress to confirm credit
```

### 6.4 Gift Card Exchange (Operational Spec)

**Integration provider:** Giftee API (giftee.co.jp) — supports Amazon, PayPay, d-Point, T-Point, Ponta, Rakuten.

**Exchange flow:**
```
1. User taps "Exchange Points" (requires points_balance >= 50,000)
2. User selects gift card type and denomination
3. Client: POST /api/exchange
   Body: { gift_card_type: "amazon", denomination: 500 }
4. Server validates:
   a. User has sufficient points
   b. User has not exceeded daily/monthly exchange limits
   c. User has completed KYC-lite if required (>=¥2,000/month)
   d. No pending exchange for this user (also enforced by DB partial unique index)
5. Server atomically:
   a. Debits points from non-expired `point_lots` (FIFO by `expires_at`) and updates `points_balance`
   b. Creates point_exchange record (status: 'processing')
   c. Creates transaction record
6. Server enqueues gift card fulfillment job (BullMQ)
7. Fulfillment worker:
   a. Calls Giftee API to purchase gift card code
   b. On success: updates point_exchange (status: 'completed', stores encrypted code)
   c. On failure: updates point_exchange (status: 'failed'), refunds points back into `point_lots` with preserved expiry ordering, creates refund transaction
   d. On timeout (>30s): retries up to 3 times with exponential backoff
8. Push notification sent on completion or failure
9. User can view code in Exchange History (Profile tab)
```

**Gift card code storage:**
- Codes encrypted at rest using AES-256-GCM
- Encryption key stored in environment variable, not in database
- Codes accessible for 30 days after issuance, then deleted from DB
- Codes displayed in-app with "tap to reveal" + copy button

**Failure handling:**
- If Giftee API is down: exchange stays in 'processing' for up to 24h, then auto-fails with refund
- If refund fails (points credit fails): alert triggers to admin for manual resolution
- Refund logic preserves original lot-expiry ordering to avoid extending point validity unfairly.
- Admin can manually issue/retry exchanges via admin panel

**Fraud prevention:**
- New accounts cannot exchange until 7 days after registration
- Accounts with >3 failed exchanges in 30 days flagged for review
- Unusual patterns (multiple exchanges, new account, high volume) trigger admin review queue

---

## 7. Admin Panel (CMS)

### 7.1 Market Management
- **Create market:** Title, description, category, resolution criteria, resolution source, close_at, resolution_date, thumbnail, tags, max_wager, min_pool, ad_payout_budget_points, featured flag
- **Edit market:** Update details (title, description, dates, etc.) — only allowed while OPEN or SUSPENDED
- **Resolve market:** Set outcome (YES/NO), triggers async settlement
- **Void market:** Set void reason, triggers async refund of all wagers
- **Suspend market:** Temporarily pause betting (for investigation/correction)
- **Resume market:** Reopen suspended market
- **Re-resolve market:** Correct an incorrect resolution within 24h (clawback + re-settle)
- **Feature market:** Pin to homepage carousel
- **Bulk operations:** Create market series (e.g., daily weather predictions from template)
- **Pending resolution queue:** Markets past resolution_date that need admin action

### 7.2 User Management
- View all users, search by email/username/invite_code, filter by status
- View user detail: activity feed (predictions, earnings, ad views, exchanges), balance history
- Ban/suspend users (with reason, notification sent)
- Unban users
- Adjust user balances (coins/points) with required reason note (creates admin_audit_log entry)
- View referral chains (who invited whom)
- Force password reset
- Impersonate user (read-only view of their app state, for support)

### 7.3 Content Moderation
- **Comment moderation queue:** All flagged/reported comments
- View report details (reporter, reason, comment content, context)
- Actions: Dismiss report, Delete comment, Warn user, Ban user
- Manage blocked words list (auto-filter on comment creation)
- Bulk actions on reports

### 7.4 Exchange Management
- View all exchanges, filter by status (pending, processing, completed, failed)
- Manual retry for failed exchanges
- Manual issue gift card code (for support escalations)
- View exchange fraud signals (new account, high frequency, etc.)
- Refund exchange (credit points back, mark exchange as refunded)

### 7.5 Campaign Management
- Create campaigns (election, sports events, brand partnerships)
- Set campaign rules, rewards, duration
- Associate markets with campaigns
- Track campaign metrics (participation, engagement, cost)

### 7.6 Analytics Dashboard
- DAU/MAU/WAU (with charts)
- Prediction volume (daily/weekly/monthly)
- Ad revenue metrics (impressions, completions, revenue by provider)
- User acquisition funnel (signup → first prediction → first ad watch → first exchange)
- Retention cohorts (D1, D7, D14, D30)
- Popular categories / markets
- Prediction accuracy distribution
- Point minting rate vs redemption rate (critical for economics monitoring)
- Revenue per user (ARPU)
- Gift card redemption volume and cost
- Outstanding points liability (total unredeemed points × ¥0.01)

### 7.7 Admin Auth & Audit
- Separate admin authentication (not shared with user accounts)
- Admin roles: Super Admin, Market Admin, Support, Moderator
- 2FA required for all admin accounts (TOTP)
- All admin actions logged in `admin_audit_log` table:
  - Who (admin user ID), What (action type), When (timestamp), Target (user/market/exchange ID), Details (JSON payload of changes), IP address

---

## 8. Technical Architecture

### 8.1 Tech Stack

**Frontend (Web):**
- Next.js 15 (App Router)
- TypeScript
- Tailwind CSS
- React Query / TanStack Query (data fetching + caching)
- Zustand (client state management)
- Framer Motion (animations)
- PWA support (service worker, manifest, installable)
- next-intl (i18n framework — JP only initially, but structured for future EN/ZH)

**Frontend (Mobile — Phase 3):**
- React Native / Expo (iOS + Android from single codebase)
- Shared API layer and types with web
- Native ad SDKs (AdMob React Native)
- Native push notifications (FCM + APNs)

**Backend:**
- Node.js / TypeScript with Fastify (faster than Express, built-in schema validation)
- PostgreSQL 16 (primary database)
- Redis 7 (caching, rate limiting, pub/sub for real-time, session store)
- BullMQ (job queue for async processing: settlement, notifications, exchange fulfillment)
- Zod (request/response validation schemas)

**Real-time (MVP):**
- Server-Sent Events (SSE) via Fastify on the backend runtime
- Endpoint: `GET /api/sse/markets/:id` — streams probability updates
- Fallback: polling every 10 seconds if SSE not supported

**Real-time (Phase 3):**
- Dedicated WebSocket gateway on separate infrastructure (Fly.io or AWS ECS)
- Redis pub/sub for cross-instance message broadcasting
- Socket.io or ws library

**Infrastructure:**
- Vercel (web frontend)
- Railway or Render (backend API + SSE endpoints + workers)
- AWS RDS (managed PostgreSQL)
- AWS ElastiCache (managed Redis)
- AWS S3 + CloudFront (image uploads, static assets)
- Docker containers for backend services

**Third-party:**
- Google AdMob (rewarded video + interstitial + native ads)
- Adjoe SDK (secondary ad network)
- Firebase Cloud Messaging (push notifications)
- Giftee API (gift card fulfillment)
- LINE Login SDK (social auth)
- Apple Sign In / Google Sign In
- Sentry (error tracking)
- PostHog or Mixpanel (product analytics)
- Resend or SendGrid (transactional email)

### 8.2 Database Schema (Complete)

```sql
-- =====================================================
-- ENUMS
-- =====================================================
CREATE TYPE market_status AS ENUM ('open', 'betting_closed', 'resolved', 'voided', 'suspended');
CREATE TYPE market_category AS ENUM ('politics', 'economics', 'sports', 'entertainment', 'technology', 'weather', 'culture');
CREATE TYPE prediction_position AS ENUM ('yes', 'no');
CREATE TYPE entry_method AS ENUM ('coins', 'ad_watch');
CREATE TYPE reward_type AS ENUM ('points', 'coins');
CREATE TYPE currency_type AS ENUM ('coins', 'points');
CREATE TYPE exchange_status AS ENUM ('pending', 'processing', 'completed', 'failed', 'refunded');
CREATE TYPE mission_type AS ENUM ('daily', 'weekly', 'one_time', 'campaign');
CREATE TYPE notification_channel AS ENUM ('push', 'in_app', 'email');
CREATE TYPE admin_role AS ENUM ('super_admin', 'market_admin', 'support', 'moderator');

-- =====================================================
-- USERS & AUTH
-- =====================================================
CREATE TABLE users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  username VARCHAR(50) UNIQUE NOT NULL,
  password_hash VARCHAR(255),               -- Null for social-only accounts
  avatar_url TEXT,
  coins_balance BIGINT DEFAULT 0 CHECK (coins_balance >= 0),
  points_balance BIGINT DEFAULT 0 CHECK (points_balance >= 0), -- Cached projection; source of truth for expiry is point_lots
  invite_code VARCHAR(10) UNIQUE NOT NULL,
  invited_by UUID REFERENCES users(id),
  is_banned BOOLEAN DEFAULT FALSE,
  ban_reason TEXT,
  kyc_verified BOOLEAN DEFAULT FALSE,       -- KYC-lite: name + phone
  kyc_verified_at TIMESTAMPTZ,
  daily_predictions_count INTEGER DEFAULT 0,
  daily_predictions_reset_at DATE,
  daily_ad_entries_count INTEGER DEFAULT 0,
  daily_ad_entries_reset_at DATE,
  daily_points_earned BIGINT DEFAULT 0,
  daily_points_reset_at DATE,
  monthly_points_earned BIGINT DEFAULT 0,
  monthly_points_reset_at DATE,
  login_streak INTEGER DEFAULT 0,
  last_login_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE user_auth_providers (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  provider VARCHAR(20) NOT NULL,            -- email, line, google, apple
  provider_user_id VARCHAR(255) NOT NULL,   -- External ID from provider
  provider_email VARCHAR(255),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(provider, provider_user_id)
);

CREATE TABLE refresh_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) UNIQUE NOT NULL,  -- SHA-256 hash of actual token
  device_info TEXT,                          -- User-agent or device identifier
  expires_at TIMESTAMPTZ NOT NULL,
  revoked_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE email_verifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  code VARCHAR(6) NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  verified_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE password_resets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  token_hash VARCHAR(255) UNIQUE NOT NULL,
  expires_at TIMESTAMPTZ NOT NULL,
  used_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- MARKETS
-- =====================================================
CREATE TABLE markets (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(500) NOT NULL,
  description TEXT,
  category market_category NOT NULL,
  status market_status DEFAULT 'open',
  resolution_criteria TEXT NOT NULL,
  resolution_source TEXT,
  close_at TIMESTAMPTZ NOT NULL,            -- When betting stops
  resolution_date TIMESTAMPTZ NOT NULL,     -- When outcome is determined
  thumbnail_url TEXT,
  featured BOOLEAN DEFAULT FALSE,
  tags TEXT[],
  max_wager INTEGER DEFAULT 1000 CHECK (max_wager > 0),
  min_pool INTEGER DEFAULT 100 CHECK (min_pool >= 0),
  ad_payout_budget_points BIGINT DEFAULT 0 CHECK (ad_payout_budget_points >= 0),
  ad_payout_points_distributed BIGINT DEFAULT 0 CHECK (ad_payout_points_distributed >= 0),

  -- Aggregated prediction data (denormalized — see Section 8.5 for concurrency)
  yes_count INTEGER DEFAULT 0,
  no_count INTEGER DEFAULT 0,
  yes_coins BIGINT DEFAULT 0,
  no_coins BIGINT DEFAULT 0,
  total_participants INTEGER DEFAULT 0,

  -- Resolution
  outcome prediction_position,              -- null until resolved
  void_reason TEXT,
  resolved_at TIMESTAMPTZ,
  resolved_by UUID,                          -- Admin user ID (FK added after admin_users table is created)

  created_at TIMESTAMPTZ DEFAULT NOW(),
  created_by UUID NOT NULL,                 -- Admin user ID (FK added after admin_users table is created)
  updated_at TIMESTAMPTZ DEFAULT NOW(),

  CONSTRAINT close_before_resolution CHECK (close_at < resolution_date)
);

-- Probability snapshots for price chart (one row per significant change or periodic snapshot)
CREATE TABLE market_probability_snapshots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  market_id UUID NOT NULL REFERENCES markets(id) ON DELETE CASCADE,
  yes_probability NUMERIC(5,4) NOT NULL,    -- 0.0000 to 1.0000
  yes_coins BIGINT NOT NULL,
  no_coins BIGINT NOT NULL,
  total_participants INTEGER NOT NULL,
  snapshot_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- PREDICTIONS
-- =====================================================
CREATE TABLE predictions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  market_id UUID NOT NULL REFERENCES markets(id),
  position prediction_position NOT NULL,
  coins_wagered INTEGER NOT NULL CHECK (coins_wagered >= 0),
  entry_method entry_method NOT NULL,
  ad_completion_id VARCHAR(255),            -- From ad SDK, for idempotency

  -- Resolution
  is_correct BOOLEAN,
  base_coin_payout BIGINT,                   -- Deterministic settlement amount in coin-equivalent units
  reward_type reward_type,                  -- null = unclaimed
  reward_amount BIGINT,                     -- Final credited payout in selected reward currency
  reward_claimed_at TIMESTAMPTZ,
  reward_auto_claimed BOOLEAN DEFAULT FALSE,
  settled_at TIMESTAMPTZ,
  coins_refunded BOOLEAN DEFAULT FALSE,

  created_at TIMESTAMPTZ DEFAULT NOW(),

  UNIQUE(user_id, market_id)
);

-- =====================================================
-- TRANSACTIONS (audit trail)
-- =====================================================
CREATE TABLE transactions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  idempotency_key VARCHAR(255) UNIQUE,      -- Prevents double-crediting
  type VARCHAR(50) NOT NULL,                -- login_bonus, ad_watch, prediction_wager,
                                            -- prediction_win, prediction_consolation,
                                            -- prediction_refund, referral_bonus,
                                            -- mission_complete, point_exchange,
                                            -- point_exchange_refund, campaign_reward,
                                            -- leaderboard_reward, admin_adjustment,
                                            -- reward_clawback, points_expired
  currency currency_type NOT NULL,
  amount BIGINT NOT NULL,                   -- Positive = credit, negative = debit
  balance_after BIGINT NOT NULL,
  reference_id UUID,                        -- Related prediction/mission/exchange/etc.
  reference_type VARCHAR(30),               -- prediction, mission, exchange, campaign, admin
  description TEXT,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- POINT LOTS (expiration-safe points accounting)
-- =====================================================
CREATE TABLE point_lots (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id) ON DELETE CASCADE,
  source_transaction_id UUID REFERENCES transactions(id),
  points_earned BIGINT NOT NULL CHECK (points_earned > 0),
  points_remaining BIGINT NOT NULL CHECK (points_remaining >= 0),
  expires_at TIMESTAMPTZ NOT NULL,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  consumed_at TIMESTAMPTZ,
  CHECK (points_remaining <= points_earned)
);

-- =====================================================
-- AD COMPLETIONS (idempotency for ad rewards)
-- =====================================================
CREATE TABLE ad_completions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  ad_completion_id VARCHAR(255) UNIQUE NOT NULL, -- From ad SDK
  ad_provider VARCHAR(30) NOT NULL,              -- admob, adjoe
  ad_type VARCHAR(20) NOT NULL,                  -- rewarded_video, offerwall
  reward_type VARCHAR(20) NOT NULL,              -- mission_coins, prediction_entry
  reward_reference_id UUID,                       -- prediction_id or user_mission_id
  verified_at TIMESTAMPTZ DEFAULT NOW(),
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- COMMENTS & MODERATION
-- =====================================================
CREATE TABLE comments (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  market_id UUID NOT NULL REFERENCES markets(id),
  parent_id UUID REFERENCES comments(id),
  content TEXT NOT NULL CHECK (char_length(content) <= 500),
  likes_count INTEGER DEFAULT 0,
  is_deleted BOOLEAN DEFAULT FALSE,         -- Soft delete
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  edited_at TIMESTAMPTZ                     -- Non-null if edited (within 10 min window)
);

CREATE TABLE comment_likes (
  user_id UUID REFERENCES users(id),
  comment_id UUID REFERENCES comments(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (user_id, comment_id)
);

CREATE TABLE comment_reports (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  comment_id UUID NOT NULL REFERENCES comments(id),
  reporter_id UUID NOT NULL REFERENCES users(id),
  reason VARCHAR(50) NOT NULL,              -- spam, harassment, misinformation, other
  details TEXT,
  status VARCHAR(20) DEFAULT 'pending',     -- pending, reviewed, dismissed, actioned
  reviewed_by UUID,                         -- Admin user ID (FK added after admin_users table is created)
  reviewed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(comment_id, reporter_id)           -- One report per user per comment
);

-- =====================================================
-- MISSIONS
-- =====================================================
CREATE TABLE missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  description TEXT,
  type mission_type NOT NULL,
  action VARCHAR(50) NOT NULL,              -- login, watch_ad, make_prediction, share, comment, invite, set_profile, verify_phone
  target_count INTEGER DEFAULT 1,
  reward_currency currency_type NOT NULL,
  reward_amount INTEGER NOT NULL CHECK (reward_amount > 0),
  is_active BOOLEAN DEFAULT TRUE,
  campaign_id UUID,                         -- FK added after campaigns table is created
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE user_missions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  mission_id UUID NOT NULL REFERENCES missions(id),
  progress INTEGER DEFAULT 0,
  completed BOOLEAN DEFAULT FALSE,
  claimed BOOLEAN DEFAULT FALSE,
  expires_at TIMESTAMPTZ,                   -- Daily: +48h from reset. Weekly: +7d.
  reset_at TIMESTAMPTZ,
  completed_at TIMESTAMPTZ,
  claimed_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(user_id, mission_id, reset_at)     -- Allow multiple records per mission (one per period)
);

-- =====================================================
-- POINT EXCHANGES (gift card redemptions)
-- =====================================================
CREATE TABLE point_exchanges (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  points_spent BIGINT NOT NULL CHECK (points_spent > 0),
  gift_card_type VARCHAR(50) NOT NULL,
  gift_card_value INTEGER NOT NULL,         -- Yen value
  gift_card_code_encrypted TEXT,            -- AES-256-GCM encrypted
  provider_reference_id VARCHAR(255) UNIQUE, -- From Giftee API, dedup webhooks
  status exchange_status DEFAULT 'pending',
  failure_reason TEXT,
  retry_count INTEGER DEFAULT 0,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  completed_at TIMESTAMPTZ,
  expires_at TIMESTAMPTZ                    -- Code accessible until this date (30 days after completion)
);

-- =====================================================
-- CAMPAIGNS
-- =====================================================
CREATE TABLE campaigns (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  title VARCHAR(200) NOT NULL,
  description TEXT,
  type VARCHAR(30) NOT NULL,                -- election, sports, brand
  start_date TIMESTAMPTZ NOT NULL,
  end_date TIMESTAMPTZ NOT NULL,
  rules JSONB,
  rewards JSONB,
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- NOTIFICATIONS
-- =====================================================
CREATE TABLE notifications (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  type VARCHAR(50) NOT NULL,                -- market_resolved, reward_unclaimed, reward_auto_claimed,
                                            -- mission_complete, points_milestone, exchange_completed,
                                            -- exchange_failed, referral_signup, campaign_launch,
                                            -- market_voided, market_closing_soon, security_alert
  title VARCHAR(200) NOT NULL,
  body TEXT NOT NULL,
  data JSONB,                               -- Payload for deep linking (market_id, exchange_id, etc.)
  channel notification_channel NOT NULL,
  is_read BOOLEAN DEFAULT FALSE,
  read_at TIMESTAMPTZ,
  sent_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

CREATE TABLE push_tokens (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id UUID NOT NULL REFERENCES users(id),
  token TEXT NOT NULL,
  platform VARCHAR(10) NOT NULL,            -- ios, android, web
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  updated_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(platform, token)
);

CREATE TABLE notification_preferences (
  user_id UUID PRIMARY KEY REFERENCES users(id),
  market_resolved BOOLEAN DEFAULT TRUE,
  trending_markets BOOLEAN DEFAULT TRUE,
  closing_soon BOOLEAN DEFAULT TRUE,
  daily_login_reminder BOOLEAN DEFAULT TRUE,
  campaign_launches BOOLEAN DEFAULT TRUE,
  security_alerts BOOLEAN DEFAULT TRUE,     -- Cannot be disabled
  updated_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- SOCIAL
-- =====================================================
CREATE TABLE user_follows (
  follower_id UUID REFERENCES users(id),
  followed_id UUID REFERENCES users(id),
  created_at TIMESTAMPTZ DEFAULT NOW(),
  PRIMARY KEY (follower_id, followed_id),
  CHECK (follower_id != followed_id)
);

CREATE TABLE referral_redemptions (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  inviter_id UUID NOT NULL REFERENCES users(id),
  invitee_id UUID NOT NULL REFERENCES users(id),
  invitee_first_prediction_at TIMESTAMPTZ,  -- Inviter credited only after this
  inviter_credited BOOLEAN DEFAULT FALSE,
  inviter_credited_at TIMESTAMPTZ,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  UNIQUE(invitee_id)                        -- One referral per invitee
);

-- =====================================================
-- ADMIN
-- =====================================================
CREATE TABLE admin_users (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  email VARCHAR(255) UNIQUE NOT NULL,
  password_hash VARCHAR(255) NOT NULL,
  display_name VARCHAR(100) NOT NULL,
  role admin_role NOT NULL,
  totp_secret VARCHAR(255),                 -- For 2FA
  is_active BOOLEAN DEFAULT TRUE,
  created_at TIMESTAMPTZ DEFAULT NOW(),
  last_login_at TIMESTAMPTZ
);

CREATE TABLE admin_audit_log (
  id UUID PRIMARY KEY DEFAULT gen_random_uuid(),
  admin_id UUID NOT NULL REFERENCES admin_users(id),
  action VARCHAR(100) NOT NULL,             -- market_created, market_resolved, market_voided,
                                            -- user_banned, user_unbanned, balance_adjusted,
                                            -- exchange_retried, exchange_refunded,
                                            -- comment_deleted, report_reviewed
  target_type VARCHAR(30),                  -- user, market, exchange, comment, report
  target_id UUID,
  details JSONB,                            -- Full payload of what changed
  ip_address INET,
  created_at TIMESTAMPTZ DEFAULT NOW()
);

-- =====================================================
-- DEFERRED FOREIGN KEYS (for tables declared later in this script)
-- =====================================================
ALTER TABLE missions
  ADD CONSTRAINT fk_missions_campaign
  FOREIGN KEY (campaign_id) REFERENCES campaigns(id);

ALTER TABLE markets
  ADD CONSTRAINT fk_markets_created_by_admin
  FOREIGN KEY (created_by) REFERENCES admin_users(id);

ALTER TABLE markets
  ADD CONSTRAINT fk_markets_resolved_by_admin
  FOREIGN KEY (resolved_by) REFERENCES admin_users(id);

ALTER TABLE comment_reports
  ADD CONSTRAINT fk_comment_reports_reviewed_by_admin
  FOREIGN KEY (reviewed_by) REFERENCES admin_users(id);

-- =====================================================
-- INDEXES
-- =====================================================

-- Users
CREATE INDEX idx_users_email ON users(email);
CREATE INDEX idx_users_invite_code ON users(invite_code);
CREATE INDEX idx_users_created_at ON users(created_at);

-- Markets
CREATE INDEX idx_markets_status ON markets(status);
CREATE INDEX idx_markets_category_status ON markets(category, status);
CREATE INDEX idx_markets_status_close_at ON markets(status, close_at);
CREATE INDEX idx_markets_status_resolution_date ON markets(status, resolution_date);
CREATE INDEX idx_markets_featured ON markets(featured) WHERE featured = TRUE;
CREATE INDEX idx_markets_created_at ON markets(created_at);
CREATE INDEX idx_markets_tags ON markets USING GIN(tags);
CREATE INDEX idx_markets_title_search ON markets USING GIN(to_tsvector('simple', title));

-- Market probability snapshots
CREATE INDEX idx_mps_market_time ON market_probability_snapshots(market_id, snapshot_at);

-- Predictions
CREATE INDEX idx_predictions_user ON predictions(user_id);
CREATE INDEX idx_predictions_user_created ON predictions(user_id, created_at);
CREATE INDEX idx_predictions_market ON predictions(market_id);
CREATE INDEX idx_predictions_market_position ON predictions(market_id, position);
CREATE INDEX idx_predictions_unsettled ON predictions(settled_at) WHERE settled_at IS NULL;
CREATE INDEX idx_predictions_unclaimed ON predictions(reward_type) WHERE reward_type IS NULL AND settled_at IS NOT NULL;

-- Transactions
CREATE INDEX idx_transactions_user ON transactions(user_id);
CREATE INDEX idx_transactions_user_created ON transactions(user_id, created_at);
CREATE INDEX idx_transactions_idempotency ON transactions(idempotency_key) WHERE idempotency_key IS NOT NULL;

-- Point lots
CREATE INDEX idx_point_lots_user_expiry ON point_lots(user_id, expires_at);
CREATE INDEX idx_point_lots_user_remaining ON point_lots(user_id, points_remaining) WHERE points_remaining > 0;

-- Ad completions
CREATE INDEX idx_ad_completions_user ON ad_completions(user_id);

-- Comments
CREATE INDEX idx_comments_market_created ON comments(market_id, created_at);
CREATE INDEX idx_comments_parent ON comments(parent_id);
CREATE INDEX idx_comments_user ON comments(user_id);

-- Comment reports
CREATE INDEX idx_comment_reports_status ON comment_reports(status) WHERE status = 'pending';

-- Missions
CREATE INDEX idx_user_missions_user ON user_missions(user_id);
CREATE INDEX idx_user_missions_unclaimed ON user_missions(claimed) WHERE claimed = FALSE AND completed = TRUE;

-- Exchanges
CREATE INDEX idx_exchanges_user ON point_exchanges(user_id);
CREATE INDEX idx_exchanges_status ON point_exchanges(status);
CREATE INDEX idx_exchanges_provider_ref ON point_exchanges(provider_reference_id);
CREATE UNIQUE INDEX uq_point_exchanges_user_inflight
  ON point_exchanges(user_id)
  WHERE status IN ('pending', 'processing');

-- Notifications
CREATE INDEX idx_notifications_user_unread ON notifications(user_id, is_read) WHERE is_read = FALSE;
CREATE INDEX idx_notifications_user_created ON notifications(user_id, created_at);

-- Push tokens
CREATE INDEX idx_push_tokens_user ON push_tokens(user_id);

-- Auth
CREATE INDEX idx_refresh_tokens_user ON refresh_tokens(user_id);
CREATE INDEX idx_refresh_tokens_expires ON refresh_tokens(expires_at);
CREATE INDEX idx_auth_providers_user ON user_auth_providers(user_id);

-- Referrals
CREATE INDEX idx_referrals_inviter ON referral_redemptions(inviter_id);

-- Admin audit
CREATE INDEX idx_audit_admin ON admin_audit_log(admin_id);
CREATE INDEX idx_audit_target ON admin_audit_log(target_type, target_id);
CREATE INDEX idx_audit_created ON admin_audit_log(created_at);
```

### 8.3 API Endpoints

```
# =====================================================
# AUTH
# =====================================================
POST   /api/auth/register          # Email + password signup. Body: { email, password, username, invite_code? }
POST   /api/auth/login             # Email login. Body: { email, password }. Returns: { access_token, refresh_token }
POST   /api/auth/social            # Social login. Body: { provider, provider_token, invite_code? }. Returns: { access_token, refresh_token }
POST   /api/auth/refresh           # Refresh JWT. Body: { refresh_token }. Returns: { access_token, refresh_token }
POST   /api/auth/logout            # Revoke current refresh token. Body: { refresh_token }
POST   /api/auth/logout-all        # Revoke all refresh tokens for user
POST   /api/auth/verify-email      # Verify email. Body: { code }
POST   /api/auth/resend-verification # Resend verification email (60s cooldown)
POST   /api/auth/forgot-password   # Send reset email. Body: { email }
POST   /api/auth/reset-password    # Reset password. Body: { token, new_password }
PUT    /api/auth/change-password   # Change password (authed). Body: { current_password, new_password }
POST   /api/auth/link-provider     # Link social account. Body: { provider, provider_token }
DELETE /api/auth/link-provider/:provider  # Unlink social account (must have password or another provider)
GET    /api/auth/providers         # List linked providers for current user
DELETE /api/auth/account           # Delete account (30-day grace period). Requires password confirmation.

# =====================================================
# MARKETS
# =====================================================
GET    /api/markets                # List markets. Query: { category?, status?, sort?, cursor?, limit? }
GET    /api/markets/featured       # Featured markets
GET    /api/markets/trending       # Trending markets (most predictions in last 24h)
GET    /api/markets/categories     # Available categories with counts
GET    /api/markets/search         # Full-text search. Query: { q, category?, cursor?, limit? }
GET    /api/markets/:id            # Market detail (includes probability, participants, user's prediction if any)
GET    /api/markets/:id/comments   # Market comments. Query: { sort?, cursor?, limit? }
GET    /api/markets/:id/probability-history  # Probability snapshots for chart. Query: { from?, to? }
                                   # NOTE: register static routes before `:id` routes or enforce UUID regex for `:id`.

# =====================================================
# PREDICTIONS
# =====================================================
POST   /api/predictions            # Place prediction. Body: { market_id, position, coins_wagered?, entry_method }
                                   # For ad_watch: requires ad_completion_id
GET    /api/predictions/live       # User's active predictions. Query: { sort?, cursor?, limit? }
GET    /api/predictions/history    # User's resolved predictions. Query: { filter?, cursor?, limit? }
POST   /api/predictions/:id/claim  # Choose reward type. Body: { reward_type: 'points' | 'coins' }

# =====================================================
# COMMENTS
# =====================================================
POST   /api/comments               # Create comment. Body: { market_id, content, parent_id? }
PUT    /api/comments/:id           # Edit own comment (within 10 min). Body: { content }
DELETE /api/comments/:id           # Soft-delete own comment
POST   /api/comments/:id/like      # Like a comment
DELETE /api/comments/:id/like      # Unlike
POST   /api/comments/:id/report    # Report comment. Body: { reason, details? }

# =====================================================
# MISSIONS
# =====================================================
GET    /api/missions               # List available missions (with user progress)
POST   /api/missions/:id/claim     # Claim completed mission reward

# =====================================================
# ADS (internal — called by ad SDK, not by client directly)
# =====================================================
POST   /api/internal/ad-callback   # Ad SDK server-to-server callback. Verified by HMAC signature.
                                   # Body: { ad_completion_id, user_id, ad_type, reward_type, timestamp }

# =====================================================
# USER / PROFILE
# =====================================================
GET    /api/users/me               # Current user profile + balances + stats
PUT    /api/users/me               # Update profile. Body: { username?, avatar_url? }
GET    /api/users/:id              # Public user profile (stats, public prediction history)
GET    /api/users/:id/predictions  # User's public prediction history (only resolved markets)
GET    /api/users/me/transactions  # Transaction history. Query: { currency?, type?, cursor?, limit? }

# =====================================================
# POINTS EXCHANGE
# =====================================================
GET    /api/exchange/options        # Available gift card types + denominations + requirements
POST   /api/exchange               # Initiate exchange. Body: { gift_card_type, denomination }
GET    /api/exchange/history        # Exchange history. Query: { status?, cursor?, limit? }
GET    /api/exchange/:id            # Exchange detail (includes gift card code if completed)

# =====================================================
# LEADERBOARD
# =====================================================
GET    /api/leaderboard            # Rankings. Query: { period: 'weekly' | 'monthly' | 'all', cursor?, limit? }

# =====================================================
# SOCIAL
# =====================================================
POST   /api/users/:id/follow       # Follow user
DELETE /api/users/:id/follow       # Unfollow
GET    /api/users/me/following     # Who I follow. Query: { cursor?, limit? }
GET    /api/users/me/followers     # Who follows me. Query: { cursor?, limit? }

# =====================================================
# REFERRAL
# =====================================================
GET    /api/referral/code          # Get user's invite code + share URL
GET    /api/referral/history       # Referral history (who joined, credited status)
                                   # Invite code is accepted only on /api/auth/register and /api/auth/social.

# =====================================================
# NOTIFICATIONS
# =====================================================
GET    /api/notifications          # List notifications. Query: { unread_only?, cursor?, limit? }
PUT    /api/notifications/:id/read # Mark single as read
PUT    /api/notifications/read-all # Mark all as read
GET    /api/notifications/settings # Get notification preferences
PUT    /api/notifications/settings # Update preferences. Body: { market_resolved?, trending_markets?, ... }
POST   /api/notifications/push-token  # Register push token. Body: { token, platform }
DELETE /api/notifications/push-token  # Unregister push token. Body: { token }

# =====================================================
# CAMPAIGNS
# =====================================================
GET    /api/campaigns              # Active campaigns
GET    /api/campaigns/:id          # Campaign detail + associated markets
POST   /api/campaigns/:id/participate  # Join campaign. Body depends on campaign type.

# =====================================================
# REAL-TIME (MVP: SSE)
# =====================================================
POST   /api/sse/session            # Create short-lived (60s), single-use SSE token from access token.
GET    /api/sse/markets/:id        # SSE stream: probability updates, new comments, resolution
                                   # Auth: ?sse_token=<opaque short-lived token> (NOT JWT, never reused)
                                   # Events: probability_update, market_resolved, market_voided, new_comment

# =====================================================
# ADMIN (separate auth — admin JWT)
# =====================================================
POST   /api/admin/auth/login       # Admin login. Body: { email, password, totp_code }
POST   /api/admin/auth/refresh     # Admin token refresh

# Admin: Markets
GET    /api/admin/markets          # List all markets. Query: { status?, category?, cursor?, limit? }
POST   /api/admin/markets          # Create market
PUT    /api/admin/markets/:id      # Update market
POST   /api/admin/markets/:id/resolve   # Resolve market. Body: { outcome: 'yes' | 'no' }
POST   /api/admin/markets/:id/void      # Void market. Body: { reason }
POST   /api/admin/markets/:id/suspend   # Suspend market
POST   /api/admin/markets/:id/resume    # Resume suspended market
POST   /api/admin/markets/:id/re-resolve # Correct resolution (within 24h). Body: { outcome }
GET    /api/admin/markets/pending   # Markets past resolution_date, not yet resolved

# Admin: Users
GET    /api/admin/users            # List/search users. Query: { q?, is_banned?, cursor?, limit? }
GET    /api/admin/users/:id        # User detail (full activity, balances, flags)
PUT    /api/admin/users/:id/ban    # Ban user. Body: { reason }
PUT    /api/admin/users/:id/unban  # Unban user
POST   /api/admin/users/:id/adjust-balance  # Adjust balance. Body: { currency, amount, reason }

# Admin: Exchanges
GET    /api/admin/exchanges        # List exchanges. Query: { status?, cursor?, limit? }
POST   /api/admin/exchanges/:id/retry   # Retry failed exchange
POST   /api/admin/exchanges/:id/refund  # Manual refund

# Admin: Moderation
GET    /api/admin/reports           # Pending comment reports
PUT    /api/admin/reports/:id       # Review report. Body: { action: 'dismiss' | 'delete_comment' | 'warn_user' | 'ban_user' }

# Admin: Campaigns
POST   /api/admin/campaigns        # Create campaign
PUT    /api/admin/campaigns/:id    # Update campaign

# Admin: Missions
POST   /api/admin/missions         # Create mission
PUT    /api/admin/missions/:id     # Update mission

# Admin: Analytics
GET    /api/admin/analytics/overview    # DAU/MAU, predictions, revenue summary
GET    /api/admin/analytics/retention   # Cohort retention data
GET    /api/admin/analytics/economics   # Point minting vs redemption, outstanding liability

# Admin: Audit
GET    /api/admin/audit             # Audit log. Query: { admin_id?, action?, target_type?, cursor?, limit? }
```

### 8.4 Real-time System

**MVP: Server-Sent Events (SSE)**
```typescript
// Session endpoint: POST /api/sse/session (Authorization: Bearer <access_token>)
// Returns: { sse_token } where sse_token is opaque, single-use, and expires in 60 seconds.
// SSE endpoint: GET /api/sse/markets/:id?sse_token=<opaque-token>
// Server sends events as market state changes

// Event types:
data: {"type":"probability_update","yes_probability":0.65,"yes_coins":3200,"no_coins":1800,"participants":42}

data: {"type":"market_resolved","outcome":"yes","resolved_at":"2026-02-15T09:00:00Z"}

data: {"type":"market_voided","reason":"Event cancelled","voided_at":"2026-02-14T12:00:00Z"}

data: {"type":"new_comment","comment":{"id":"...","user":{"username":"..."},"content":"...","created_at":"..."}}
```

**How updates flow:**
1. User places prediction → atomic DB transaction
2. Transaction triggers: update market aggregates → insert probability snapshot (if >1% change or >5 min since last) → publish to Redis pub/sub channel `market:{id}`
3. SSE endpoint subscribes to Redis channel, forwards events to connected clients
4. Client updates UI optimistically on prediction placement, reconciles with next SSE event

**Snapshot strategy for price chart:**
- Snapshot recorded when: probability changes by >1% OR 5 minutes elapsed since last snapshot OR market status changes
- Snapshots older than 90 days compressed to hourly granularity (cron job)

**Phase 3: WebSocket upgrade**
- Dedicated WS gateway on Fly.io (persistent connections)
- Redis pub/sub for cross-instance broadcasting
- Same event format as SSE
- Additional events: live user count per market, typing indicators for comments

### 8.5 Concurrency & Atomicity

**Critical: Prediction placement must be atomic.**

```sql
-- Single transaction for placing a prediction:
BEGIN;

-- 1. Lock market row first and verify betting is still open
SELECT id, status, close_at, max_wager
FROM markets
WHERE id = $market_id
FOR UPDATE;
-- Verify: status = 'open' AND close_at > NOW() AND wager_amount <= max_wager

-- 2. Lock user row and verify limits
SELECT coins_balance, daily_predictions_count, daily_ad_entries_count
FROM users
WHERE id = $user_id
FOR UPDATE;
-- Verify:
-- - for COINS entry: coins_balance >= wager_amount
-- - for AD_WATCH entry: daily_ad_entries_count < 3
-- - daily_predictions_count < 10

-- 3. Insert prediction first to enforce one-per-market uniqueness
INSERT INTO predictions (user_id, market_id, position, coins_wagered, entry_method, ad_completion_id)
VALUES ($user_id, $market_id, $position, $wager_amount, $entry_method, $ad_completion_id)
ON CONFLICT (user_id, market_id) DO NOTHING
RETURNING id;
-- If no row returned: ROLLBACK (duplicate prediction)

-- 4. Update user balances/counters with guard conditions
UPDATE users SET
  coins_balance = coins_balance - CASE WHEN $entry_method = 'coins' THEN $wager_amount ELSE 0 END,
  daily_predictions_count = daily_predictions_count + 1,
  daily_ad_entries_count = daily_ad_entries_count + CASE WHEN $entry_method = 'ad_watch' THEN 1 ELSE 0 END
WHERE id = $user_id
  AND coins_balance >= CASE WHEN $entry_method = 'coins' THEN $wager_amount ELSE 0 END
  AND daily_predictions_count < 10
  AND (
    $entry_method != 'ad_watch'
    OR daily_ad_entries_count < 3
  )
RETURNING coins_balance;
-- If no row returned: ROLLBACK (insufficient balance or limits reached)

-- 5. Update market aggregates atomically
UPDATE markets SET
  yes_count = yes_count + CASE WHEN $position = 'yes' THEN 1 ELSE 0 END,
  no_count = no_count + CASE WHEN $position = 'no' THEN 1 ELSE 0 END,
  yes_coins = yes_coins + CASE WHEN $position = 'yes' AND $entry_method = 'coins' THEN $wager_amount ELSE 0 END,
  no_coins = no_coins + CASE WHEN $position = 'no' AND $entry_method = 'coins' THEN $wager_amount ELSE 0 END,
  total_participants = total_participants + 1
WHERE id = $market_id
RETURNING yes_coins, no_coins, total_participants;

-- 6. Insert transaction record (for coin entries only)
-- Pseudocode:
-- IF $entry_method = 'coins' THEN
--   INSERT INTO transactions (user_id, idempotency_key, type, currency, amount, balance_after, reference_id, reference_type)
--   VALUES ($user_id, $idempotency_key, 'prediction_wager', 'coins', -$wager_amount, $new_balance, $prediction_id, 'prediction');
-- END IF;

COMMIT;
```

**Balance updates use `SELECT ... FOR UPDATE`** to prevent race conditions. All coin/point credits and debits follow this pattern.
Every guarded write must verify affected row count and rollback if 0 rows were updated.

**Market aggregate reconciliation:** Daily cron job recalculates `yes_count/no_count/yes_coins/no_coins/total_participants` from the `predictions` table and compares with stored values. Alerts if drift detected.

### 8.6 Rate Limiting

| Endpoint Group | Limit | Window |
|---------------|-------|--------|
| Auth (login, register) | 10 | 15 min per IP |
| Auth (forgot-password) | 3 | 1 hour per email |
| Predictions | 10 | 1 day per user (daily cap) |
| Comments | 10 | 1 hour per user |
| Comment likes | 60 | 1 hour per user |
| Comment reports | 10 | 1 day per user |
| Exchange | 1 | 24 hours per user |
| Ad callbacks | 20 | 1 hour per user |
| General API | 100 | 1 min per user |
| SSE connections | 5 | concurrent per user |
| Admin API | 300 | 1 min per admin |

Rate limiting implemented via Redis sliding window. Returns `429 Too Many Requests` with `Retry-After` header.

---

## 9. Non-Functional Requirements

### 9.1 Performance
- Page load: < 2 seconds (LCP)
- API response: < 200ms (p95)
- SSE event delivery: < 500ms from DB write to client
- Support 10,000 concurrent users initially
- Database queries: < 50ms (p95)

### 9.2 Security
- JWT access tokens (15 min expiry) + refresh tokens (30 day expiry, rotated on use)
- Refresh token rotation: old token revoked when new one issued
- Rate limiting on all endpoints (see Section 8.6)
- Input validation via Zod schemas on all endpoints
- SQL injection prevention (parameterized queries via ORM/query builder)
- XSS prevention (HTML sanitization on comment content, CSP headers)
- SSE authentication uses short-lived opaque session tokens (single-use, 60s TTL) instead of JWTs in URL query strings
- CORS: allow only app domains
- Gift card codes encrypted at rest (AES-256-GCM)
- Admin panel: separate auth system + TOTP 2FA
- Audit logging for all admin actions
- HTTPS everywhere (HSTS headers)
- Helmet.js for security headers
- Account deletion: soft delete with 30-day grace, then hard delete of PII

### 9.3 Scalability
- Horizontal scaling with stateless API servers (no server-side sessions — JWT only)
- Database read replicas for market listing and leaderboard queries
- Redis caching: market probabilities (TTL 10s), leaderboard (TTL 60s), user profiles (TTL 300s)
- CDN for static assets (images, fonts, JS/CSS bundles)
- BullMQ job queues for async processing:
  - `settlement` — Process market resolution (high priority)
  - `notifications` — Send push notifications (medium priority)
  - `exchange-fulfillment` — Gift card API calls (medium priority, retry with backoff)
  - `analytics` — Aggregate metrics (low priority)
  - `cleanup` — Expire tokens, expire points lots, compress snapshots, auto-claim rewards (low priority, scheduled)

### 9.4 Monitoring
- Sentry (error tracking, both frontend and backend)
- PostHog or Mixpanel (product analytics, funnel tracking)
- Prometheus + Grafana (infrastructure metrics) OR Datadog
- Uptime monitoring (Checkly or Better Uptime)
- Database query performance tracking (pg_stat_statements)
- Ad revenue tracking dashboard (AdMob console)
- Custom alerts:
  - Point minting rate exceeds 2x daily average
  - Gift card fulfillment failure rate > 5%
  - API error rate > 1%
  - Settlement job processing time > 5 min

---

## 10. MVP Scope & Phasing

### Phase 1: MVP (8-12 weeks)
**Goal:** Core prediction loop working end-to-end, including basic point exchange

- [ ] User auth (email + password + LINE login + Google login + Apple login)
- [ ] Email verification flow
- [ ] Onboarding flow with tutorial
- [ ] Home screen with market browsing (category tabs, sort/filter, search)
- [ ] Market detail screen with probability chart
- [ ] Prediction placement (coin entry only — ad-watch deferred to Phase 1b)
- [ ] Dual currency system (coins + points) with atomic transactions
- [ ] Daily login bonus + basic missions (login, make prediction)
- [ ] LIVE predictions view
- [ ] Results view with reward selection (points vs coins, 72h auto-default)
- [ ] Basic point exchange (Amazon gift cards only — via Giftee API)
- [ ] Profile with balances, stats, exchange history
- [ ] Basic admin panel:
  - Create/edit/resolve/void/suspend markets
  - View/ban/adjust users
  - View exchanges, retry/refund
  - Audit log
- [ ] Push notifications (market resolved, exchange ready, voided)
- [ ] Real-time updates via SSE (probability changes)
- [ ] Mobile-responsive web app (PWA — installable)
- [ ] Cron jobs: close markets, daily resets, points-lot expiration, auto-claim rewards, reconciliation

**Phase 1b (2-3 weeks after launch):**
- [ ] Rewarded video ad integration (AdMob)
- [ ] Ad-watch prediction entry (with server-side verification)
- [ ] Mission: watch ads for coins
- [ ] Interstitial ads (home feed, results screen)

### Phase 2: Engagement (4-6 weeks)
- [ ] Full mission system (daily/weekly/one-time/campaign)
- [ ] Comment system (threaded, likes, reports, moderation queue)
- [ ] Leaderboard (weekly/monthly/all-time, with rewards)
- [ ] Referral system (invite code, rewards on first prediction)
- [ ] Expanded point exchange (PayPay, d-Point, T-Point, Ponta, Rakuten)
- [ ] Featured markets / editorial curation
- [ ] Market probability history chart
- [ ] KYC-lite flow for high-value exchangers
- [ ] Admin analytics dashboard

### Phase 3: Growth (4-6 weeks)
- [ ] Native mobile apps (React Native / Expo)
- [ ] WebSocket real-time gateway (replace SSE)
- [ ] Follow system (follow users, "Following" feed)
- [ ] Campaign management (admin creates campaigns, users participate)
- [ ] Brand-sponsored markets
- [ ] Market creation automation (API feeds for sports scores, financial data)
- [ ] Deep links / universal links (LINE share, social media)
- [ ] A/B testing framework
- [ ] Localization framework (future: EN, ZH)
- [ ] Adjoe offerwall integration (secondary ad revenue)

### Phase 4: Monetization Evolution (Future)
- [ ] Real-money prediction markets (pending regulatory approval)
- [ ] Order book system (Kalshi-style: limit/market orders, bid/ask spread)
- [ ] Premium subscription tier (ad-free, bonus coins, exclusive markets)
- [ ] Data/insights API for enterprise (aggregate prediction data as market research)
- [ ] Market creation by users (community markets with admin approval)

---

## 11. Design System

### 11.1 Colors
- **Primary:** Deep blue (#1A1A6C) → Purple gradient (#4834D4) — trust + excitement
- **Secondary:** Bright orange (#FF6B35) — action, CTA
- **YES:** Green (#10B981)
- **NO:** Red (#EF4444)
- **Background:** White (#FFFFFF) light mode / Dark (#0F172A) dark mode
- **Text:** Dark gray (#1E293B) / Light gray (#94A3B8) secondary
- **Accent:** Gold (#F59E0B) — coins, achievements
- **Success:** Emerald (#059669) — correct prediction, exchange complete
- **Warning:** Amber (#D97706) — closing soon, unclaimed rewards
- **Error:** Rose (#E11D48) — failed exchange, incorrect prediction

### 11.2 Typography
- **Headings:** Noto Sans JP Bold
- **Body:** Noto Sans JP Regular
- **Numbers/Stats:** Inter (tabular numbers for alignment)

### 11.3 Component Library
- Rounded cards (border-radius: 16px)
- Pill-shaped buttons (primary: gradient, secondary: outline)
- Bottom sheet modals (for prediction placement, reward selection)
- Pull-to-refresh on all list screens
- Skeleton loading states for all data-dependent UI
- Animated probability bars (smooth transition on update)
- Confetti animation on correct prediction
- Coin animation (flying coins on wager placement)
- Toast notifications (bottom of screen, auto-dismiss 3s)
- Empty states with illustration + CTA for all list screens
- Error states with retry button

### 11.4 PWA Requirements
- Service worker for offline shell (app shell caching)
- Web app manifest (name, icons, theme color, display: standalone)
- Add-to-homescreen prompt (after 3rd visit)
- Push notifications via Web Push API (FCM for Chrome, APNs for Safari)
- iOS web push: supported on iOS 16.4+ (Safari). Fallback: in-app notifications only.
- Offline behavior: cached home screen with "No connection" banner, retry on reconnect

### 11.5 Deep Linking / Share
- Universal links (iOS) + App Links (Android) for Phase 3 native apps
- OGP meta tags on all market pages:
  ```html
  <meta property="og:title" content="[Market question] - MIRAIMA" />
  <meta property="og:description" content="YES 65% / NO 35% — [X] people predicting" />
  <meta property="og:image" content="[Dynamic OGP image with probability bar]" />
  <meta property="og:url" content="https://app.example.com/markets/[id]" />
  ```
- LINE share: `https://social-plugins.line.me/lineit/share?url=...`
- X/Twitter share: auto-generated text "I predicted YES on [market]. What do you think? [link]"

---

## 12. Key Metrics (KPIs)

| Metric | Target (Month 1) | Target (Month 6) |
|--------|-------------------|-------------------|
| DAU | 1,000 | 30,000 |
| Predictions/day | 3,000 | 100,000 |
| Avg predictions/user/day | 3 | 5 |
| D1 retention | 40% | 50% |
| D7 retention | 25% | 35% |
| D30 retention | 12% | 22% |
| Avg session time | 5 min | 8 min |
| Ad views/user/day | 2 | 4 |
| Monthly point exchanges | 50 | 2,000 |
| Exchange fulfillment success rate | >95% | >99% |
| Revenue per user (monthly) | ¥30 | ¥100 |
| Outstanding points liability | <¥500K | <¥5M |

---

## 13. Reference: MIRAIMA Company Info

- **Company:** Masentic Inc. (株式会社Masentic)
- **Founded:** March 2021
- **CEO:** Keita Adachi (安達 慶太)
- **Location:** Tokyo, Suginami Ward
- **Size:** 1-10 employees
- **Capital:** ¥150M (including capital reserves)
- **Tech stack (confirmed):** React, Next.js, TypeScript, Node.js
- **Academic partner:** Waseda University (Shimizu Lab)
- **Notable investor:** Keisuke Honda's fund
- **App launched:** November 19, 2025
- **App ratings:** 4.6/5 (App Store), trending in News & Magazines
- **App size:** 64.3 MB (iOS)
- **Package ID:** jp.thumba.app (Android)
- **Platforms:** iOS 17+, Android, Web browser
- **Sponsored by:** au PAY toto
- **Ad partners:** Adjoe, Skyflag

---

## 14. Appendix: Screenshots Access

MIRAIMA's actual app screenshots can be viewed through:

1. **Google Play Store:** https://play.google.com/store/apps/details?id=jp.thumba.app (screenshots visible in listing)
2. **App Store (JP):** https://apps.apple.com/jp/app/id6748591967 (screenshots visible even outside JP with JP store preview)
3. **Applion (JP app database):** https://applion.jp/ - search "ミライマ" for archived screenshots
4. **MIRAIMA official X:** https://x.com/miraima_app - posts include app UI screenshots
5. **Blog reviews with screenshots:**
   - https://ameblo.jp/konyack081072/entry-12954605717.html
   - https://life-arhive.com/miraima-invite-code/
   - https://note.com/mononpoint/n/n6caaa136f50a

**To access JP App Store screenshots without JP account:**
- Use a VPN set to Japan and visit the App Store link in a browser
- Use sites like fnd.io or app.sensortower.com (requires account)
- Google image search: "ミライマ アプリ スクリーンショット"
- The Google Play listing is accessible worldwide and shows screenshots

---

*This spec covers MIRAIMA's complete functionality as of February 2026. Updated to address all technical review feedback: exact payout formulas, market lifecycle states, ad verification, gift card operational flow, auth model, concurrency strategy, rate limiting, and expanded database schema. Ready for AI agent execution.*
