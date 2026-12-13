# Changelog — creative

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
