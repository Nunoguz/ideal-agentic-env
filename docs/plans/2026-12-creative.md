# Plan: creative plugin (art-directed digital experiences on the web)

- **Status:** In progress. C1 (creative 0.1.0), C2 (0.2.0), C3 (0.3.0), C4 (0.4.0), C5 (0.5.0) and C6 (0.6.0) are done; C7 is done: trial, fix PR (0.7.0) and the 1.0 decision (§8). The 1.0.0 release follows once a web demo runs green on 0.7.0.
- **Date:** 2026-12-13
- **Audience:** a Claude Code session that implements one phase of this plan in this repository
- **Scope:** a new experimental `creative` plugin in seven phases (C1–C7), each in its own session and pull request
- **Decision record:** [ADR-0025](../adr/0025-creative-plugin.md), [ADR-0026](../adr/0026-creative-react-native.md) (React Native)

## 0. How to use this plan

1. Read `CLAUDE.md`, ADR-0006, ADR-0010, ADR-0012, ADR-0014, ADR-0015 and ADR-0025, and the `design` plugin: `creative`
   builds on it and never copies it.
2. Re-check every fact in §7 that your phase relies on. Animation and 3D libraries change their packages, licences and
   APIs often.
3. Work one phase per session and per PR, in order. Branch from an up-to-date `main` (`feat/creative-<area>`),
   Conventional Commits (`feat(creative): …`), `npm run check` green before every commit.
4. Restate the phase's short plan to the owner before starting it. Decisions are in §2; do not re-ask them.
5. Push, open the PR and wait for every check. Ask the owner before running the billed `npm run evals`.
6. After a PR merges, tick its boxes in §9.

## 1. Why

The marketplace has a good **product UI** layer: `design` (DESIGN.md, tokens, token-lint, ui-verify, design-critic)
and `stack-web` (React, Vue, Next and Nuxt rules, bundle budgets). What it lacks is the **expressive digital
experience** side: art direction, kinetic typography, scroll storytelling with GSAP and ScrollTrigger, Three.js, React
Three Fiber and GLSL, Rive, an interaction and motion language. And all of it delivered on the principle that a visual
effect is not quality: accessible, fast and production-ready.

The owner's long master instruction text and five draft skills are the source of this plan. Their content goes into
skills, path-scoped rules and `references/` files, never into always-on context.

## 2. Decisions (2026-12-13)

Decided before implementation started. Do not ask them again.

1. **A new `creative` plugin that depends on `design`** (`dependencies: ["core", "design"]`), experimental 0.x.
   `design` 1.x stays untouched; if a change is ever needed, it is a backward-compatible minor.
2. **React Native comes in its own phase (C6).** The first releases target the web: React (with Next.js) and Vue (with
   Nuxt) are first-class.
3. **The master text never goes into always-on context.** It is split into skills (workflow), path-scoped rules (loaded
   when creative files are open) and `references/` files (read on demand). The only always-on cost is the descriptions
   of model-invocable skills and agents, at most ~900 tokens, enforced by `validate.mjs`.
4. **AI-generated assets: records and optimization only.** Generation happens outside; the plugin gives a provenance
   record, an art-direction fit check and an optimization pipeline. No Hugging Face, Spline or Rive MCP server is added
   (admission policy; reasons in ADR-0025).

## 3. Mapping the owner's drafts

| Owner's draft | In the plugin | Invocation |
| --- | --- | --- |
| 01 creative-art-direction | `creative:art-direction`: a "Creative direction" section on top of `design-direction`, with a visual research step | `/creative:art-direction` (user-only) |
| Project kickoff prompt | `creative:kickoff`: discovery → art direction → technical plan → `docs/experience/<name>.md` | `/creative:kickoff` (user-only) |
| 02 experimental-ui | `creative:experience-build`: composition, typography, interaction; hands off to motion and webgl | automatic |
| 03 motion-design | `creative:motion` | automatic |
| 04 webgl-development | `creative:webgl` (Three, R3F and Drei, TresJS or plain Three in Vue, GLSL, Spline, Theatre.js) | automatic |
| 05 visual-quality-assurance | `creative:experience-verify` and the read-only `creative-critic` agent | automatic |
| (new) | `creative:assets`: provenance, KTX2, Draco and meshopt, AVIF, font subsetting | `/creative:assets` (user-only) |
| (new) | `creative:setup`: applies the `stack.json` contract | `/creative:setup` (user-only) |

The drafts' `.claude/skills/...` paths become plugin skills: they are not copied into each project, and `/core:update`
updates them. Sections of the master text: §2–3 and §6 go to the art-direction and experience-build references; §5 and
§7 to motion; §5.2 to webgl; §9–12 to path-scoped rules; §13 to kickoff; §14–15 to experience-verify and the critic;
§16–17 to the rules.

**The routing boundary matters.** `design:ui-build` is for product UI (forms, tables, settings, dashboards).
`creative:experience-build` is for expressive surfaces (landing, campaign, portfolio, storytelling, immersive scenes).
Evals prove it in both directions.

## 4. Target layout

```
plugins/creative/
  .claude-plugin/plugin.json      # dependencies: core, design; engines >=2.1.332
  stack.json                      # profiles: creative, motion, webgl (C6: rn-creative)
  rules/creative.md motion.md webgl.md
  skills/setup/ art-direction/ kickoff/ experience-build/ motion/ webgl/ experience-verify/ assets/
  agents/creative-critic.md       # tools: Read, Glob, Grep
  ci/experience-artifacts.yml     # video, frame strip and report as artifacts
  evals/<skill>-trigger/ ... off-topic/ ui-build-boundary/
```

