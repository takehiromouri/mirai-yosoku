# Project Instructions

## Mobile App Interaction Quality (apps/mobile-expo)

Every screen and component in the Expo mobile app must feel like a polished native iOS app. Use the shared animation utilities in `src/animations.tsx` by default.

### Required Patterns

1. **AnimatedPressable** - Use `AnimatedPressable` instead of `Pressable` for all tappable elements. Tune `scaleValue` by element type:
   - Cards/large areas: `0.985`
   - Tabs/segment buttons: `0.94`
   - Icon buttons: `0.88`
   - Quick action buttons: `0.93`
   - Default (most buttons): `0.97`

2. **FadeInView** - Wrap content sections and list items with `FadeInView` for entrance animations. Stagger with `delay={index * 50}` for lists.

3. **ShimmerView** - Use `ShimmerView` to wrap skeleton loading placeholders instead of static grey boxes.

4. **animateLayout()** - Call `animateLayout()` before any state change that causes layout shifts (tab switches, segment changes, step navigation).

5. **RefreshControl** - Pass `onRefresh` to `AppSurface` on any screen that fetches data, enabling native pull-to-refresh.

6. **KeyboardAvoidingView** - Wrap form screens with `KeyboardAvoidingView` (behavior=`padding` on iOS, `height` on Android).

7. **Gesture navigation** - Ensure `gestureEnabled: true` and `fullScreenGestureEnabled: true` in stack screen options.

### Exceptions

- Modal backdrops using `StyleSheet.absoluteFillObject` must remain plain `Pressable` (the Animated.View wrapper breaks absolute fill layout).
- The `Animated` API from React Native core is sufficient; do not add `react-native-reanimated` or `moti` without explicit approval.

## UI/UX Design System Standards (apps/mobile-expo)

### Typography Scale

All text styles must use the `typography` export from `src/theme.ts`. Never use raw fontSize/fontWeight combinations.

| Token | Size | Weight | Use |
|---|---|---|---|
| `displayLg` | 32 | 800 | Hero numbers (bonus amount) |
| `displayMd` | 28 | 800 | Section heroes (referral banner) |
| `displaySm` | 24 | 700 | Page titles (onboarding steps) |
| `headingLg` | 20 | 700 | Card headers (rank card) |
| `headingMd` | 18 | 700 | Sub-headers (top bar titles) |
| `headingSm` | 16 | 700 | Section titles (settings header) |
| `bodyLg` | 16 | 400 | Primary body text |
| `bodyMd` | 15 | 400 | Standard body text |
| `bodySm` | 14 | 400 | Secondary body, descriptions |
| `labelLg` | 15 | 600 | Button labels (large) |
| `labelMd` | 14 | 600 | Button labels, tab labels |
| `labelSm` | 13 | 600 | Small button labels |
| `captionLg` | 12 | 500 | Form labels, detail values |
| `captionMd` | 11 | 500 | Badge text, unit labels |
| `captionSm` | 10 | 500 | Tab bar labels |
| `overline` | 10 | 700 | Uppercase labels |

### Color Usage Rules

1. **Never use raw hex values** in `.tsx` files. All colors come from `theme.colors.*`.
2. **Semantic tokens first**: Use `brand`, `ink`, `muted`, `line`, `bgElevated`, `onBrand` etc. before reaching for palette tokens (`gray100`, `gray600`).
3. **Backward-compat aliases exist** (`blue` → `brand`, `blueDark` → `brandDark`, `blueLight` → `brandLight`) but prefer the semantic name in new code.
4. **Exceptions**: `shadowColor: '#000'` is acceptable (shadows always use black). `rgba(...)` values for decorative opacity overlays (e.g., rank card deco circles) are acceptable. Per-icon accent colors in settings lists (e.g., `'#4CAF50'`, `'#FF9800'`) are acceptable when they represent distinct category branding.
5. **Brand-specific colors**: Google `#4285F4`, Apple `#111` are acceptable in auth buttons only.

### Component Guidelines

#### Button (`src/components/Button.tsx`)
4 variants: `primary` (gradient), `secondary` (light brand bg), `outline` (border), `ghost` (transparent). 3 sizes: `sm`/`md`/`lg`. Always use `radius.pill`. Integrates haptics automatically.

#### EmptyState (`src/components/EmptyState.tsx`)
Use for any screen with no data. Props: `icon` (Ionicons name), `title`, `body`, optional `actionLabel`/`onAction` for CTA button. Replaces ad-hoc inline empty states.

#### WalletHeader (`src/components/WalletHeader.tsx`)
Shows point balance + action buttons. Pass `onRefresh`, `onHelp`, `onNotification`, `onSearch` as needed. Omit a prop to hide that button. Pass `() => {}` to show the button with a "準備中" alert.

#### AppSurface (`src/components/AppSurface.tsx`)
Wraps all tab screens. Pass `scrollRef` for `useScrollToTop` support. Pass `onRefresh` for pull-to-refresh.

### Haptics (`src/haptics.ts`)

| Function | When to use |
|---|---|
| `hapticSelection()` | Tab/segment switches, category changes, option toggles |
| `hapticLight()` | Opening pickers, minor interactions |
| `hapticMedium()` | Confirming trade steps, important actions |
| `hapticSuccess()` | Trade completion, form submission success |
| `hapticError()` | API errors, validation failures |

### Border Radius Rules

| Token | Value | Use |
|---|---|---|
| `radius.pill` | 999 | All buttons, segment pills |
| `radius.xl` | 20 | Bottom sheets, rank cards |
| `radius.lg` | 16 | Cards, section containers |
| `radius.md` | 12 | Inner cards, list items |
| `radius.sm` | 8 | Chips, inputs, tags |
| `radius.xs` | 4 | Small accents |

### Accessibility Requirements

1. All `AnimatedPressable` icon buttons must have `accessibilityLabel` (Japanese) and `accessibilityRole="button"`.
2. Tab-like elements use `accessibilityRole="tab"`.
3. Adjustable controls (steppers) use `accessibilityRole="adjustable"`.
4. Chart containers should have `accessibilityLabel` describing the content.
5. Sort/filter buttons should describe the current state in their `accessibilityLabel`.

### Icon Standard

- **Content icons**: Use `@expo/vector-icons` Ionicons (outline variants preferred).
- **Tab bar icons**: Custom View-based icons only (in `_layout.tsx`) for brand identity.
- **Never** hand-draw icons with View/borderRadius when an Ionicons equivalent exists.
