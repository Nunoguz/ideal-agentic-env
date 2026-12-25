---
name: experience-verify
description: Verify an expressive web or React Native experience - a landing or launch page, scroll story, kinetic type, motion or 3D/WebGL scene - with evidence. Runs design's ui-verify, then a Playwright spec (frame strip and video, reduced motion keeps the content, console and WebGL warnings, WebGL context count, blank canvas, keyboard scrolling, CLS, frame rate under CPU throttling, long tasks), live interaction checks in the browser, and a creative-critic review. Use after experience-build, motion or webgl work, or when the user asks to check, test, QA or review such an experience. Product UI goes to design ui-verify.
---

# Verify an experience

An experience is not done until it has been seen moving, with motion turned off, on a throttled phone and from the keyboard. A screenshot that looks good proves very little about motion.

**A React Native or Expo app?** Sections 1 to 5 are for the web (ui-verify, Playwright, the browser) and do not apply. Follow `references/react-native.md` in this skill's directory instead, then continue with sections 6 and 7.

## 1. Run design's checks first

Run the `design:ui-verify` skill: 375 and 1280 px, light and dark, axe with zero violations. Fix what it finds before going on; everything below assumes the static page is sound. ui-verify emulates `prefers-reduced-motion: reduce`, so its screenshots and its axe scan see the reduced page only: no canvas, no pin, no scrubbed state. The full-motion page is covered by the frame strip below and the live check in section 5; say so in the report.

## 2. Set up the spec once per app

- Copy `references/experience-verify.spec.ts` from this skill into the app's e2e folder, next to `ui-verify.spec.ts`. It uses `@playwright/test` only (already there for ui-verify) and runs in Chromium; other browser projects skip it.
- `playwright.config.ts` starts the app with `webServer` and points `baseURL` at it; design's ui-verify skill ships a template (`references/playwright.config.ts`). Measure the production build (`build` then `preview`, or Nuxt's `.output`), not the dev server. Keep `artifacts/` out of git.
- Budgets come from `creative.budget` in `.claude/ideal-agentic-env.json`: `webglContexts` (default 1), `fps.desktop` (50) and `fps.mobile` (30), `longTasksMs.desktop` (400) and `longTasksMs.mobile` (1200). `/creative:setup` adds these defaults. A budget is never raised to make a check pass; propose a change with the measured numbers and ask, because the file is protected.
- **Wire it into `verify --full` and CI** (nothing does this on its own): add `"test:e2e": "playwright test"` to the root `package.json`, then run `/stack-web:setup` (it adds the `test:e2e` step and the CI step that installs Chromium), `/design:setup` and `/creative:setup` again (they add the CI steps that upload `artifacts/ui/` and `artifacts/experience/`, which they skip while `@playwright/test` is missing). Check that `verify.full` in `.claude/ideal-agentic-env.json` lists `test:e2e` and that `.github/workflows/ci.yml` has the `experience-verify` upload; if not, show the user what is missing.
- Routes that have a 3D scene go in `EXPERIENCE_VERIFY_SCENES` (for example in the `test:e2e` script or the CI env). A GPU probe such as `failIfMajorPerformanceCaveat` picks the fallback in headless Chromium, so without this list every canvas check passes with nothing checked. Give the app a test override for its tier (`webgl/references/performance-tiers.md`).

## 3. Run

`EXPERIENCE_VERIFY_ROUTES=/,/story npx playwright test experience-verify` (it falls back to `UI_VERIFY_ROUTES`). Per route it writes to `artifacts/experience/`:

| Check | Fails when |
| --- | --- |
| Frames and video | (evidence) `<route>-<desktop\|mobile>-scroll-000…100.png` and `<route>-<viewport>.webm` |
| Console | any console error or uncaught exception; any WebGL or GPU warning |
| WebGL contexts | more contexts attached at once than `webglContexts` (detached feature-detection canvases do not count) |
| Blank page | a frame of the strip is one flat colour (luminance standard deviation under 1), the first frame included |
| Blank canvas | a WebGL canvas in view, shown alone, is one flat colour at any frame step; or a route in `EXPERIENCE_VERIFY_SCENES` never shows a WebGL canvas |
| CLS | the largest session window is 0.1 or more |
| Reduced motion | under `prefers-reduced-motion: reduce`, text anywhere on the page (header and hero included) is at opacity 0, hidden or zero-size when in view, or text visible with full motion is missing. Split kinetic type (an `aria-label` with `aria-hidden` pieces) is checked through its pieces |
| Scrolling | PageDown, End, Home or the wheel do not move the page, or `overflow: hidden` locks a page taller than the viewport |
| Frame rate | median rAF frame rate while scrolling is under `fps.desktop`, or under `fps.mobile` with mobile emulation and 4x CPU throttling (median of 3 runs) |
| Long tasks | total long-task time from load through scroll is over `longTasksMs` (median of 3 runs) |