`stack.json` profiles are detected by dependency: `gsap`, `motion`, `framer-motion`, `motion-v`, `lenis`, `three`,
`@react-three/fiber`, `@tresjs/core`, `@rive-app/*`, `@theatre/core`, `@splinetool/*`. Rules load only for those
packages' files. Setup's code is the shared `shared/stack-setup.mjs` with its `stack-lib.mjs` and `scaffold-lib.mjs`
copies, listed in `shared/manifest.json` and written by `npm run sync`.

## 5. Phases (one session and one PR each)

The order is C1 → C2 → C3 → C4 → C5 → C6 → C7. C2 and C3 do not depend on each other and may run in parallel sessions,
but both change `plugin.json`'s version, the CHANGELOG and `stack.json`, so the second one needs a rebase.

### C1: foundation (creative 0.1.0)

- **ADR-0025** "creative plugin": why a separate plugin, the dependency on `design`, the always-on budget, React Native
  deferred, no MCP servers (Spline, Rive, Hugging Face: runtime libraries and CLIs are enough), the AI asset policy,
  the library selection principle (no dependency because it is popular; one animation system per property).
- This plan, `docs/PLAN.md` §4.8 and a §8 entry, the root README catalog row, the `.claude-plugin/marketplace.json`
  entry.
- `creative:setup` (user-only), `stack.json` (profile `creative`) and `rules/creative.md`: the quality bar in short, no
  effect without a purpose, no scroll hijacking, essential information never only in an animation or on hover, a touch
  alternative, one animation system per property.
- `creative:art-direction` (user-only): an interview (emotion, audience, signature moment), **visual research** (with
  the built-in browser or WebFetch; never pretend to have studied a reference it could not open), two proposed
  directions, a "Creative direction" section in DESIGN.md (concept, visual keywords, type system, texture and shape
  language, composition principles, **motion language** and **interaction language**), motion tokens (duration, easing,
  stagger) in the token file. References: `directions.md` (the visual languages of master §3: when each fits, its
  risks), `creative-cliches.md` (award-site defaults: a 0→100 counting preloader, split-text reveals everywhere, a blob
  that follows the cursor, random noise gradients, smooth scroll without a reason…), `typography-composition.md`
  (master §6), `quality-bar.md` (master §15; the critic uses it too).
- `creative:kickoff` (user-only): the kickoff prompt as a procedure. It studies the project, proposes art direction if
  there is none, and writes `docs/experience/<name>.md` (key moments, technology choice and why, mobile strategy,
  performance budget, stages).
- `creative:experience-build` (model-invocable): reads DESIGN.md and the experience plan; composition, typography and
  interaction principles; respects the existing architecture (master §9); separates layers (layout, presentation,
  interaction, animation, 3D, tokens); builds in stages; ends with experience-verify (until C4: `design:ui-verify` plus
  a manual reduced-motion and keyboard check).
- **Token-lint interaction:** scene colours are read from a token file such as `tokens.ts` (covered by
  `design.tokenFiles`); shader files (`.glsl`, `.vert`, `.frag`, `.wgsl`) are outside `uiGlobs`. If C1 finds a real
  conflict, `design` gains `design.ignoreGlobs` in a minor; if not, `design` does not change.
  **Result:** no conflict (§8), `design` unchanged.
- Evals: `experience-build-trigger` (an English and a Turkish prompt), `ui-build-boundary` (a settings form fires
  `design:ui-build`, not `creative:experience-build`), `off-topic`.

### C2: motion system (0.2.0)

- `creative:motion` (model-invocable): GSAP and ScrollTrigger, Motion, CSS and WAAPI, Lenis, Rive; which one for which
  job (master §5.1 table); timing and easing language from DESIGN.md; a reduced-motion strategy (`gsap.matchMedia`, the
  same end state).
- `rules/motion.md` (profile `motion`): lifecycle cleanup (React: `useGSAP` or `gsap.context().revert()`; Vue:
  `onScopeDispose` or `onUnmounted` with a context), ScrollTrigger `refresh` and the Lenis integration, transform and
  opacity, never two libraries driving one property, no motion while reading, no animation that delays input.
- References: `gsap-scrolltrigger.md`, `motion-react-vue.md` (`motion/react`, `motion-v` for Vue), `lenis.md`,
  `rive.md` (`@rive-app/canvas` and the React runtime, state machines, the canvas runtime in Vue), `kinetic-type.md`,
  `framework-lifecycle.md` (React, Vue, Next and Nuxt SSR pitfalls: hydration, `window` access, client-only).
- Motion distances: GSAP takes unitless numbers as pixels and token-lint does not see them, while a `"-24px"` string
  fails it (§8). The skill takes distances from motion or spacing tokens.
- core minor: `/core:plugins` and `/core:update` know `creative` (today `bootstrap.mjs` rejects unknown plugin names,
  so the plugin is installed by hand and its setup run by hand).
- Eval: `motion-trigger`.

### C3: 3D and WebGL (0.3.0)

- `creative:webgl` (model-invocable): Three.js, R3F with Drei (React), TresJS or a plain Three composable in Vue (a
  React-only library is never forced onto Vue), GLSL, Spline (when visual authoring is more efficient), Theatre.js (a
  scene with a timeline). A gate: no 3D unless it adds something meaningful to the experience.
- `rules/webgl.md` (profile `webgl`): `dispose()` (geometry, material, texture, render target, renderer), one WebGL
  context, a DPR cap, `frameloop="demand"` or pausing when hidden (IntersectionObserver, `visibilitychange`), lazy
  loading per route, a fallback without WebGL or on a weak GPU, a simpler scene on mobile, a draw call budget.
- References: `three-lifecycle.md`, `r3f-drei.md`, `vue-three.md`, `glsl-patterns.md` (noise, distortion, post-processing,
  precision), `performance-tiers.md` (desktop and mobile quality tiers, GPU detection in the style of `detect-gpu`),
  `spline.md`, `theatre.md`, `webgpu.md` (WebGPURenderer and TSL: when, and the fallback).
