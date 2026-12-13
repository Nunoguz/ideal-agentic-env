---
name: setup
description: Wire the creative plugin into the current project - path-scoped creative, motion and webgl rules for the packages that use gsap, motion, lenis, three, React Three Fiber, TresJS, Rive, Spline or Theatre.js, the rn-creative rule for React Native apps that use Reanimated, Gesture Handler, Skia, R3F, expo-gl, Rive or Lottie, the experience-verify and asset budgets, the asset-budget check with its provenance file, and the CI evidence step. Add-only. Use only when the user runs /creative:setup or explicitly asks to set up the creative plugin.
disable-model-invocation: true
argument-hint: "[--refresh] [--profiles creative,motion,webgl,rn-creative]"
---

# Set up the creative plugin

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract. It never overwrites a file you own. Run `/core:init` and `/design:setup` first: creative builds on design's rules, tokens and `DESIGN.md`.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`. Show the user:
- the detected packages and profiles,
- every `create`, `merge`, `update` and `skip` line,
- the notes.

Ask them to confirm.

- **Only the `assets` profile:** the project does not use a creative library yet (the usual case when `/core:init` runs this setup). Setup still installs the asset check, the provenance file and the asset budget. Do not add a library to get more. Start with `/creative:art-direction` and `/creative:kickoff`, which propose the libraries the experience really needs, and run `/creative:setup` again after they are installed: that adds the rules, the web budgets and, with `@playwright/test`, the CI evidence step. To get the web rules before any library, pass `--profiles assets,creative` (and `motion`) (and `webgl`).

## 2. Apply

Run the same command without `--dry-run`. It installs (the `assets` profile always applies; the rest follows the detected libraries):
- **Rules:** `.claude/rules/creative/creative.md`, loaded only for UI, style and shader files of the detected packages, `.claude/rules/creative/motion.md` for the code of packages that use GSAP, Motion, Lenis or Rive, and `.claude/rules/creative/webgl.md` for the code and shaders of packages that use Three.js, React Three Fiber, TresJS, Spline or Theatre.js.
  - In a React Native or Expo package that uses Reanimated, Gesture Handler, Skia, React Three Fiber, `expo-gl`, Rive or Lottie: `.claude/rules/creative/rn-creative.md` instead. The three web rules never load there. stack-mobile's rules (`/stack-mobile:setup`) own the platform; this rule adds the expressive layer.
- **Settings:** `creative.budget` in `.claude/ideal-agentic-env.json`. This is a protected file, so ask first. Setup only adds missing keys, at any depth; an existing value is never changed.
  - On the web only (the `creative` profile), the budgets the `experience-verify` spec checks: `webglContexts` 1, `fps` 50 on desktop and 30 on a throttled phone, `longTasksMs` 400 and 1200. A React Native app does not get them: its evidence comes from a simulator (ADR-0026).
  - `creative.budget.assets`, the thresholds `asset-budget` checks: `textureMaxPx` 2048, `textureMaxKb` 2048, `glbMaxKb` 4096, `fontMaxKb` 150, and `provenance` (the record file's path).
- **Asset law layer:** `.github/scripts/asset-budget.mjs` (a managed file, ADR-0008) and an `asset-budget` step in `verify.full`. For every asset added or changed since the base branch it fails when the asset has no complete record in the provenance file, when a texture is over its size or dimension budget, when a PNG, JPEG, WebP or AVIF texture sits in a 3D folder instead of KTX2, or when a `.glb` or a font is over budget. `--all` checks every tracked asset. Exceptions go in `creative.budget.assets.allow`, each with a reason; provenance has none. `.github/` is protected, so ask first.
- **Provenance file:** `assets/PROVENANCE.json` with an empty `assets` object, created only when it does not exist. `/creative:assets` fills it.
- **CI evidence:** with `@playwright/test` in the project, a step after `verify --full` that uploads `artifacts/experience/` (frame strips, videos, measurements) as the `experience-verify` artifact. The spec runs in `verify --full` only through a `test:e2e` script; the `experience-verify` skill says how to wire it.

- **A CI block was not added** (`ci.yml` has no `ideal-agentic-env` region, or the verify job declares `services:` outside the markers): show the user the fragment from this plugin's `ci/` folder and where it belongs. `.github/` is protected, so ask before editing it.

- **Notes to act on:** "no creative library is installed yet" and "no @playwright/test yet" say which re-run is still due. The gsap note is a licence decision: governance's dependency gate blocks GSAP's own licence until the project owner accepts it in `osv-scanner.toml` (motion skill, `references/gsap-scrolltrigger.md`). Ask the owner; never add the exception yourself.

## 3. Next

- If `DESIGN.md` has no "Creative direction" section, suggest `/creative:art-direction`. If `DESIGN.md` does not exist at all, suggest `/design:design-direction` first.
- Then `/creative:kickoff` for the experience plan, build with the `experience-build` skill, and verify with `experience-verify` (on the web it copies its Playwright spec into the app's e2e folder; in React Native it uses simulator evidence, `references/react-native.md`).
- After the libraries or Playwright are installed, run `/creative:setup` again.
- In a project that already has assets, run `node .github/scripts/asset-budget.mjs --all` once to see which ones lack a record, and record them with `/creative:assets`. Until an asset changes, the check leaves it alone.

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It rewrites this plugin's rule files, `.github/scripts/asset-budget.mjs` and its block in `.github/workflows/ci.yml` where nobody edited them (ADR-0008), and adds settings keys a newer version introduced.