Each check writes a JSON file with its numbers. `EXPERIENCE_VERIFY_SKIP=perf` skips the two performance checks; a skipped check is reported as not verified, never as passed. CI runners without a GPU draw WebGL in software (SwiftShader, llvmpipe), so on a route that uses WebGL the spec records the frame rate and long tasks there with the renderer and `enforced: false`, and warns instead of failing; judge those budgets on a machine with a GPU. `EXPERIENCE_VERIFY_PERF=enforce` or `report` overrides this. Headless Chromium draws WebGL in software even on a GPU, so the spec asks for Metal on macOS and Direct3D 11 on Windows (`EXPERIENCE_VERIFY_GPU=0` turns this off); each performance JSON names the renderer it measured.

- **Text that changes on purpose.** A scrubbed readout or counter (`data-ev-live`) is still checked for being visible but is not compared word for word; an instruction that only makes sense with motion, such as "Scroll to move the sun" (`data-ev-motion-only`), may disappear under reduced motion. Mark only such elements, never content; the JSON lists every opted-out text.
- **Performance numbers depend on the machine.** The JSON records each run, the medians and the machine's load average. A local result on a busy machine (load average near or above its CPU count) is not evidence: run again when it is quiet. CPU throttling starts before navigation, but it slows only the page's main thread; GPU work such as shader compilation is not throttled.
- **Frame rate is measured while scrolling.** A scene that renders on demand during an interaction (hold, drag) costs nothing while the page scrolls, so its frame rate needs the live check in section 5; report it as not measured by the spec.
- **Upstream deprecations.** three.js deprecation notices (`THREE.Clock: This module has been deprecated`, logged by React Three Fiber 9.8 with three r183 and newer) are listed in the JSON and do not fail; other WebGL and GPU warnings do.

A red check is a bug to fix in the experience, not in the spec. Read the failing JSON and the frames first; fix the cause (a reveal that never runs under reduced motion, a second renderer, a `wheel` listener calling `preventDefault`), then run again.

## 4. Look at the evidence

Read every frame-strip PNG and the reduced-motion screenshots (the Read tool shows images). The video is for people reviewing the CI artifact; you cannot watch it, so judge motion from frames and the live check, and say so. Playwright's WebKit draws CSS 3D (`preserve-3d`) flat in screenshots although Safari shows it right: judge such an element in Chromium's picture and in Safari itself.

## 5. Explore what the spec cannot

Hover states, drag, cursor effects, touch gestures and the feel of scroll-linked motion need a live browser.
- **When the built-in browser is available** (`mcp__Claude_Browser__*`; Claude in Chrome only if the user asks for it): open each route, scroll through every moment, hover and drag every interactive element, use `resize_window` with the mobile preset for touch, Tab through the page, and take screenshots of the key moments. Note what you tried and what happened.
- **When it is not:** say that hover, drag, cursor and gesture behaviour was not checked live, and list what the user should try by hand.

Never describe an interaction, animation or frame rate you did not observe.

## 6. Critique, fix, repeat

1. Delegate to the `creative-critic` agent with the frame-strip and reduced-motion paths, the ui-verify screenshots, the measurement JSON files, `DESIGN.md`, the experience plan in `docs/experience/` and your live-check notes.
2. Fix every "must fix" finding with a targeted change; take "should fix" findings that are cheap. Do not restyle what the critic did not flag.
3. Run the spec again (and ui-verify when layout or colour changed), then ask the critic again with the new frames.

Stop after three rounds at most. What is still open goes in the report; it is not silently dropped.

## 7. Report

- The routes and viewports checked, and each check's result with its numbers (contexts, CLS, fps, long-task time).
- What was explored live, and what could not be (no browser tool, no real device, no real GPU, sound; in React Native, no stack-mobile, no simulator or no frame measurement).
- The critic's scores, what you changed per round, and the findings that remain.
- Where the evidence is: `artifacts/experience/`, or the `experience-verify` CI artifact.
