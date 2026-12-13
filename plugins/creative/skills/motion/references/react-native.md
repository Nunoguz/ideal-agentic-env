# Motion in React Native

> **Experimental.** The React Native layer of creative is outside the 1.x versioning promise: it may change in a
> minor release until its simulator evidence has been proven end to end (creative README).

Read this when the package is a React Native or Expo app. The web tools in the main table (CSS, the Web Animations
API, Motion, GSAP, Lenis) do not apply. stack-mobile owns the platform (rendering, accessibility, Maestro, device
checks, releases); this file covers the expressive layer. Package facts checked on 2026-12-13 with `npm view` and the
published packages (plan §8).

## Which tool for which job

| Job | First choice |
| --- | --- |
| Press feedback, small state changes | Reanimated `withTiming` or `withSpring` on a shared value; Reanimated 4's CSS-style `transitionProperty` for a simple style change |
| Enter, exit and layout changes of list items or views | Reanimated layout animations (`entering`, `exiting`, `layout`) |
| Drag, swipe, pinch, fling: anything that follows the finger | Gesture Handler writing shared values, released into `withSpring` or `withDecay` |
| Scroll-linked headers, parallax, sticky reveals | `useAnimatedScrollHandler` or `useScrollOffset` on an `Animated.ScrollView` or `FlatList` |
| Custom 2D drawing, paths, gradients, blur, shaders | Skia (`@shopify/react-native-skia`) with shared values as props |
| Designer-authored interactive vector animation with states | Rive (`@rive-app/react-native`) |
| Designer-authored linear illustration (After Effects) | Lottie (`lottie-react-native`), when a Rive file is not available |
| 3D | the `creative:webgl` skill (`references/react-native.md`) |

A library that is not installed is a proposal: name the job, ask, and install with `npx expo install <package>` in an
Expo app so the version matches the SDK (stack-mobile pins these per SDK; never with Dependabot).

## Versions and setup (2026-12-13)

- **Reanimated 4** (`react-native-reanimated` 4.8.1; Expo SDK 58 bundles 4.7.1) needs the New Architecture and the
  separate `react-native-worklets` package (0.14.x for 4.8; SDK 58 bundles 0.13.0). The Babel plugin is
  `react-native-worklets/plugin`; `babel-preset-expo` adds it, a bare app adds it last in `babel.config.js`. An app
  still on the old architecture stays on Reanimated 3.
- **Gesture Handler 3** (`react-native-gesture-handler` 3.5.1; SDK 58 bundles ~3.3.0) has a hook API:
  `usePanGesture`, `useTapGesture`, `usePinchGesture`… with `onBegin`, `onActivate`, `onUpdate`, `onDeactivate` and
  `onFinalize`, composed with `useSimultaneousGestures`, `useExclusiveGestures` or `useCompetingGestures` and attached
  with `GestureDetector`. The builder API (`Gesture.Pan()`, v2) still works and is what older code uses; extend what
  the project already uses. The root needs `GestureHandlerRootView`.
- **Skia** (`@shopify/react-native-skia` 2.14.0, bundled by SDK 58) needs React 19, React Native 0.78 or newer and
  Reanimated 4 with worklets as peers.
- **Worklet threading:** `scheduleOnRN` and `scheduleOnUI` from `react-native-worklets`; `runOnJS` and `runOnUI` are
  deprecated.

## Patterns

**A shared value, not state.** The animated number lives in `useSharedValue`; `useAnimatedStyle` maps it to
`transform` and `opacity`. React state changes only when the outcome matters to React (a card was dismissed).

**Read and write shared values with `.get()` and `.set()`.** Expo SDK 58 turns the React Compiler on by default, and
its lint (`eslint-config-expo`, `react-hooks/immutability`) rejects `x.value = …` with "This value cannot be
modified". `.get()` and `.set()` do the same thing and pass (checked in the C7 Expo trial). Use them in new code; in a
project without the compiler, follow what its code already does.

