# Changelog — creative

## 1.2.0

**2.5D for product scenes, on the web and in React Native** (the React Native 3D part is experimental):

- `webgl` has two new references with tested code. `depth.md`: layers that move at different speeds, a box with real sides, an isometric picture that
  is taken apart, and a room with an orthographic camera. `depth-react-native.md`: the same with Reanimated, and the room drawn by WebGPU.
- What went wrong while building them is written down: a side seen from its edge catches clicks far away, Playwright's WebKit draws CSS 3D
  flat in screenshots, a point light with a shadow draws the scene up to six more times, and Android cannot turn and squash one view.
- **New default for 3D in React Native:** Three.js on `react-native-webgpu` over a still picture, instead of React Three Fiber on `expo-gl`
  (ADR-0034). An existing `expo-gl` scene can stay, but a minified Android release needs a keep rule or it crashes: see `react-native.md`.
- `experience-verify` knows that Playwright's WebKit pictures show CSS 3D wrongly.
- The skill leaves playable games to the `game` plugin, isometric ones too. Two new evals describe this border.
- Setup recognises `react-native-webgpu`. Run `/creative:setup --refresh` (or `/core:update`) for the changed rules.

## 1.1.3

- Reference texts no longer point to this repository's internal trial names.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 1.1.2

- The motion skill no longer says React Native apps have no token-lint: design 1.2.0 checks React Native styles.

## 1.1.1

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.1.0

**The React Native layer is stable.** The Expo trial ran end to end on an iOS 27.1 simulator: real Gesture Handler
swipes, Reduce Motion on and off, a full reload with Skia, and the `creative-critic` on React Native captures. From this
release the `rn-creative` profile and rule and the React Native references follow ADR-0012's promise too. In React
Native creative still builds on `stack-mobile`, which is experimental, and iOS frame rate stays "not measured" on a
simulator.

`experience-verify`'s React Native reference (`references/react-native.md`) has these fixes from the trial:
- **Recordings on a device with more than one screen** (a foldable such as iPhone Duo) pass `--display=<id>`.
  Without it, `recordVideo` recorded the wrong screen: a file a fraction of a second long, with no error. Every
  recording is now checked for its length before it is used.
- **The Reduce Motion command is verified.** `simctl spawn … defaults write com.apple.Accessibility
  ReduceMotionEnabled` works when the app is cold-started afterwards.
- **A loop that should stop under reduced motion is checked.** Two screenshots of the resting screen, a second apart,
  must be identical, and the resting pose must be the designed one. Stills alone hid a bent resting pose in the trial.
- **Captures the critic needs:** one small and one large phone, light and dark, each moment recorded through to its
  end state with full and reduced motion, and a short screen reader list for the user.

## 1.0.0

**Stable for the web.** From this release the web layer (React, Next.js, Vue, Nuxt) follows the versioning promise of
ADR-0012: skill names and arguments, the `stack.json` profiles, the `creative.budget` keys in
`.claude/ideal-agentic-env.json`, the `ci.yml` block, the managed `asset-budget.mjs` and `assets/PROVENANCE.json`
change only in a major release with a migration note.

- **Evidence.** Three demo projects (Vite + React + React Three Fiber + GSAP, Nuxt + TresJS, Expo) used the plugin end
  to end in the C7 trial. Their findings were fixed in 0.7.0 to 0.7.2 (with design 1.1.0, governance 1.2.0 and 1.2.1,
  stack-web 1.1.2 and 1.1.3). The React demo then re-ran setup and ran its first CI on GitHub green: security scans
  with GSAP's licence exception, `verify --full` with 11 of 11 end-to-end tests, and the evidence artifacts uploaded.
- **React Native stays experimental.** The `rn-creative` profile and rule and the React Native references are outside
  the promise and may change in a minor release, until the Expo trial's gesture, reduce-motion and critic steps run end
  to end on a current iOS runtime. Each of those files now says so.
- No behaviour change from 0.7.2. Nothing to migrate: `/core:update` picks the release up.

## 0.7.2

