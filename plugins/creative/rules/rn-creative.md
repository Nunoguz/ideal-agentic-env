# React Native creative rules (creative)

These files are in a React Native or Expo package that uses Reanimated, Gesture Handler, Skia, React Three Fiber,
`expo-gl`, `react-native-webgpu`, Rive or Lottie. stack-mobile's React Native and Expo rules still apply (rendering, accessibility, the theme
module); this rule adds the expressive layer. For choosing a tool and building, use the `creative:motion` skill
(`references/react-native.md`) and, for 3D and shaders, the `creative:webgl` skill. The web rules (`creative.md`,
`motion.md`, `webgl.md`) do not apply here.

- **Animation runs on the UI thread.** Animated values are Reanimated shared values (`useSharedValue`), read in
  `useAnimatedStyle` or `useAnimatedProps` and driven by `withTiming`, `withSpring`, `withDecay` or a gesture. Never
  `useState`, `setInterval`, `requestAnimationFrame` or the old `Animated` API with `useNativeDriver: false` for
  per-frame values: they run on the JavaScript thread and stutter as soon as it is busy.
- **Worklets stay small and pure.** Code in a worklet reads shared values and calls other worklets. Calling back into
  React (navigation, state, analytics) goes through `scheduleOnRN` from `react-native-worklets` (`runOnJS` is
  deprecated), at the end of a gesture or animation, never every frame. Read and write shared values with `.get()`
  and `.set()` (the React Compiler's lint, on by default in Expo SDK 58, rejects `x.value = …`), and never during
  render.
- **Gestures drive shared values directly.** Gesture Handler callbacks run as worklets and write shared values; the
  release hands the velocity to `withSpring` or `withDecay`. Compose gestures with the library's composition API
  (simultaneous, exclusive, competing) instead of nesting detectors. Every gesture has a tappable alternative with an
  `accessibilityRole` and label, and an `accessibilityActions` entry where a screen reader cannot perform it.
- **Skia draws, Reanimated animates.** Skia scenes (`@shopify/react-native-skia`) take shared values as props
  directly. Paths are immutable since Skia 2.14: build them with `Skia.PathBuilder` (in `useMemo`, or in
  `useDerivedValue` when they move). Shaders (`Skia.RuntimeEffect.Make`) are compiled once at module level or in `useMemo`, never per render,
  and take colours as uniforms from the theme tokens.
- **3D is experimental and lies over a still picture.** A new scene uses Three.js on `react-native-webgpu`; an existing one stays on
  `@react-three/fiber/native` with `expo-gl`, which needs a keep rule in a minified Android release. Without a working GPU the still picture
  stays, with the same words. One canvas per screen, drawn only when something changes (`frameloop="demand"` in R3F), stopped when the
  screen loses focus, and everything created with `new` disposed on unmount (geometries, materials, textures, shadow maps, render
  targets). glTF with meshopt or Draco, KTX2 textures where the device supports them.
- **Rive and Lottie pause when unseen.** Rive in React Native is `@rive-app/react-native` (the Nitro runtime; it needs
  a development build, not Expo Go) or the legacy `rive-react-native`; drive it with its state machine and data
  binding, set `paused` when the screen is not focused, and dispose files and view model instances you created.
  Lottie (`lottie-react-native`) does not autoplay a loop off screen.
- **Reduced motion reaches the same end state.** Reanimated's animation helpers follow the system setting by default
  (`ReduceMotion.System`: they jump to their end value); never set `ReduceMotion.Never` on content motion. Read
  `useReducedMotion()` for what the defaults do not cover (loops, parallax, Skia and 3D scenes, Rive and Lottie).
  Under reduced motion the same content ends in the same place: no parallax, overshooting springs, autoplaying loops
  or camera flights; a short fade at most. Direct manipulation (an element following the finger) stays. Nothing
  essential exists only inside an animation or behind a gesture.
- **A low-power tier.** The experience plan names what the slowest supported device gets (fewer particles, no blur or
  post-processing, a lower `dpr` on the 3D canvas, a still frame instead of a loop). Battery saver or low-power mode is
  treated like that tier where the app can detect it: in Expo that needs `expo-battery`
  (`isLowPowerModeEnabledAsync`, `useLowPowerMode`), a new dependency to propose, not to add silently.
- **60 and 120 Hz.** Durations and springs are time-based, never frame-counted; nothing assumes 16.7 ms per frame. A
  ProMotion or 120 Hz Android screen gets the same motion in the same time.
- **Values from the theme module.** Durations, easings, spring configs, distances and colours come from the design
  tokens through the theme module (stack-mobile's rule), never literals in components, worklets or shaders.
- **Input is never delayed.** A tap, a scroll or a gesture responds at once, even mid-animation; entrance animations
  never block the first interaction.
