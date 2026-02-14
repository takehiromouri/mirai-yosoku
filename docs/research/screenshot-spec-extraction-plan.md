# Screenshot Spec Extraction and Diff Plan

**Overall Progress:** `100%`

## Tasks

- [x] 🟩 **Step 1: Build screenshot inventory and de-duplication map**
  - [x] 🟩 Confirm all screenshot files are accounted for.
  - [x] 🟩 Group similar/duplicate-coverage screenshots by flow.
  - [x] 🟩 Flag exact duplicate files (if any).

- [x] 🟩 **Step 2: Extract feature/spec observations from screenshots**
  - [x] 🟩 Capture onboarding/auth flow details.
  - [x] 🟩 Capture Home/feed/category/prediction card details.
  - [x] 🟩 Capture tab-specific screens (Earn, Results, Profile, Quiz create).
  - [x] 🟩 Exclude OS/system dialogs unless implementation-critical.

- [x] 🟩 **Step 3: Produce screenshot feature inventory doc**
  - [x] 🟩 Create `docs/screenshot-feature-inventory.md`.
  - [x] 🟩 Include evidence mapping (feature -> screenshot ids).
  - [x] 🟩 Mark duplicate-coverage screenshot groups.

- [x] 🟩 **Step 4: Compare screenshot-derived spec against current product spec**
  - [x] 🟩 Identify items present in screenshots but missing/under-specified in the legacy baseline spec (`product-spec.md`, removed).
  - [x] 🟩 Identify items present in the legacy baseline spec (`product-spec.md`, removed) but not evidenced in screenshots.
  - [x] 🟩 Normalize differences into actionable implementation deltas.

- [x] 🟩 **Step 5: Create diff-only document**
  - [x] 🟩 Create `docs/screenshot-vs-product-spec-diff.md`.
  - [x] 🟩 Include only deltas (no full restatement).
  - [x] 🟩 Separate “Must align now” vs “Can defer”.

- [x] 🟩 **Step 6: Recommend 1-month initial phase scope**
  - [x] 🟩 Propose out-of-scope cuts for a 1-month AI-driven ship window.
  - [x] 🟩 Keep recommendations aligned to screenshot evidence and launch viability.

## Screenshot Checklist (Process Tracker)

### Onboarding Flow
- [x] `Onboarding1.PNG`
- [x] `Onboarding2.PNG`
- [x] `Onboarding3.PNG`
- [x] `Onboarding4.PNG`
- [x] `Onboarding5.PNG`
- [x] `Onboarding6.PNG`
- [x] `Onboarding7.PNG`
- [x] `Onboarding8.PNG`
- [x] `Onboarding9.PNG`
- [x] `Onboarding10.PNG`
- [x] `Onboarding11.PNG`
- [x] `Onboarding12.PNG`
- [x] `Onboarding13.PNG`
- [x] `Onboarding14.PNG`
- [x] `Onboarding15.PNG`
- [x] `Onboarding16.PNG`
- [x] `Onboarding17.PNG`
- [x] `Onboarding18.PNG`
- [x] `Onboarding19.PNG`
- [x] `Onboarding20.PNG`
- [x] `Onboarding21.PNG`
- [x] `Onboarding22.PNG`
- [x] `Onboarding23.PNG`
- [x] `Onboarding24.PNG`

### Home / Feed Flow
- [x] `Home-Daily1.PNG`
- [x] `Home-Top1.PNG`
- [x] `Home-Top2.PNG`
- [x] `Home-Top3.PNG`
- [x] `Home-Top4.PNG`
- [x] `Home-Top5.PNG`
- [x] `Home-Top6.PNG`
- [x] `Home-Top7.PNG`
- [x] `Home-Top8.PNG`
- [x] `Home-WBC1.PNG`
- [x] `Home-WBC2.PNG`
- [x] `Home-WBC3.PNG`
- [x] `Home-WBC4.PNG`
- [x] `Home-トレンド1.PNG`
- [x] `Home-トレンド2.PNG`
- [x] `Home-トレンド3.PNG`
- [x] `Home-トレンド4.PNG`
- [x] `Home-バスケ1.PNG`
- [x] `Home-冬季オリンピック1.PNG`

### Tab / Utility Flow
- [x] `Tab-ためる-ミッション1.PNG`
- [x] `Tab-ためる-ゲーム1.PNG`
- [x] `Tab-ためる-おすすめ1.PNG`
- [x] `Tab-ためる-おすすめ2.PNG`
- [x] `Tab-ためる-おすすめ3.PNG`
- [x] `Tab-ためる-おすすめ4.PNG`
- [x] `Tab-クイズ作成1.PNG`
- [x] `Tab-履歴1.PNG`
- [x] `Tab-マイページ1.PNG`
- [x] `Tab-マイページ2.PNG`
- [x] `Tab-マイページ3.PNG`
- [x] `Tab-マイページ4.PNG`
- [x] `Tab-マイページ5.PNG`

## Duplicate-Coverage Groups (Not Exact File Duplicates)

- [x] `Onboarding10-11` (DOB input collapsed vs picker expanded)
- [x] `Onboarding17-21` (same progress screen at different percentages)
- [x] `Home-Top1-8` (same feed template, different scroll positions/content)
- [x] `Home-トレンド1-4` (same category template, different content positions)
- [x] `Home-WBC2-4` (same market detail with state changes: sheet open/closed)
- [x] `Tab-ためる-おすすめ1-4` (same offerwall template + modal states)
- [x] `Tab-マイページ1-5` (same profile/settings flow at different scroll depths)
