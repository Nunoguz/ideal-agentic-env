# ADR-0034: Default tools for 2D, 2.5D and 3D, from measurements

- **Status:** Accepted for the web. Mobile 3D stays experimental until it has run on real phones (package G0 of [the expansion plan](../plans/2026-12-expansion.md))
- **Date:** 2026-12-24
- **Related:** [ADR-0026](0026-creative-react-native.md)

## Context

The expansion plan listed candidates for games and 3D scenes. No source said whether a physics engine runs in React Native, how the
candidates compare, or whether their current versions work together. So we built one small scene on each and measured it.

**The scene:** 200 boxes (then 1000 and 2000) fall on a ground, a character walks a square through them, one directional light with a
1024 px shadow map, a fixed physics step of 1/60 s. After 300 steps the positions of all boxes are hashed: equal hashes mean a repeatable simulation.

**How it was measured:** Apple M5, release builds, one run of 5 seconds per row after 1 second of warm-up. Versions were at least 14
days old (our own rule). Web: Chromium 159, WebKit 27.2, Firefox 159, headless with the real GPU. Mobile: Expo SDK 58, React Native 0.88.2, iOS
27.0 simulator, Android 15 emulator. **A simulator uses the computer's processor and GPU. These numbers rank the candidates and show what fails. They
are not the speed of a phone,** which is several times slower.

## Measurements

### Web, 3D

| Candidate | Physics step loop per frame, 200 / 1000 / 2000 boxes (Chromium) | Frame rate | Memory of the page | Download, gzip | Same hash in all three browsers |
| --- | --- | --- | --- | --- | --- |
| Three.js 0.187 + Rapier 0.21 | 1.6 / 4.8 / 7.5 ms | 60 | 321 MB | 1740 KB | yes |
| React Three Fiber 9.8 + `@react-three/rapier` 2.2 | 1.9 / 4.7 / 7.5 ms | 60 | 194 MB | 1133 KB | **no**; yes when physics starts paused |
| Babylon.js 9.39 + Havok 1.3 | 1.1 / 4.6 / 5.6 ms | 60 | 181 MB | 1061 KB | yes |

- Physics is most of the download. Rapier's `-compat` package carries its WebAssembly as text. As a separate file it is 1169 KB (gzip).
  `@react-three/rapier` brings the older 0.19, whose file is half as large.
- **React Three Fiber was not repeatable** because the colliders of instanced bodies are added after the first steps have run. With
  `<Physics paused>` until the scene is complete, all runs gave one hash.

### Web, 2D and 2.5D

| Candidate | Result with 1000 sprites, sorted by depth | Download, gzip |
| --- | --- | --- |
| Phaser 4.2 | 60 frames/s, isometric map drawn correctly | 363 KB |
| PixiJS 8.23 | 60 frames/s, renderer only | 155 KB |
| Three.js alone | not measured for sprites | 131 KB |

Phaser's `layer.worldToTileXY` is wrong for isometric maps: the centre of every one of 576 tiles gave the tile one row and one column before it. The layer
method does not pass on the `originTop` argument of the function below it.

### Mobile, 3D

| Candidate | iOS simulator | Android emulator | Native size, compressed (arm64) |
| --- | --- | --- | --- |
| Web game in a WebView (Three.js + Rapier) | 60 frames/s with 200 and 1000 boxes, physics 1 to 2 and 5 ms | 60 frames/s with 200 and 1000 boxes, physics 0.6 to 0.9 and 4.7 ms | none |
| `react-native-webgpu` 0.27 + Three.js | 60 frames/s with 200 and 1000 boxes **without physics**, drawing 2 to 3 ms | the same | 6.1 MB |
| `expo-gl` 58 + React Three Fiber | ground and character missing, stalls of 2 to 14 seconds | 60 frames/s without physics, drawing 0.3 to 0.4 ms | 0.2 MB |
| `react-native-filament` 1.11 with its Bullet physics | 21 frames/s; physics 1.7 ms, moving 200 objects 37 ms | 19 frames/s; 1.6 and 40 ms | 3.2 MB |

Physics in React Native's own JavaScript engine:

| Engine | Result |
| --- | --- |
| Rapier | **Does not run:** Hermes in React Native 0.88 has no `WebAssembly` |
| cannon-es 0.20 (plain JavaScript) | 38 ms (iOS) and 47 ms (Android) per step with 200 boxes. The budget of a whole frame is 16.7 ms. With 30 boxes 2 to 4 ms |