- Fit with `stack-web`'s bundle budget: 3D dependencies belong in a separate lazy chunk. If `bundle-budget.mjs` cannot
  tell lazy chunks apart, `stack-web` gains `web.budget.lazyChunks` in a minor (a separate budget, not a higher one).
  The budget is never raised silently.
- Eval: `webgl-trigger`.

### C4: experience verification (0.4.0)

- `creative:experience-verify` (model-invocable): runs `design:ui-verify` (375 and 1280 px, light and dark, axe), then:
  - **Repeatable evidence (Playwright, also in CI):** `references/experience-verify.spec.ts`: a frame strip at scroll
    steps (0, 25, 50, 75, 100 %), a Playwright video; under `prefers-reduced-motion: reduce` the content is visible and
    the end state is the same (no `opacity: 0` or hidden text left in the main content); no console errors or WebGL
    warnings; WebGL contexts per route ≤ `creative.budget.webglContexts` (default 1); the canvas is not blank (pixel
    variance); keyboard scrolling works (no scroll hijacking); CLS < 0.1; median FPS measured with rAF under mobile
    emulation and 4× CPU throttling ≥ `creative.budget.fps` (desktop 50, mobile 30); total long tasks under budget.
  - **Exploration:** when the built-in browser is available (`mcp__Claude_Browser__*` in the desktop app), hover, drag,
    cursor and gesture interactions are tried live; when it is not, the limit is stated.
- `agents/creative-critic.md` (Read, Glob, Grep): scores frame strips and screenshots against DESIGN.md's Creative
  direction and `quality-bar.md` (identity, composition, typography, motion, interaction, originality, consistency,
  responsiveness, performance, engineering; 1–5 with evidence), finds generic and cliché choices, sorts findings into
  must fix, should fix and polish, and says what a still image cannot judge. It never approves its own work.
- Loop: verify → critic → targeted fix → again (a few rounds at most; report what remains).
- `ci/experience-artifacts.yml`: video, frame strip and report as artifacts (the pattern of design's
  `ui-verify-artifacts.yml`).
- The `creative.budget` setting goes into `.claude/ideal-agentic-env.json` through setup (a protected file; ask first).
- Eval: `experience-verify-trigger`.

### C5: assets and the law layer (0.5.0)

- `creative:assets` (user-only): a fit check against the art direction, optimization recipes (glTF with
  `gltf-transform`: Draco or meshopt; textures as KTX2/Basis; images as AVIF or WebP with the right crops; font subsets
  and `font-display`; Rive and Lottie sizes), a workflow for AI-generated assets (the user generates; prompt, model and
  licence are recorded).
- **Provenance record:** `assets/PROVENANCE.json` (file → source, author or model, licence, date, AI or not). Font
  licences included.
- **`asset-budget.mjs`** (a managed script in `verify.full`, with a `*.test.mjs` covering the block and allow paths):
  maximum texture size and bytes, `.glb` size, uncompressed textures in 3D folders, font file size, and **a new asset
  without a provenance record turns red**. Thresholds in `creative.budget.assets`.
