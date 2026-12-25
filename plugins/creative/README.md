# creative

> **Status:** Stable, 1.x, for the web (React, Next.js, Vue, Nuxt) and React Native (Expo): it follows the versioning
> promise of [ADR-0012](../../docs/adr/0012-v1-versioning-promise.md). In React Native it builds on `stack-mobile`,
> which is stable since its 1.0.0; iOS frame rate is not measured on a simulator ([plan](../../docs/plans/2026-12-creative.md), [ADR-0025](../../docs/adr/0025-creative-plugin.md),
> [ADR-0026](../../docs/adr/0026-creative-react-native.md)).

Art-directed digital experiences on the web (landing and launch pages, campaigns, portfolios, scroll stories, immersive
scenes) that are accessible, fast and maintainable, not a collage of award-site effects. It builds on
[`design`](../design/README.md): the same `DESIGN.md`, tokens, UI rules and visual verification, extended with a
Creative direction, a motion language and an interaction language. Product UI (forms, tables, settings, dashboards)
stays with `design:ui-build`.

React (with Next.js) and Vue (with Nuxt) are first-class. In React Native and Expo apps it adds the expressive layer
(Reanimated, Gesture Handler, Skia, 3D on WebGPU or `expo-gl`, Rive, Lottie) on top of
[`stack-mobile`](../stack-mobile/README.md), which keeps the platform: rendering, accessibility, the theme module,
device checks and releases.

## What it does

- **`/creative:art-direction`:**
  - Interviews you about the surface, the audience, the emotion and the one signature moment.
  - Studies your references with the browser tools it has, and says which ones it could not open.
  - Proposes two directions, each with its visual language, type, composition, motion and interaction language, risks
    and cost.
  - Adds a "Creative direction" section to `DESIGN.md` and motion tokens (duration, easing, stagger, distance, with a
    reduced-motion override) to the token file.
- **`/creative:kickoff`:** studies the project, confirms the direction, and writes the experience plan to
  `docs/experience/<name>.md`: key moments, technology choice with reasons, architecture, mobile strategy, performance
  budget, accessibility, stages. No code, no new dependency without your yes.
- **`experience-build`** (automatic): builds the experience in stages with layout, presentation, interaction, animation,
  3D and tokens kept apart, then verifies with `design:ui-verify`, a reduced-motion and keyboard pass, and the quality
  bar.
- **`motion`** (automatic): picks the lightest tool for each animation job (CSS, the Web Animations API, Motion,
  GSAP with ScrollTrigger, Lenis, Rive), takes timing, easing and distances from the motion tokens, builds a
  reduced-motion version with the same end state, and cleans up on unmount in React, Vue, Next and Nuxt.
- **React Native:** in a React Native or Expo app, `motion` builds with Reanimated shared values and worklets,
  Gesture Handler, Skia, Rive or Lottie, and `webgl` with Skia shaders or Three.js on WebGPU (experimental; `expo-gl` is
  the way back); both read their `references/react-native.md`. `experience-verify` uses `stack-mobile:device-verify` for
  simulator screenshots when stack-mobile is installed, records each key moment, captures it again with reduce motion
  on and reads Android's dropped-frame stats; it says what it could not check (no stack-mobile, no iOS frame numbers
  without a real device).
- **`webgl`** (automatic): decides whether 3D earns its place, then builds the scene with the right tool for the
  framework (Three.js, React Three Fiber and Drei, TresJS or a plain Three.js composable in Vue, GLSL, Spline,
  optionally Theatre.js, WebGPU with its WebGL 2 fallback), with desktop and mobile tiers, a designed fallback, a
  draw-call budget, colours from tokens and a lazy chunk.
- **2.5D** (part of `webgl`): layers with depth, a box with real sides, an isometric picture taken apart, and a scene with an orthographic
  camera, with tested code for the web and React Native. CSS comes first; Three.js only when light and shadow matter.
- **`experience-verify`** (automatic): runs `design:ui-verify`, then a Playwright spec that also runs in CI once the
  project has a `test:e2e` script: a frame strip and a video, no blank frame, reduced motion that keeps every piece of
  content on the whole page (split kinetic type included), console and WebGL warnings, the WebGL context count, a blank
  canvas at any scroll step, keyboard and wheel scrolling, CLS, frame rate with mobile emulation and 4x CPU throttling,
  and long tasks (the median of three runs), against the `creative.budget` settings. It tries hover, drag and gestures in the built-in browser when
  it can, and says so when it cannot.
- **`creative-critic`** (agent, read-only): scores the frames against the Creative direction and the quality bar on ten
  dimensions with evidence, flags clichés, ranks findings, and names what still images cannot show. Verify, critique
  and fix run for three rounds at most.
- **`/creative:assets`:** checks each image, texture, model, font, Rive or Lottie file against the Creative
  direction, records its source, author or model, licence and date in `assets/PROVENANCE.json` (AI-generated assets
  with their model and prompt; you generate them, outside the plugin), and optimizes it with free CLIs:
  `gltf-transform` with meshopt or Draco, KTX2 textures, AVIF and WebP with art-directed crops, WOFF2 subsets.
