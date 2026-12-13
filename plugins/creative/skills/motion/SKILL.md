---
name: motion
description: Design and build motion for an expressive experience in React, Vue or React Native - scroll storytelling with GSAP and ScrollTrigger, pinned or scrubbed sections, page and element transitions with Motion, CSS and Web Animations, smooth scrolling with Lenis, Rive state machines, kinetic typography, and in React Native Reanimated with Gesture Handler, Skia, Rive or Lottie - with timing from the motion tokens and a reduced-motion version. Use when adding, choosing or fixing animation. Not for a quick API question.
---

# Motion

Motion explains, guides, reveals or expresses the concept. It never decorates for its own sake, never moves while people read, and never stands between the user and an action. The project's motion rule (`.claude/rules/creative/motion.md`, when setup installed it) applies to every file you touch.

**React Native or Expo app?** The web tools below do not apply. Read `references/react-native.md` (Reanimated, Gesture Handler, Skia, Rive, Lottie) and follow the `.claude/rules/creative/rn-creative.md` rule. Sections 1 and 3 and the principle of section 4 (the same end state) still apply, with tokens from the theme module.

## 1. Ground it

- Read the "Creative direction" section of `DESIGN.md` (its **motion language**) and the motion tokens in the token file. If either is missing, suggest `/creative:art-direction` before inventing a language.
- Read the key moment in `docs/experience/<name>.md` when there is one: what the motion must say, and on which devices.
- Inspect what the project already has: animation libraries in `package.json`, existing timelines or hooks or composables, the rendering mode (SPA, Next, Nuxt, static). Extend what is there; do not add a second library for a job the first one does.

## 2. Pick the tool for the job

Choose the lightest tool that does the job, and one system per property of an element.

| Job | First choice | Read |
| --- | --- | --- |
| Hover, focus, press, small state changes | CSS transitions | — |
| One-off enter or exit, a few elements, no scroll link | CSS or the Web Animations API (`element.animate`) | — |
| Layout, presence and gesture animation inside React or Vue components | Motion (`motion/react`, `motion-v`) | `references/motion-react-vue.md` |
| Sequenced timelines, scroll-linked, pinned or scrubbed sections, SVG and text choreography | GSAP with ScrollTrigger (its own licence: the project owner accepts it for governance's licence gate first) | `references/gsap-scrolltrigger.md` |
| Smooth scrolling, only when the Creative direction gives a reason | Lenis | `references/lenis.md` |
| Interactive vector animation authored by a designer (state machines) | Rive | `references/rive.md` |
| Animated headlines and type compositions | CSS or GSAP, with real text in the DOM | `references/kinetic-type.md` |

A library that is not installed yet is a proposal: say which job needs it, its bundle cost, and ask the user before installing (the upgrade-deps cooldown applies). Never force a React-only library onto Vue.

Then read `references/framework-lifecycle.md` for the project's framework: cleanup, SSR and hydration pitfalls in React, Vue, Next and Nuxt.

## 3. Timing, easing and distance from tokens

- Durations, easings and staggers come from the motion tokens (`--motion-*-duration`, `--ease-*`, `--motion-stagger`). CSS reads them as custom properties. JavaScript libraries read the numbers from the project's TypeScript token file (`tokens.ts`, inside `design.tokenFiles`); GSAP takes seconds, Motion takes seconds, the Web Animations API takes milliseconds.
- **Distances come from tokens too.** Design's token-lint flags length strings such as `y: "-24px"` and lets unitless numbers pass, but a bare `-24` is still a magic number. Export the travel distances (in pixels) from the token file next to the spacing scale and use them: `gsap.from(el, { y: motion.distance.sm })`. Viewport-relative moves use `yPercent` or `xPercent`.
- Easing follows meaning: entrances decelerate, exits accelerate, camera-like moves are symmetric. Feedback (≤ 150 ms) is faster than reveals, reveals are faster than scenes.

## 4. Reduced motion: the same end state

Every animation has a reduced-motion version that reaches the **same content and end state** without movement: no parallax, no scrubbing, no autoplaying loops, short opacity fades at most.

- GSAP: build both versions inside one `gsap.matchMedia()` with `(prefers-reduced-motion: no-preference)` and `(prefers-reduced-motion: reduce)` conditions; it reverts each branch when the preference changes.
- Motion: `MotionConfig reducedMotion="user"` (React) or the `useReducedMotion` hook or composable for anything it does not cover.
- CSS: the reduce media query in the token file sets durations and distances to zero; never hide content there.
- Content starts visible in the HTML. Set initial states from JavaScript (`gsap.set`, `from` tweens), so nothing stays hidden when a script fails or runs late.

## 5. Build, then check

1. Put timelines and scroll logic in their own module, hook or composable, created after mount and reverted on unmount.
2. Animate `transform` and `opacity` (and `clip-path` or filters sparingly); never layout properties in a loop.
3. Nothing delays input: a click, a key or a scroll is handled at once, even mid-animation. No intro that blocks the page.
4. Run `verify --fast` (token-lint included on the web; design adds no token-lint in a React Native app) and the build.
5. In the browser (the built-in browser when `mcp__Claude_Browser__*` is available): scroll through each moment, resize, navigate away and back (no duplicate triggers or leaks), and repeat under emulated `prefers-reduced-motion: reduce`. Check the console.

6. For a whole experience (not one small animation), finish with the `experience-verify` skill: frames, reduced motion, keyboard scrolling and frame rate as repeatable evidence. In React Native it uses simulator screenshots and a recording instead (step 5's browser checks do not apply).

Report what moves, why, with which tool, what reduced motion shows, and what you could not verify. A screenshot cannot judge timing or frame rate; say so rather than claim it.