The WebView gave the same hashes as the three desktop browsers. The WebView's own processes need memory of their own: about 200 MB
on Android and 600 MB on the iOS simulator, on top of the app.

### What broke with current versions

- **Filament does not build for iOS:** `react-native-worklets-core` 1.6.3, its newest version, uses `RCTCxxBridge`, which is gone from React Native 0.88. Filament also
  calls the removed `InteractionManager`, releases its light buffer twice, and needs a second Babel plugin that cannot share a file
  with Expo's. The numbers above needed all four patched (before its light worked, the iOS run reached 60 frames/s with 13 ms for the objects). Its physics has no velocity, force or moving character body.
- **Three.js 0.187 in React Native:** the CommonJS entry that React Three Fiber loads calls Node's `process.emitWarning` and stops the app. Metro must resolve
  `three` to its ES module.
- **`expo-gl` crashes in a minified Android release build,** not in development: R8 removes the constructor of its view. It needs a keep rule.
- **The iOS simulator** draws `expo-gl` wrongly, and the WebView scene appears fully in shadow there. Neither happens on Android, and WebKit on the desktop draws
  the shadow correctly. We take both as simulator faults, but only a phone can show it.

### Store rules, read on 2026-12-24

A game whose files are inside the app is not ruled out by either store. Apple does not accept a repackaged website (4.2) or downloaded code that changes the
app (2.5.2), and games loaded from a server fall under 4.7 with duties of their own. Google Play does not accept an app that mainly shows someone else's website. We
read 2.5.2 and Google's text directly, and 4.2 and 4.7 only as a summary: read them again before the first submission.

## Decision

| | Web | React Native and Expo |
| --- | --- | --- |
| **2D game** | Phaser. PixiJS when only a renderer is needed | Skia with Reanimated. **Not measured here:** kept because `creative` already ships it |
| **2.5D** | Phaser for tile maps. Three.js with an orthographic camera when light or depth matters | The web game in a WebView |
| **3D game with physics** | Three.js with Rapier | The web game in a WebView, **experimental** |
| **3D scene without a physics engine** | Three.js, or React Three Fiber in a React app | `react-native-webgpu` with Three.js, **experimental** |
| **Large 3D game** | Unity or Unreal with the maker's plugin (G6) | the same |

1. **A game with physics is written once, for the web, and mobile shows it in a WebView.** It was the only candidate that kept 60 frames with 200 moving bodies on both
   systems, and the simulation is the same everywhere. The files ship inside the app. The shell adds what a website lacks: saves, sound, vibration, lifecycle, offline start.
2. **Three.js and not Babylon.js.** Babylon was equal or slightly better in every column. Three.js wins because `creative:webgl` already
   uses it, so a team learns one library. A team that wants a complete engine takes Babylon.js, with nothing lost.
3. **The simulation rule of the `game` plugin:** fixed step, no `Math.sin` or `Math.cos` in the simulation, and physics stays paused until the scene is complete.
4. **Isometric picking gets a test** that converts every tile there and back.
5. **`react-native-webgpu` below 1.0** is a young package. A scene must have a still image to fall back to.

## Rejected

- **Filament:** see above. Look again when `react-native-worklets-core` supports the current React Native or Filament no longer needs it.
- **`expo-gl` as the default:** it uses OpenGL ES, which Apple has deprecated, and could not be checked on iOS here. It is the smallest
  and was the fastest at drawing on Android, so it is the way back if WebGPU fails on real phones.
- **cannon-es for more than about 30 bodies:** too slow, and without a release since 2022.
- **A WebAssembly interpreter inside React Native:** found on npm, not tried. An interpreter gives up the speed that makes Rapier useful.

## Consequences

- Package G4 changes: first the web levels in a WebView shell, then WebGPU for scenes. It does not need a second game engine.
- **Before the word "experimental" goes:** the same scene on an iPhone and a mid-range Android phone, for 10 minutes, with frame time, heat and
  memory. If the WebView does not hold 60 frames there with the game's own number of bodies, this decision is opened again.
- The spike's code is not kept. It would need upkeep without being shipped. The scene is described above, and G1 and G3 bring fixtures that stay.