- **`experience-verify`: performance budgets are reported, not enforced, where WebGL is drawn in software.** GitHub's
  hosted runners have no GPU, so Chromium draws WebGL with SwiftShader on the CPU: the React demo's first CI run measured
  1779 ms of long tasks on desktop (300 ms locally) and failed every time. The spec now reads the WebGL renderer; on a
  software renderer, a route that uses WebGL keeps its frame-rate and long-task numbers in the JSON (with `renderer`
  and `enforced: false`) and shows a warning instead of failing. On a GPU the budgets are enforced as before.
  `EXPERIENCE_VERIFY_PERF=enforce` or `report` overrides the choice.
- **Local runs measure on the GPU.** Headless Chromium also draws WebGL with SwiftShader on a Mac with a GPU, so the
  0.7.x numbers were software numbers everywhere. The spec now asks for Metal on macOS and Direct3D 11 on Windows
  (`EXPERIENCE_VERIFY_GPU=0` keeps Chromium's default); on Linux, pass a GPU flag in `playwright.config`.
- The spec no longer trips the `no-unused-expressions` lint rule. Copy the updated
  `references/experience-verify.spec.ts` into your e2e folder.

## 0.7.1

- **`experience-verify`: the blank-canvas check uses the same "in view" rule as the text checks.** It sampled any
  WebGL canvas with 16 px on screen, so a sliver of a scene at the viewport edge (often one flat colour, such as sky or
  floor) failed as "blank". It now samples a canvas only when at least half of it, or half the viewport, is on screen
  in each axis; a canvas that is blank on screen is still caught at the steps where it is in view. Found when the React
  demo re-ran setup on 0.7.0 (the 1.0 gate). Copy the updated `references/experience-verify.spec.ts` into your e2e folder.

## 0.7.0

Fixes from the C7 trial (a Vite + React, a Nuxt and an Expo demo project; plan §8).

- **The CI evidence step is added again.** design's `ui-verify` upload step made setup skip creative's
  `experience-verify` upload as a duplicate action, although the dry run said it would write it; CI uploaded nothing.
  The shared setup library now tells upload steps apart by artifact name.
- **Setup works before any library exists.** A new `assets` profile always applies, so `/core:init` (which runs this
  setup before kickoff installs anything) now installs the asset check, `assets/PROVENANCE.json` and the asset budget,
  and a note says to run `/creative:setup` again after the libraries and `@playwright/test` arrive. Kickoff, setup and
  experience-verify say the same.
- **The web budgets stay on the web.** `webglContexts`, `fps` and `longTasksMs` now come with the `creative` profile,
  so a React Native app gets only `creative.budget.assets` (ADR-0026).
- **Long-task default 400 ms on desktop** (was 300; one lazy R3F scene measured 293 to 351 ms on a quiet machine).
  An existing value is never changed: a project set up with 0.4.0 to 0.6.0 keeps 300 until you change it.
- **`experience-verify.spec.ts`:**
  - Reduced motion reads the whole page, not only `main`, and checks split kinetic type (an `aria-label` with
    `aria-hidden` pieces) through its pieces. `data-ev-live` (a scrubbed readout) and `data-ev-motion-only` (a
    "scroll to…" instruction) opt text out of the word-for-word comparison; the JSON lists what was opted out.
  - A frame of the strip that is one flat colour fails (a page hidden at load passed every check before), and each
    WebGL canvas in view is sampled at every scroll step, not only at the end. `EXPERIENCE_VERIFY_SCENES` lists routes
    that must render a canvas, so a GPU probe that falls back in headless Chromium no longer passes with nothing
    checked.
  - three.js deprecation notices (`THREE.Clock`, logged by React Three Fiber 9.8 with three r183 and newer) are
    reported, not failed.
  - Frame rate and long tasks are the medians of three runs (`EXPERIENCE_VERIFY_PERF_RUNS`), with the machine's load
    average in the JSON. CPU throttling was checked to start before navigation; it does not slow GPU work.
  - Proven on nine local test pages: each broken variant fails exactly its check, the clean page passes; the 0.6.0
    spec missed the late canvas, the blank start and the missing scene, failed on the Clock notice and was red on the
    clean page.
- **Honest wiring.** experience-verify no longer claims the spec runs in `verify --full` by itself: it says to add a
  `test:e2e` script and re-run the setups (stack-web 1.1.2 notes a missing script; design 1.1.0 ships a
  `playwright.config.ts`).
- **Licences.** `gsap-scrolltrigger.md` and a setup note give the `osv-scanner.toml` exception for GSAP's own licence,
  for the project owner to accept; OFL fonts pass governance 1.2.0's default allowlist (ADR-0025, C7 amendment).
- **Detection:** the `creative` profile also fires on `@tresjs/nuxt`, `@react-three/drei` and `@gsap/react`.
- **React Native:** shared values with `.get()` and `.set()` (Expo SDK 58's React Compiler lint rejects `x.value =`),
  Skia 2.14's immutable paths built with `Skia.PathBuilder`, `expo-battery` for the low-power tier, a TypeScript
  motion-token template with springs and the swipe language, React Native paragraphs in art-direction, kickoff and the
  plan template, a contact-sheet command, a cold-start note for Skia in Expo Go and Xcode 27's missing `Simulator.app`.
- **References:** R3F shadows with three r183+ (`shadows="percentage"`), TresJS's tone mapping and the weight of the
  `@tresjs/nuxt` module, the Nuxt lazy-chunk name, the headless GPU-probe override, Vue's `:global(html.js .reveal)`
  with a failsafe, provenance for agent-written and template assets and npm fonts. Interviews skip what `DESIGN.md`
  already answers.

## 0.6.0

- New profile `rn-creative` and rule `rn-creative.md` for React Native and Expo packages that use
  `react-native-reanimated`, `react-native-gesture-handler`, `@shopify/react-native-skia`, `@react-three/fiber`,
  `expo-gl`, `rive-react-native`, `@rive-app/react-native` or `lottie-react-native`: animation on the UI thread with
  shared values (never React state or JavaScript-thread loops), small worklets with `scheduleOnRN`, gestures that
  write shared values, Skia for 2D drawing and shaders, `@react-three/fiber/native` on `expo-gl` with one canvas per
  focused screen and disposal, Rive and Lottie paused when unseen, reduced motion with the same end state, a
  low-power tier, time-based motion for 60 and 120 Hz, and values from the theme module. The `creative`, `motion` and
  `webgl` profiles still never fire in React Native packages; tests prove both directions, monorepos included.
- `motion` and `webgl` gain `references/react-native.md` (tool choice, Reanimated 4 with `react-native-worklets`,
  Gesture Handler 3's hook API, Skia, React Three Fiber's native entry, Rive's Nitro runtime `@rive-app/react-native`
  and Lottie, checked on 2026-12-13), and their descriptions name React Native.
- `experience-verify` in React Native: `references/react-native.md` replaces the web checks with
  `stack-mobile:device-verify` screenshots (when stack-mobile is installed; otherwise it says so), simulator and
  emulator recordings with frames from `ffmpeg`, the same moments with reduce motion on, Android's dropped-frame stats
  from `dumpsys gfxinfo`, and gesture alternatives. Local simulators only.
- `experience-build` and `setup` know React Native packages. New eval `motion-trigger-rn-tr`: a Turkish Reanimated and
  Gesture Handler card swipe in an Expo app, with stack-mobile installed, fires `creative:motion`.
- Run `/creative:setup` (or `/core:update`) in a React Native app to get the rule; it is a new file, so `--refresh`
  is not needed ([ADR-0026](../../docs/adr/0026-creative-react-native.md)).

## 0.5.0

- New skill `assets` (user-invoked: `/creative:assets`): a fit check of each asset against DESIGN.md's Creative
  direction, a provenance record in `assets/PROVENANCE.json` (source, author or model, licence, date, `ai`; an
  AI-generated asset also records its model and prompt; fonts included), and optimization recipes with free,
  open-source CLIs, checked on 2026-12-13: `gltf-transform optimize` (4.5.1) with meshopt or Draco and KTX2 textures,
  gltfpack, KTX-Software's `ktx create` (ETC1S and UASTC), `avifenc` and `cwebp` with art-directed crops,
  `fonttools subset` to WOFF2 with `font-display`, and Rive and dotLottie sizes. AI generation stays with the user,
  outside the plugin: no generation API, MCP server or paid service. References: `provenance.md` (the schema and
  licence notes), `optimize.md` and `ai-assets.md`.
- New managed script `.github/scripts/asset-budget.mjs`, installed by `setup` and run in `verify --full`, so CI
  enforces it. For every asset added or changed since the base branch (`--all`: every tracked asset) it fails on a
  missing or incomplete provenance record, a texture over `textureMaxPx` or `textureMaxKb`, a PNG, JPEG, WebP, AVIF,
  TGA or BMP texture in a 3D folder (ship KTX2), a `.glb` or `.gltf` over `glbMaxKb`, a font over `fontMaxKb`, and a
  Git LFS pointer it cannot measure. Exceptions go in `creative.budget.assets.allow` with a reason and lift budget
  rules only; a missing provenance record has no exception. Broken settings or a broken provenance file fail
  closed.
- `setup` adds `creative.budget.assets` (`provenance`, `textureMaxPx` 2048, `textureMaxKb` 2048, `glbMaxKb` 4096,
  `fontMaxKb` 150) and creates `assets/PROVENANCE.json` when it is missing. Settings objects are now merged add-only
  at every depth (the shared `stack-lib.mjs`), so a project that already has `creative.budget` from 0.4.0 gets
  `creative.budget.assets` without any existing value changing. Run `/creative:setup` with `--refresh` (or
  `/core:update`) to get them.

## 0.4.0

- New skill `experience-verify` (automatic): runs `design:ui-verify` first, then a Playwright spec,
  `references/experience-verify.spec.ts`, that the project copies next to ui-verify's and that also runs in CI. Per
  route it saves a frame strip at 0, 25, 50, 75 and 100 % scroll and a video for desktop and mobile, and fails on:
  console errors or WebGL warnings; more WebGL contexts at once than `creative.budget.webglContexts`; a blank WebGL
  canvas (pixel variance); main-content text hidden under `prefers-reduced-motion: reduce` or missing compared with
  full motion; PageDown, End, Home or the wheel not scrolling; CLS of 0.1 or more; a median frame rate under
  `creative.budget.fps` (desktop, and mobile with 4x CPU throttling); long tasks over `creative.budget.longTasksMs`.
  Hover, drag, cursor and gestures are explored in the built-in browser when it is available; otherwise the skill
  says they were not checked. Proven on a local demo: hidden content under reduced motion, two WebGL contexts, a
  blank canvas, a scroll hijack, a janky main thread and a console error with a layout shift each turn their check
  red, and a clean scene passes.
- New agent `creative-critic` (read-only: Read, Glob, Grep): scores frame strips and screenshots against DESIGN.md's
  Creative direction and the quality bar on ten dimensions, 1–5 with evidence, names clichés, ranks findings as must
  fix, should fix or polish, and lists what still images cannot show. `experience-verify` loops verify → critic →
  targeted fix → verify for three rounds at most and reports what remains.
- `setup` adds the `creative.budget` defaults to `.claude/ideal-agentic-env.json` (webglContexts 1, fps 50 and 30,
  longTasksMs 300 and 1200; an existing value is never changed) and, with `@playwright/test`, a CI step after
  `verify --full` that uploads `artifacts/experience/` as the `experience-verify` artifact. Run `/creative:setup`
  with `--refresh` (or `/core:update`) to get them.
- `experience-build`, `motion` and `webgl` now finish with `experience-verify` instead of a manual check.
- Eval: `experience-verify-trigger` (Turkish, a finished GSAP and React Three Fiber launch page); `off-topic` also
  checks that `experience-verify` does not start.

## 0.3.0

- New skill `webgl` (automatic): a gate first (3D only when depth, light or manipulation does a job nothing lighter
  can), then the tool for the project: Three.js, React Three Fiber with Drei for React and Next, TresJS or a plain
  Three.js composable for Vue and Nuxt (never a React-only library in Vue), GLSL, Spline, Theatre.js and WebGPU.
  It plans quality tiers, the fallback, budgets and token colours before code, and checks draw calls, memory after
  navigation and the fallback in the browser. References: `three-lifecycle.md`, `r3f-drei.md`, `vue-three.md`,
  `glsl-patterns.md`, `performance-tiers.md`, `spline.md`, `theatre.md` and `webgpu.md`.
  Library facts checked on 2026-12-13: three r187 (about 195 KB gzip for the WebGL build); React Three Fiber 9.8 and
  Drei 10.7 on React 19; TresJS 5.12 with `@tresjs/nuxt` 5.10; the Spline runtime is about 640 KB gzip; Theatre.js
  has had no release since 0.7.2 (May 2024) and `@theatre/r3f` needs R3F 8, so it is **optional**; WebGPURenderer
  falls back to WebGL 2, and WebGL stays the default.
- New rule `webgl.md` with a `webgl` profile in `stack.json`, detected by three, @react-three/fiber, @react-three/drei,
  @tresjs/core, @tresjs/nuxt, @theatre/core and @splinetool/* (not in React Native projects). It covers disposal, one
  WebGL context, a DPR cap, on-demand rendering or pausing when off screen or hidden, lazy loading per route, a
  fallback, a simpler mobile scene, a draw-call budget, colours from the token file and no React-only library in Vue.
  Run `/creative:setup` with `--refresh` (or `/core:update`) to install it.
- `experience-build` hands 3D, canvas and shader work to `webgl`.
- A lazy 3D chunk can fail stack-web's `largestChunkKb` (Three.js alone is close to the 200 KB default). stack-web
  1.1.0 adds a separate, explicit `web.budget.lazyChunks` budget; the skill proposes it instead of raising the main
  budget.
- Evals: `webgl-trigger` (English, React Three Fiber) and `webgl-trigger-tr` (Turkish, Nuxt and TresJS); `off-topic`
  also checks that `webgl` does not start.

## 0.2.0

- New skill `motion` (automatic): picks the tool for each animation job (CSS and the Web Animations API, Motion for
  React and Vue, GSAP with ScrollTrigger, Lenis, Rive), takes durations, easings, staggers and distances from the
  motion tokens, and builds a reduced-motion version with the same end state (`gsap.matchMedia`,
  `MotionConfig reducedMotion="user"`). References: `gsap-scrolltrigger.md`, `motion-react-vue.md`, `lenis.md`,
  `rive.md`, `kinetic-type.md` and `framework-lifecycle.md` (React, Vue, Next and Nuxt cleanup and SSR pitfalls).
  Library facts checked on 2026-12-13: GSAP and all its plugins are free under GSAP's own licence since 3.13;
  `motion/react` and `motion-v`; `lenis` with `lenis/react` and `lenis/vue`; no official Rive runtime for Vue.
- New rule `motion.md` with a `motion` profile in `stack.json`, detected by gsap, @gsap/react, motion, framer-motion,
  motion-v, lenis and @rive-app/* (not in React Native projects). It covers cleanup on unmount, client-only code,
  ScrollTrigger refresh and the Lenis integration, transform and opacity, one library per property, distances from
  tokens (a `"-24px"` string fails design's token-lint), reduced motion, no motion while reading and no delayed input.
  Run `/creative:setup` with `--refresh` (or `/core:update`) to install it.
- `experience-build` hands the animation work to `motion`.
- `/core:plugins` and `/core:update` now know `creative` (core 1.8.0), so it no longer needs a manual install and setup.
- Evals: `motion-trigger` (Turkish); `off-topic` also checks that a quick GSAP question does not start `motion`.

## 0.1.0

- New experimental plugin for art-directed digital experiences on the web, depending on `core` and `design`
  ([ADR-0025](../../docs/adr/0025-creative-plugin.md), [plan](../../docs/plans/2026-12-creative.md) C1).
- Stack contract with the `creative` profile, detected by gsap, motion, framer-motion, motion-v, lenis, three,
  @react-three/fiber, @tresjs/core, @theatre/core, @rive-app/* and @splinetool/* (not in React Native projects).
- Rule: `creative.md`.
- Skills:
  - `setup`
  - `art-direction`: with references for visual languages, creative clichés, typography and composition, the quality
    bar, the Creative direction template and motion tokens.
  - `kickoff`: with the experience plan template.
  - `experience-build`
- Evals: `experience-build-trigger` (English and Turkish), `ui-build-boundary` (a settings form stays with
  `design:ui-build`), `off-topic`.
