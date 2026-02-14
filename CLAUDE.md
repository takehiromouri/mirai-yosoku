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