- **`asset-budget`** (CI and `verify --full`): a new asset without a complete provenance record fails, and so do
  textures, models and fonts over `creative.budget.assets` and PNG or JPEG textures in 3D folders. Exceptions need a
  reason; provenance has none.
- **Rule (path-scoped):** `creative.md`, for UI, style and shader files in packages that use a creative library.
  - Every effect has a job; content is readable before any script runs.
  - Nothing essential only in motion or on hover; touch and keyboard alternatives.
  - No scroll hijacking; reduced motion keeps the same content and end state.
  - One animation system per property; libraries are proposed, not added.
  - Tokens in scenes too; transform and opacity; lazy loading; cleanup on unmount.
- **Rule (path-scoped):** `motion.md`, for code in packages that use GSAP, Motion, Lenis or Rive: cleanup, client-only
  code, ScrollTrigger refresh and Lenis, one library per property, values from tokens, reduced motion, no delayed input.
- **Rule (path-scoped):** `webgl.md`, for code and shaders in packages that use Three.js, React Three Fiber, TresJS,
  Spline or Theatre.js: disposal, one WebGL context, a DPR cap, on-demand rendering or pausing, lazy loading, a
  fallback, a simpler mobile scene, a draw-call budget, colours from tokens.
- **Rule (path-scoped):** `rn-creative.md`, for code in React Native or Expo packages that use Reanimated, Gesture
  Handler, Skia, React Three Fiber, `expo-gl`, `react-native-webgpu`, Rive or Lottie: animation on the UI thread with shared values, gestures
  composed with Reanimated, Skia shaders compiled once, one 3D canvas per focused screen with disposal, Rive and Lottie
  paused when unseen, reduced motion with the same end state, a low-power tier, 60 and 120 Hz, values from the theme
  module. The web rules never load in those packages.

## Skills

| Component | How it is called | What it does |
| --- | --- | --- |
| `setup` | `/creative:setup` | Installs the asset-budget check and `assets/PROVENANCE.json` (always, even before any creative library), the creative rule for the packages that use gsap, motion, lenis, three, React Three Fiber, TresJS, Rive, Spline or Theatre.js, the motion rule for those that use GSAP, Motion, Lenis or Rive, the webgl rule for those that use Three.js, React Three Fiber, TresJS, Spline or Theatre.js, and in React Native apps the rn-creative rule instead. |
| `art-direction` | `/creative:art-direction` | Writes the Creative direction and the motion tokens. |
| `kickoff` | `/creative:kickoff` | Writes the experience plan. |
| `experience-build` | Automatically | Builds and verifies an expressive page or scene. |
| `motion` | Automatically | Designs and builds animation on the web and in React Native: tool choice, tokens, reduced motion, cleanup. |
| `webgl` | Automatically | Designs and builds 3D and WebGL scenes: the gate, tool choice, tiers, fallback, budgets. |
| `assets` | `/creative:assets` | Checks fit, records provenance and optimizes images, textures, models, fonts, Rive and Lottie files. |
| `experience-verify` | Automatically | Verifies an experience with the Playwright spec, live exploration and the critic. |
| `creative-critic` | Agent, by `experience-verify` | Scores the evidence against the Creative direction and the quality bar. |

## Installation

Run `/core:init` and `/design:setup` first.

```bash
claude plugin install creative@ideal-agentic-env --scope project
```

Or run `/core:plugins` and tick `creative`: it installs the plugin and runs its setup (core 1.8.0 or newer).
Installing it also installs `core` and `design`. Then run `/creative:setup` (when installed by hand),
`/creative:art-direction` and `/creative:kickoff`. `/core:update` updates it and refreshes its rules.

Setup runs before your experience has any library, so at first it installs only the asset check. **Run
`/creative:setup` again after kickoff's libraries are installed, and again after `@playwright/test`**: that adds the
rules, the web budgets and the CI evidence step. GSAP's licence is not an SPDX id: governance's dependency gate blocks
it until you accept it in `osv-scanner.toml` (the setup note and the motion skill show the entry).

## What it does not cover

- **Playable games**, isometric ones too: that is the [`game`](../game/README.md) plugin.
- **3D in React Native has not run on a real phone** (frame rate, heat, battery). It stays experimental and always lies over a still picture.
- **Sound and page transitions:** no guidance yet.
- A 3D scene in a lazy chunk often exceeds stack-web's default chunk budget. A separate `web.budget.lazyChunks` budget
  (stack-web 1.1.0 or newer) is proposed to you, never set silently.
- It does not generate images, 3D models or sound, and it adds no MCP server for Spline, Rive or Hugging Face. It
  records the licence you give it; it cannot tell whether a licence is real or covers your use.
- A screenshot cannot judge motion quality. `experience-verify` measures frame rate in Chromium (software WebGL in CI,
  so a floor, not a real phone) and judges motion from frames; it does not test real devices, real GPUs or sound.
- In React Native it checks on local simulators and emulators only (never an EAS cloud build or a device cloud).
  Simulator frame numbers are a floor; iOS frame rate needs Instruments on a real device, which it does not run.
