# 3D and shaders in React Native

Read this when the package is a React Native or Expo app. The gate in the skill still comes first: on a phone, 3D
costs battery and heat as well as frames, so a Rive file, a Skia drawing or a video usually wins. Package facts
checked on 2026-12-13 with `npm view` and the published packages (plan §8).

## Which tool

| Job | First choice |
| --- | --- |
| 2D shaders, gradients, noise, distortion of an image or text, blur | Skia (`@shopify/react-native-skia`) with a `RuntimeEffect` (SkSL) |
| Depth without a free camera: layers, isometric parts, a small room | `depth-react-native.md` |
| A real 3D object or space the user explores | Three.js on `react-native-webgpu`: **experimental**, always over a designed still picture |
| The same, where WebGPU fails, or in an app that has it already | React Three Fiber's native entry (`@react-three/fiber/native`) on `expo-gl` |
| Interactive vector scenes with states | Rive (the motion skill's `references/react-native.md`) |

Spline, Theatre.js and TresJS are web-only here; do not propose them for a React Native screen.

**Why WebGPU first** (measured 2026-12-24 with Expo SDK 58, in release builds on a simulator and an emulator, not on phones): it drew the
same scene correctly on both systems. `expo-gl` drew it wrongly in the iOS simulator and **crashed in a minified Android release build**, not in
development: R8 removes the constructor of its view. An app that uses `expo-gl` and turns on R8 needs
`-keep class expo.modules.gl.** { *; }` (`extraProguardRules` of `expo-build-properties`), and its release build must be opened once. Filament does not build for
iOS with React Native 0.88. There is no WebAssembly in Hermes, so a physics engine such as Rapier does not run: a scene with physics is a game (the `game` plugin).

## Versions (2026-12-13; WebGPU 2026-12-25)

- `react-native-webgpu` 0.27.1 works with Three.js 0.187 and adds about 6 MB to an app. It is not in Expo Go. Metro must resolve `three` to its
  ES modules (`depth-react-native.md` has the file). Pin the exact version: a new one comes every one or two weeks.

- `@react-three/fiber` 9.8.2 ships the `native` entry; its native peers are `expo` (>= 43), `expo-gl` (>= 11),
  `expo-asset`, `expo-file-system` and `react-native` (>= 0.78), with React `>=19 <19.4`. A 10.0 line is in alpha and
  beta; stay on 9.x until it is stable.
- `@react-three/drei` 10.7.9 has a `native` entry (`@react-three/drei/native`); many web helpers (HTML overlays,
  `View`, scroll controls) do not exist there.
- `expo-gl` 58.0.4 (bundled by Expo SDK 58, so it runs in Expo Go) gives a `GLView` whose context implements WebGL 2.
- Skia 2.14.0 needs Reanimated 4 and `react-native-worklets` (the motion reference has their setup).

## Skia shaders

- Compile once: `const effect = Skia.RuntimeEffect.Make(sksl)` at module level (or `useMemo`), and fail visibly when
  it returns `null` (a compile error), with the static fallback on screen.
- Uniforms carry time, size, pointer and colours. Time comes from a shared value (`useClock` or a `withRepeat`
  timing), colours from the theme module's tokens converted to vec4, never literals in SkSL.
- Under reduced motion the clock stops on a designed still frame; the shader still renders.
- Keep the canvas the size of what it draws; a full-screen blur or shader on a long list is the classic dropped-frame
  cause.

## React Three Fiber on native (`expo-gl`)

- One `<Canvas>` per screen, imported from `@react-three/fiber/native`. Mount it only while the screen is focused
  (Expo Router's `useFocusEffect` or React Navigation's `useIsFocused`), so a stack of screens never holds several GL
  contexts.
- `frameloop="demand"` and `invalidate()` when the scene only reacts to input; `"always"` only while something moves.
  A `dpr` cap of `[1, 2]` on most phones and 1 on the low-power tier.
- Assets: `useGLTF` from Drei native or `useLoader` with `expo-asset`; glTF with meshopt or Draco (Draco needs its
  decoder bundled), textures sized for the phone (1024 px is usually plenty). Record provenance with `/creative:assets`.
- Dispose what you create with `new` (geometries, materials, textures, render targets) in the effect cleanup; R3F
  disposes what it created declaratively.
- Gestures on the scene come from Gesture Handler writing shared values or refs that `useFrame` reads; R3F's own
  pointer events work on native but do not compose with other gestures on the screen.
- Accessibility: the canvas has an `accessibilityLabel` that says what it shows, or is hidden from the screen reader
  when it is decorative; every action in the scene also exists as a real button.

## Tiers

The experience plan names three: the full scene, a low-power tier (fewer lights, no post-processing, lower `dpr`,
`frameloop="demand"`) and a still fallback (an image with the same message) for devices without enough GPU or when
the scene fails to load. Choose the tier from the device class the team supports (a short allow list of known slow
models, or a measured first-second frame time), not from the platform alone.

## Check

On a simulator or emulator through stack-mobile's `device-verify` (the experience-verify skill explains what it
covers): the scene renders, the still fallback shows when the scene is disabled, leaving and returning to the screen
does not add a second context or grow memory, and reduced motion gives the still frame. Simulators render GL in
software or on the host GPU; they say nothing reliable about frame rate on a real phone, so state that.