- This is the CI counterpart of the "must never happen" list (CLAUDE.md's layering rule): unlicensed assets, textures
  over budget, content that disappears under reduced motion (the C4 spec in CI), more than one WebGL context (C4).

### C6: React Native creative layer (0.6.0)

- An `rn-creative` profile in `stack.json` (react-native or expo with reanimated, skia, r3f, rive-react-native or
  lottie).
- `rules/rn-creative.md`: Reanimated worklets on the UI thread, Gesture Handler, Skia, `@react-three/fiber/native` with
  `expo-gl`, Rive for React Native, `useReducedMotion`, a low-power device tier, 60 and 120 Hz.
- `references/react-native.md` for the motion and webgl skills; experience-verify takes device screenshots and a
  recording with `stack-mobile:device-verify`.
- An ADR amendment (or ADR-0026): the React Native scope and the boundary with stack-mobile. Eval: a Turkish React
  Native animation request → `creative:motion`.
  **Result:** [ADR-0026](../adr/0026-creative-react-native.md), the eval `motion-trigger-rn-tr`, facts in §8.

### C7: real-world trial and maturity (the owner's work plus a small fix PR)

- End to end in one React project (Vite or Next) and one Vue project (Nuxt): `/creative:setup` → `art-direction` →
  `kickoff` → one experience → `experience-verify` and the critic → CI.
- Creative checks in `LIVE-CHECKS.md`; fixes for what the trial finds; the 1.0 decision (ADR-0012's maturity promise).

## 6. Rules for every PR

- Branch from `main`, Conventional Commits (`feat(creative): …`), `npm run check` green before every commit.
- Every version bump adds a CHANGELOG section; the version lives only in `plugin.json`. The README status line matches
  the version.
- A skill's `name` equals its directory; its `description` says when to use it with trigger phrases, at most 1024
  characters, with no `" #"` or `": "`.
- Every model-invocable skill has a trigger eval; the always-on total in `npm run validate`'s output stays ≤ 900.
- Skills propose adding a library and ask the user; the 14-day cooldown applies (the upgrade-deps policy).
- No hooks (none are needed); if one is ever added, it decides fail-open or fail-closed and has tests for both paths.
- Repository content in English; Turkish only in eval prompts.

## 7. Facts to re-check during implementation

Not verified on 2026-12-13. Re-check the ones your phase relies on, and date them in the references you write.

- The GSAP licence, and whether its plugins (SplitText, MorphSVG, ScrollSmoother) are free.
- The `motion` package names (`motion/react`; `motion-v` for Vue).
- The `lenis` package name and its ScrollTrigger integration.
- TresJS's current version and its Nuxt module. (Checked in C3, §8.)
- Theatre.js maintenance (if weak, mark it optional). (Checked in C3: weak, optional, §8.)
- Rive's web and React runtime packages and their Vue support.
- The Spline runtime's size. (Checked in C3, §8.)
- The maturity of Three.js WebGPURenderer and TSL. (Checked in C3, §8.)
- How `stack-web`'s `bundle-budget.mjs` counts lazy chunks. (Checked in C3, §8.)
- Reanimated 3 or 4 and the worklets package, Gesture Handler's API, Skia, React Three Fiber's native entry and
  `expo-gl`, Rive's React Native runtime package. (Checked in C6, §8.)

## 8. Findings

- **Token-lint and 3D scenes (C1, 2026-12-13).** Tried with design's `token-lint.mjs` in a scratch repository: an R3F
  scene in `.tsx` whose colours come from `src/styles/tokens.ts` (hex values in the token file), an inline GLSL vertex
  shader with `#define`, and a `.frag` file. Result: 0 findings. A `color="#ff0000"` literal in the scene is still
  flagged. Shader files are outside `uiGlobs`, and the token file is inside `tokenFiles`. No conflict, so `design` does
  not change and `design.ignoreGlobs` is not needed. Two notes for later phases: Three.js cannot parse
  `var(--color-…)`, so scenes read colours from a TypeScript token file or from `getComputedStyle` at runtime; GSAP
  distances written as `"-24px"` strings fail token-lint while unitless numbers pass (C2 takes them from tokens).
- **core does not know `creative` yet (C1).** `bootstrap.mjs` lists the plugins `/core:plugins` and `/core:update`
  handle; an unknown name is rejected. Until the core minor in C2, install with
  `claude plugin install creative@ideal-agentic-env --scope project` and run `/creative:setup` by hand. **Resolved in C2:** core 1.8.0 lists `creative` (never detected, offered unticked; picking it also brings
  `design`, whose setup runs first).
- **Library facts for motion (C2, 2026-12-13).** GSAP 3.13 and newer ship every plugin (SplitText, MorphSVG,
  ScrollSmoother…) free in the public `gsap` package under GSAP's own "Standard No Charge" licence, which excludes
  Webflow-competing visual builders. Motion for React is `motion` imported from `motion/react` (React 18.2+); Vue is
  `motion-v` (with `motion-v/nuxt`). Lenis is `lenis` (`@studio-freight/*` is deprecated) with `lenis/react` and
  `lenis/vue`; with ScrollTrigger, GSAP's ticker drives `lenis.raf` and `autoRaf` stays off. Rive has no official Vue
  runtime: Vue uses `@rive-app/canvas`. Design's token-lint flags lengths (px, rem, em) and colours, not durations or
  easings; the motion skill takes distances as numbers from `tokens.ts`.

- **Library facts for 3D (C3, 2026-12-13).** Checked with `npm view` and gzip measurements of the published builds on
  jsDelivr unless a link says otherwise.
  - **Three.js** r187 (`three@0.187.0`): `three.module.min.js` with `three.core.min.js` is about 195 KB gzip; the
    WebGPU build (`three.webgpu.min.js` with the core) about 228 KB.
  - **TresJS:** `@tresjs/core` 5.12.0 (Vue `>=3.4`), `@tresjs/cientos` 5.13.0, `@tresjs/post-processing` 3.14.0, and
    the Nuxt module `@tresjs/nuxt` 5.10.0 (`npx nuxi module add tresjs`, Nuxt 4 support,
    [nuxt.com/modules/tresjs](https://nuxt.com/modules/tresjs), [github.com/Tresjs/nuxt](https://github.com/Tresjs/nuxt)).
    `TresCanvas` has `renderMode: 'always' | 'on-demand' | 'manual'` and `dpr`; per-frame work goes through
    `useLoop`; `@tresjs/core/webgpu` is a separate entry (read from the 5.12.0 type definitions).
  - **Theatre.js is weak, so it is optional.** `@theatre/core`, `/studio` and `/r3f` are at 0.7.2 (May 2024); the
    public repository's last commit (April 2024) announces 1.0 and says development moved to a private repository
    ([github.com/theatre-js/theatre](https://github.com/theatre-js/theatre)). `@theatre/r3f` requires
    `@react-three/fiber ^8`, so it does not work with R3F 9 and React 19. The studio is AGPL-3.0-only, the core
    Apache-2.0. The skill proposes Theatre.js only on request and prefers a GSAP timeline.
  - **Spline runtime size:** `@splinetool/runtime` 2.0.248 is about 640 KB gzip in full (`build/runtime.cjs`, 2.4 MB
    raw); its ESM entry (37 KB gzip) loads the rest as chunks, and physics (`physics.js` and a 1.5 MB `physics.wasm`)
    loads separately. The `.splinecode` scene comes on top. The package has no licence field.
    `@splinetool/react-spline` 4.2.0 has a `/next` entry; there is no official Vue component.
  - **WebGPURenderer and TSL:** `three/webgpu` and `three/tsl`. The renderer falls back to WebGL 2; compute does not
    run there ([three.js manual](https://threejs.org/manual/en/webgpurenderer),
    [three.js forum](https://discourse.threejs.org/t/tsl-and-webgl2-vs-webgpu/87974)). WebGPU ships in Chrome and
    Edge, Safari 26, Firefox 141 on Windows and 145 on Apple-silicon macOS; Linux, Android Firefox and Intel Macs are
    in progress ([web.dev](https://web.dev/blog/webgpu-supported-major-browsers)). Sources disagree on production
    readiness, so `WebGLRenderer` stays the default and WebGPU is chosen for compute or scale.
  - **React:** `@react-three/fiber` 9.8.2 (React `>=19 <19.4`), `@react-three/drei` 10.7.9. GPU tiers:
    `@pmndrs/detect-gpu` 6.0.34 replaces `detect-gpu` (last release 5.0.70, February 2025); its benchmark data comes
    from unpkg unless `benchmarksURL` points elsewhere.
- **Bundle budget and lazy chunks (C3).** `bundle-budget.mjs` (stack-web 1.0.2) counts every `.js` file of a build
  output the same way: a lazy chunk counts toward `largestChunkKb` and `totalJsKb` like the entry chunk. A lazy chunk
  with Three.js alone is about 195 KB gzip, so a scene with R3F or TresJS fails the default 200 KB chunk budget even
  when it is correctly split. stack-web 1.1.0 adds `web.budget.lazyChunks` (`match`, `largestChunkKb`, `totalKb`, all
  required, no default): matched files are measured against it instead of the main budget, a matched file that an
  HTML page of the build loads at once fails, and an incomplete setting fails. Bundlers that give async chunks only
  hashed names (Next.js) need a stable chunk name before a pattern can match.

- **Experience verification (C4, 2026-12-13).** Proven with `@playwright/test` 1.65.1 and Chromium on a local demo (a
  raw WebGL shader and scroll reveals, nothing from the network). Each broken variant failed exactly its check and
  nothing else: text left at opacity 0 under reduced motion, a second live WebGL context, a canvas cleared to one
  colour, `wheel` and `keydown` listeners calling `preventDefault`, a 45 ms busy loop per frame (20 fps, over 5 s
  of long tasks) and a console error with a late banner (CLS 0.23). The clean page passed every check (60 fps,
  CLS 0, luminance deviation about 28). What the spec has to work around:
  - Software WebGL prints "GPU stall due to ReadPixels" whenever the spec takes a screenshot, so that warning is
    ignored. Playwright already starts Chromium with `--enable-unsafe-swiftshader`, so CI gets WebGL without a flag.
  - Keyboard scrolling is animated: a check that reads `scrollY` as soon as it moves lets the next key land mid-way
    (Home seemed broken). The spec waits until the position holds still.
  - A throwaway feature-detection canvas (`WebGL.isWebGL2Available`) creates a context; only canvases attached to
    the document count against `webglContexts`.
  - Reduced motion is judged per text node while it is in view, in half-viewport steps, because scrubbed reveals are
    legitimately hidden off screen; split-text output is compared as text, not as nodes.
  - Invisible elements never count as layout shift, so a banner that pushes text still at opacity 0 scores CLS 0.
- **Eval subsets (C4).** `claude plugin eval --case <glob>` (2.1.334) takes one glob: `*` works, braces and
  character classes do not, and a repeated `--case` keeps only the last. Checked for free with a model name that does
  not exist. `scripts/evals.mjs --cases a,b` therefore runs one `claude plugin eval` per case; the `evals` workflow
  has a matching `cases` input.

- **Asset tools and the law layer (C5, 2026-12-13).** Checked against the tools' sources and docs:
  `@gltf-transform/cli` 4.5.1: `optimize` takes `--compress draco|meshopt|quantize|false` (default meshopt),
  `--texture-compress ktx2|webp|avif|auto|false` (default auto), `--texture-size` (default 2048) and `--simplify`
  (default on); its KTX2 path (and the `etc1s` and `uastc` commands) calls KTX-Software's `toktx`, while
  KTX-Software's current docs describe `ktx create` (`--encode basis-lz` or `uastc-ldr-4x4`; bare `uastc` is a
  deprecated alias). gltfpack 1.3.0 (`-cc`, `-tc`, `-si`) recommends the native binary for texture compression.
  fontTools documents `fonttools subset` (`--flavor=woff2` needs brotli). The dotLottie web player is
  `@lottiefiles/dotlottie-web` 0.83.2. Two findings in our own code:
  - **Nested settings were never added.** The shared `planConfig` merged plugin-owned settings objects one level
    deep, so a project with `creative.budget` from 0.4.0 would never get `creative.budget.assets`. It now adds missing
    keys at every depth and still never changes a value (`stack-lib.mjs`; every plugin with settings benefits).
  - **What counts as an asset** is decided by extension (images, KTX2 and other GPU textures, models, fonts, Rive,
    dotLottie, audio, video). A Lottie `.json` cannot be told apart from other JSON, so it is recorded but not
    checked. Build output, tests, Playwright snapshots and `docs/` are ignored; `creative.budget.assets.ignore` adds
    more.

- **React Native libraries (C6, 2026-12-13).** Checked with `npm view` and the published packages (README, type
  definitions, native sources), and against Expo SDK 58's `bundledNativeModules.json` (`expo` 58.1.3):
  - **Reanimated 4:** `react-native-reanimated` 4.8.1 (MIT) needs the New Architecture (its README: apps on the old
    architecture stay on 3.x) and `react-native-worklets` 0.14.x as a peer (React Native 0.87–0.89). SDK 58 bundles
    4.7.1 with worklets 0.13.0. The Babel plugin is `react-native-worklets/plugin`; `babel-preset-expo` 58.0.30 adds
    it. `runOnJS` and `runOnUI` are deprecated in favour of `scheduleOnRN` and `scheduleOnUI`
    (`react-native-worklets` 0.14.1). Animation helpers default to `ReduceMotion.System`; `useReducedMotion` reads
    `UIAccessibilityIsReduceMotionEnabled` on iOS and `transition_animation_scale == 0` on Android.
  - **Gesture Handler 3:** `react-native-gesture-handler` 3.5.1 (SDK 58: ~3.3.0) adds a hook API (`usePanGesture`,
    `useTapGesture`… with `onBegin`, `onActivate`, `onUpdate`, `onDeactivate`, `onFinalize`) and composition hooks
    (`useSimultaneousGestures`, `useExclusiveGestures`, `useCompetingGestures`); the v2 builder (`Gesture.Pan()`)
    is still exported.
  - **Skia:** `@shopify/react-native-skia` 2.14.0 (MIT, bundled by SDK 58) needs React 19, React Native 0.78+,
    Reanimated 4 and worklets.
  - **React Three Fiber native:** `@react-three/fiber` 9.8.2 ships `native/` (`@react-three/fiber/native`), with
    `expo`, `expo-gl`, `expo-asset`, `expo-file-system` and React Native 0.78+ as optional peers; 10.0 is in
    alpha and beta. `@react-three/drei` 10.7.9 has a `native` entry that re-exports the core helpers (`useGLTF`
    included) but not the web ones (`Html`, `View`, `ScrollControls`). `expo-gl` 58.0.4 is bundled by SDK 58 and
    gives a WebGL 2 context.
  - **Rive:** the new runtime is `@rive-app/react-native` 0.5.20 ("Rive React Native 2.0", built on Nitro; needs
    `react-native-nitro-modules`, React Native 0.78+, Expo SDK 53+); it is not in SDK 58's bundled modules, so it
    needs a development build. `rive-react-native` 9.8.6 is called legacy in its README. The new runtime favours data
    binding over state machine inputs and events, and its README says free exports play a short Rive splash.
    That README also addresses coding agents with install instructions for the Rive CLI; it was read as data only.
  - **Lottie:** `lottie-react-native` 7.5.2 (Apache-2.0; SDK 58: ~7.5.0).
  - **Expo's default template** (`expo-template-default` 58.0.39) ships Reanimated, worklets and Gesture Handler, so
    `rn-creative` fires in most Expo apps that install creative (ADR-0026).
  - **Detection without a shared change.** The shared condition format has one `dependencies` list per condition, so
    "react-native or expo, and any of these" is written as `dependencies` plus `dependencyPrefixes` of full package
    names. `shared/stack-lib.mjs` did not change.

- **C7 real-world trial (2026-12-13).** Three new demo projects used creative 0.6.0 end to end, each in its own
  session: a Vite + React page (GSAP ScrollTrigger and one React Three Fiber scene), a Nuxt 4 page (TresJS and GSAP
  variable-font type) and an Expo SDK 58 screen (Reanimated, Gesture Handler and Skia). Each wrote a findings report
  (17, 16 and 26 findings) and a 1.0 verdict: "not yet, close". The skills produced distinctive work and the critic's
  findings were concrete; plumbing bugs broke CI on first setup or left a check blind. The Vue trial stopped before
  the critic rounds (a usage limit), and the Expo trial could not inject touch on the simulator (Xcode 27.1 with only
  the iOS 17.5 runtime), so its gesture, reduce-motion and critic steps were not done.

  **Triage.** R = React report, V = Vue report, S/D/B/E = Expo report (setup, direction, build, verification). Fixed
  means changed in the C7 fix PR (creative 0.7.0, design 1.1.0, governance 1.2.0, stack-web 1.1.2, stack-mobile
  0.3.5, and a patch for every plugin with the shared setup library).

  | # | Finding | Decision | What was done, or why not |
  | --- | --- | --- | --- |
  | R1 | creative's CI evidence block never added next to design's | Fixed | The shared `usesOf` keys an action step by its `with.name`, so two `upload-artifact` steps with different artifact names are different steps. A test with design's block present; checked on a copy of the React demo. The dry run and the real run disagreed only because design's block was written between them. |
  | R2 | Playwright specs not in `verify --full` | Fixed | Nothing added them: stack-web's `test:e2e` step needs a `test:e2e` script. stack-web now notes a missing script when `@playwright/test` is installed; ui-verify and experience-verify say to add `"test:e2e": "playwright test"` and re-run the setups; design ships `playwright.config.ts`. The step stays script-based, so a Cypress `test:e2e` still runs. |
  | R3 | `THREE.Clock` deprecation fails every R3F project | Fixed | three.js deprecation notices are reported, not failed (checked in three r187's build). `r3f-drei.md`: `shadows="percentage"` with r183+, because `PCFSoftShadowMap` was removed (a real warning, still failed). |
  | R4, V8 | GSAP licence and OFL fonts vs governance's licence gate | Fixed | Decision on record (ADR-0025 amendment): OFL-1.1 joins governance's default allowlist; GSAP stays a per-project `osv-scanner.toml` exception the owner accepts, shown by a setup note and `gsap-scrolltrigger.md`. |
  | R5, V10 | `/core:init` runs creative setup before any library | Fixed | New always-on `assets` profile (asset check, provenance file, asset budget) and a note to re-run setup; kickoff's hand-over says so. Passing `--profiles creative` from init was not chosen: it would load web rules in a React Native app. |
  | R6 | Nothing says to re-run setups after adding Playwright | Fixed | Setup notes in creative and stack-web; ui-verify, experience-verify and design's setup say which setups to re-run. |
  | R7, V1 | Reduced-motion check reads only `main`, skips `aria-hidden`, false positives on live text | Fixed | The whole body is read; an `aria-hidden` subtree under an `aria-label` (split kinetic type) is checked through its pieces; `data-ev-live` and `data-ev-motion-only` opt text out of the comparison, listed in the JSON. |
  | R8, V2 | A blank first frame or a fallback-only route passes | Fixed | Each frame of the strip must not be one flat colour; each canvas in view is sampled at every step; `EXPERIENCE_VERIFY_SCENES` fails a scene route with no canvas. Nine local test pages: each broken variant fails exactly its check, the clean one passes; the 0.6.0 spec missed three of them and was red on the clean page. |
  | R9 | `lazyChunks` works in Vite without `manualChunks` | Documented | `stack-web:perf-budget` and the webgl skill. |
  | R10 | Desktop long-task default 300 ms is too tight | Fixed | Default 400 ms (existing settings keep their value), the median of three runs, the load average in the JSON. The "throttling starts after load" hypothesis was checked and refuted: 4x throttling set before `goto` slowed fixed load-time work from 65 to 246 ms. More likely, the scene's first shader compile runs in the GPU process, which CPU throttling does not slow; the skill says so. |
  | R11 | ui-verify sees only the reduced-motion page | Documented | experience-verify §1 says so. An extra axe run with full motion is deferred: the spec would need `@axe-core/playwright`. |
  | R12 | No breakpoint, tracking or layout tokens; token-lint flags a `matchMedia` string but not CSS `@media` | Deferred | A change to design's token template and token-lint; it needs its own design minor and a check on real code. |
  | R13 | (a) on `main`, asset-budget sees only uncommitted files; (b) no example for agent-written assets | (a) Documented, (b) Fixed | (a) The base rules are shared with design's token-lint and changing one alone would split them; `provenance.md` says to run `--all` before pushing on the base branch. (b) An example in `provenance.md`. |
  | R14 | Three interviews ask overlapping questions | Fixed | art-direction and kickoff quote what `DESIGN.md` answers and ask only what is new. |
  | R15 | create-vite scaffolds TypeScript 7; the rule says 6.0 | Deferred | A setup note needs a version condition the shared condition format does not have; stack-web follow-up. |
  | R16 | bootstrap's detection differs between `--detect` and `--add` dry runs; an oxlint warning in governance's managed gate | Deferred | core and governance, outside creative; follow-up. |
  | R17, V14, V15 | The chain, rules and Vue support work | — | No change. |
  | V3 | `:global(html.js) .reveal` in a scoped Vue style hides the page | Fixed | `framework-lifecycle.md` gives `:global(html.js .reveal)` and a CSS failsafe; the blank-frame check catches the symptom. |
  | V4 | `creative` profile misses `@tresjs/nuxt` | Fixed | Also `@react-three/drei` and `@gsap/react`, so `creative` fires whenever `webgl` or `motion` does; profile tests. |
  | V5 | `@tresjs/nuxt` pulls in `@nuxt/ui` | Documented | `vue-three.md` (checked in 5.10.0's `package.json`), with the lighter `@tresjs/core` path marked as not built in the trial. |
  | V6 | TresCanvas's ACES tone mapping shifts token colours | Documented | `vue-three.md`, checked in `@tresjs/core` 5.12.0's types. |
  | V7 | Nuxt's hashed chunk names defeat `lazyChunks` | Fixed (documented recipe) | A `vite:extendConfig` hook names the chunk `_nuxt/three-<hash>.js`; built on a copy of the Vue demo with Nuxt 4.7 and Vite 8, and `bundle-budget.mjs` measured it against `lazyChunks` (200.3 KB). In `vue-three.md` and `perf-budget`. |
  | V9 | No `playwright.config.ts` template | Fixed | `design/skills/ui-verify/references/playwright.config.ts`, production build for Vite, Next.js and Nuxt. |
  | V11 | Frame rate measured only while scrolling | Deferred, documented | An interaction hook needs its own design and trial; the skill says an on-demand interaction scene is not measured by the spec. |
  | V12 | `failIfMajorPerformanceCaveat` is null in headless Chromium | Fixed | `performance-tiers.md` gives a test-only override; `EXPERIENCE_VERIFY_SCENES` turns a fallback-only run red. |
  | V13 | stack-web's notes give no cooldown-safe versions | Deferred | Printing versions needs a registry lookup in setup (network); stack-web follow-up. |
  | V16 | npm-shipped fonts bypass asset-budget | Documented | `assets/SKILL.md` and `provenance.md`; governance's licence gate covers them (OFL-1.1). |
  | S1, B1, B2, E6 | Detection, routing and the React Native facts were right | — | No change. |
  | S2 | design adds no token-lint in React Native | Documented | design's setup explains it; a React Native token-lint (StyleSheet literals) is deferred to a design minor with a trial. |
  | S3 | Web budgets written into a React Native project | Fixed | They come with the `creative` profile now (deep-merged settings in the shared library). |
  | S4 | Setup says experience-verify copies a Playwright spec, wrong for React Native | Fixed | setup's text. |
  | S5 | `--all` flags 13 Expo template assets | Documented | `provenance.md`: one glob record per template folder. |
  | S6, S7, S8 | First `expo lint` installs ESLint unannounced; `expo-env.d.ts` is git-ignored so typecheck fails on a fresh clone; the template's `.claude/settings.json` and `AGENTS.md` | Fixed | stack-mobile 0.4.0 and core 1.9.0 ([ADR-0027](../adr/0027-expo-first-run.md)): it did break typecheck on every clone; the `typecheck` script now runs `expo customize tsconfig.json` first, setup notes the first lint, the export folder and the template's plugin and `AGENTS.md`, and a new `CLAUDE.md` imports `AGENTS.md`. |
  | D1 | design-direction's token file is CSS only | Fixed | One line for the TypeScript token module. |
  | D2 | art-direction, kickoff and their descriptions are web-only | Fixed | React Native paragraphs; descriptions name React Native (user-only skills, no always-on cost). |
  | D3 | No spring or swipe tokens | Fixed | `motion-tokens.template.ts`. |
  | D4 | Plan template has web budget rows only | Fixed | React Native rows. |
  | B3 | `x.value = …` fails SDK 58's React Compiler lint | Fixed | `.get()` and `.set()` in the reference and the rule. |
  | B4 | Skia 2.14's `SkPath` is immutable | Fixed | `Skia.PathBuilder` snippet, checked against 2.14's types. |
  | B5 | Skia blank after an Expo Go reload | Documented | Cold-start note in the motion and verify references. |
  | B6 | Low Power Mode needs `expo-battery` | Fixed | The rule names it as a proposal (58.0.4's `isLowPowerModeEnabledAsync`, `useLowPowerMode`). |
  | B7 | "token-lint included" in React Native | Fixed | motion and webgl say token-lint is web only. |
  | E1 | No current iOS runtime; simulator input failed | Owner | Install a current runtime (several GB), then re-run the Expo trial's gesture, reduce-motion and critic steps. |
  | E2 | `open -a Simulator` fails on Xcode 27 | Fixed | stack-mobile's `device-verify` (checked on this machine: Xcode 27.1 has `DeviceHub.app`, no `Simulator.app`). |
  | E3 | A contact-sheet command helped | Fixed | In the React Native verify reference. |
  | E4 | No command to turn Reduce Motion on | Documented | A candidate command, marked as not verified. |
  | E5 | No way to drive a moment without touch | Documented | A dev-only rehearsal flag that is reported as not testing the gesture. |
  | E7 | Critic not run in React Native | Owner | After E1. |

- **1.0 recommendation (C7 fix PR, 2026-12-13).** For the web (React and Vue): **ready for 1.0 once this PR is merged
  and one of the web demos re-runs setup and CI green on it** (the new spec on its real pages, the evidence artifact
  uploaded, GSAP's exception accepted by its owner). Every blocker the two web trials named is fixed and covered by a
  test or a check on a demo copy; the deferred items are additions, not defects. For React Native: **not yet**. The
  references are now right, but the verification path has never run end to end: the gesture, reduce-motion and critic
  steps wait on a current iOS runtime (E1). Options for the owner: release 1.0 with React Native marked experimental
  inside the plugin, or hold 1.0 until the Expo trial is finished. The first is recommended: the web layer is ready,
  and ADR-0026 already keeps React Native's evidence honest about what a simulator cannot show.
- **1.0 decision (owner, 2026-12-13): web 1.0, React Native experimental.** The owner accepted the recommendation.
  creative 1.0.0 is released in its own PR after this fix PR is merged and one web demo (React or Vue) re-runs
  `/creative:setup` and CI green on 0.7.0; from 1.0.0 the web layer follows ADR-0012's versioning promise. The React
  Native layer (the `rn-creative` profile and rule, the React Native references) stays experimental inside the
  plugin: it may change in a minor until the Expo trial's gesture, reduce-motion and critic steps run end to end on a
  current iOS runtime (E1, E7).
- **The 1.0 gate (2026-12-13).** The React demo re-ran `/creative:setup` on 0.7.0 and ran its first CI on GitHub (a
  private repository, through a pull request). Three plugin bugs surfaced and were fixed before the release:
  - the blank-canvas check sampled a sliver of a scene at the viewport edge; it now uses the text checks' in-view rule
    (creative 0.7.1);
  - `bundle-budget.mjs` built two regular expressions at run time without a `nosemgrep`, so governance's semgrep scan
    failed every project with stack-web 1.1.x; validate now fails on any such line in a shipped script (stack-web 1.1.3);
  - a runner without a GPU draws WebGL with SwiftShader, so the long-task budget failed every time (1779 ms against
    300 ms). Headless Chromium did the same on a Mac, so the earlier local numbers were software numbers too. The spec
    now asks for the GPU backend on macOS and Windows, enforces budgets on a GPU, and only reports them on a software
    renderer (creative 0.7.2).

  The final run was green: the security scans with GSAP's licence exception, `verify --full` with 11 of 11 end-to-end
  tests (performance shown as warnings), and both evidence artifacts uploaded. Found on the way, for core: the
  pre-push hook blocks the first push of `main` to an empty repository, so a new project has no path but
  `--no-verify`. (Fixed in core 1.9.1.)
- **React Native gate (2026-12-14).** The Expo trial re-ran on an iOS 27.1 simulator (the only device type that
  runtime accepts here was iPhone Duo). E1 was the old runtime: real Gesture Handler swipes and taps worked. Reduce
  Motion through `simctl spawn … defaults write` with a cold start was read by `useReducedMotion` (E4 verified). The
  blank Skia canvas after a reload (B5) did not reproduce. `creative-critic` worked unchanged on React Native captures,
  scored eight dimensions and marked responsiveness and performance as not judged (E7). New findings, fixed in 1.1.0:
  `recordVideo` on a two-screen simulator recorded the wrong screen without an error (E8); the critic wanted small and
  large phones, dark mode, the full end state and a screen reader pass (E11); stills cannot show a loop stopping, which
  hid a bent resting pose under reduced motion (E12). The trial's other blockers (B3, B4, E2) were already fixed in
  0.7.0. iOS frame rate stays unmeasured on a simulator.

## 9. Progress

- [x] C1: foundation, creative 0.1.0 (ADR-0025, this plan, setup, art-direction, kickoff, experience-build, evals).
- [x] C2: motion system, creative 0.2.0 (and core 1.8.0, which lists `creative`).
- [x] C3: 3D and WebGL, creative 0.3.0 (and stack-web 1.1.0, which adds `web.budget.lazyChunks`).
- [x] C4: experience verification, creative 0.4.0 (and `scripts/evals.mjs --cases`).
- [x] C5: assets and the law layer, creative 0.5.0 (`creative:assets`, `asset-budget.mjs`, `assets/PROVENANCE.json`).
- [x] C6: React Native creative layer, creative 0.6.0 (`rn-creative` profile and rule, React Native references, ADR-0026).
- [x] C7: real-world trial and the 1.0 decision: three demo projects, the fix PR (creative 0.7.0) and the owner's
  decision (web 1.0, React Native experimental; §8).
- [x] creative 1.0.0: the React demo ran setup and CI green on 0.7.2 (with stack-web 1.1.3 and governance 1.2.1; §8).
- [x] React Native out of experimental, creative 1.1.0: the Expo trial's gesture, reduce-motion and critic steps ran on iOS 27.1 (§8).