```tsx
const x = useSharedValue(0);
const pan = usePanGesture({
  onUpdate: (e) => { x.set(e.translationX); },
  onDeactivate: () => {
    const out = Math.abs(x.get()) > motion.swipe.threshold;
    const side = x.get() > 0 ? "right" : "left";
    x.set(out
      ? withTiming(Math.sign(x.get()) * motion.swipe.exit, { duration: motion.duration.exit })
      : withSpring(0, motion.spring.settle));
    if (out) scheduleOnRN(onDismiss, side);
  },
});
const style = useAnimatedStyle(() => ({
  transform: [{ translateX: x.get() }, { rotate: `${x.get() * motion.swipe.tilt}deg` }],
}));
```

Every value (`threshold`, `exit`, `tilt`, durations, springs) comes from the theme module's motion tokens, which mirror
the `--motion-*` tokens in DESIGN.md. Add RN-only tokens (spring configs, swipe thresholds) there, not in components.

**The accessible alternative.** A swipeable card also has buttons (or `accessibilityActions` such as `"like"` and
`"skip"` with `onAccessibilityAction`) that run the same outcome. A screen reader user never has to perform the
gesture.

**Reduced motion.** Reanimated's helpers jump to their end value when the system asks for reduced motion
(`ReduceMotion.System`, the default). Check what still moves: loops (`withRepeat`), scroll parallax, Skia clocks,
Rive and Lottie autoplay, 3D. Gate those with `useReducedMotion()` and show the same end state still. Layout
animations accept `.reduceMotion(ReduceMotion.System)` too.

**Skia paths are immutable in Skia 2.14.** `Skia.Path.Make().moveTo(…)` no longer type-checks: an `SkPath` cannot be
changed. Build paths with `Skia.PathBuilder.Make()`, then `.detach()` (or `.build()`) for the finished `SkPath`. A
static path goes in `useMemo`; an animated one in `useDerivedValue`, built again from shared values on the UI thread:

```tsx
const stem = useDerivedValue(() => {
  const b = Skia.PathBuilder.Make();
  b.moveTo(cx, height);
  b.quadTo(cx + mid.get(), height / 2, cx + tip.get(), 0);
  return b.detach();
});
// <Path path={stem} style="stroke" strokeWidth={theme.stroke.stem} color={theme.color.stem} />
```

**After a reload in Expo Go, Skia may not redraw.** In the C7 trial Skia canvases stayed blank after an in-app
JavaScript reload and rendered again on a cold start. Before capturing evidence, cold-start the app
(`xcrun simctl terminate booted host.exp.Exponent`, then open the project URL again) instead of treating a blank
canvas after a reload as a code bug.

**Frame rate.** Animations are time-based, so a 120 Hz screen runs the same motion in the same time. Never count
frames in `useFrameCallback`; use its `timeSincePreviousFrame`. The low-power tier from the experience plan drops
blur, particles and loops first.

**Cleanup.** Reanimated cancels animations on unmount (`cancelAnimation` for long ones you start yourself); remove
listeners, stop Rive with `paused`, and stop Skia or 3D loops when the screen loses focus (`useIsFocused` or Expo
Router's `useFocusEffect`).

## Rive and Lottie

- `@rive-app/react-native` 0.5.20 (Rive's Nitro runtime, "Rive React Native 2.0") replaces `rive-react-native` 9.8.6,
  which Rive now calls legacy. It needs `react-native-nitro-modules` and a development build (it is not in Expo Go),
  React Native 0.78 or newer and Expo SDK 53 or newer. Load with `useRiveFile`, render `RiveView`, drive it with data
  binding (state machine inputs and events are marked deprecated), set `paused={!isFocused}`. Its README notes that
  free exports play a short Rive splash; record the licence with `/creative:assets`.
- `lottie-react-native` 7.5.2 (Apache-2.0; SDK 58 bundles ~7.5.0). Prefer `.lottie` (dotLottie) files, keep them
  small, and do not loop off screen.
