---
name: experience-build
description: Build or change an expressive, art-directed web experience - a landing or launch page, campaign, portfolio, scroll storytelling, immersive or 3D scene, kinetic typography - in React or Vue, following DESIGN.md's Creative direction and the experience plan, accessible and fast. Not for product UI such as forms, tables, settings or dashboards (design:ui-build).
---

# Build an experience

Creative quality never comes at the expense of engineering quality. `design`'s UI rules (tokens, keyboard, contrast, responsive, reduced motion) apply here too.

## 1. Ground it

- Read `DESIGN.md`. If it has no "Creative direction" section, stop and suggest `/creative:art-direction`; if there is no `DESIGN.md`, suggest `/design:design-direction` first. Building without a direction produces template aesthetics.
- Read the experience plan in `docs/experience/`. If there is none and the work is more than one section, suggest `/creative:kickoff`. For a small change, restate the relevant key moment instead.
- Inspect the project before changing it: framework, routing, rendering mode, component architecture, styling approach, existing animation and 3D dependencies, assets, build and dev commands. Do not replace the architecture unnecessarily.
- Read the `art-direction` skill's `references/typography-composition.md` and `references/creative-cliches.md`.
- In a React Native or Expo app, stack-mobile's rules own the platform (rendering, accessibility, the theme module); the layers below still apply, with animation from the `motion` skill's `references/react-native.md` and no web-only tool.

## 2. Plan the layers

Keep these apart so each can change alone:
- **Layout** (structure, grid, semantic HTML) and **presentation** (type, colour, texture, all from tokens),
- **interaction logic** (state, pointer, touch and keyboard handling in hooks or composables),
- **animation** (timelines and scroll logic in their own module, cleaned up on unmount),
- **3D rendering** (scene components in a lazy chunk with a fallback),
- **shared tokens** (CSS custom properties; a TypeScript mirror for scenes and animation code).

Build reusable components only when reuse is real; an isolated visual experiment stays one well-structured module, not a framework.

## 3. Build in stages

Visual foundation → layout → typography → assets → interaction → animation → advanced effects → responsive adaptation. After each stage the page works and can be looked at. Never one giant component.

- **Composition:** vary sections, keep one grid and spacing scale underneath, give the signature moment room to breathe.
- **Typography:** real text in the DOM, hierarchy from contrast, responsive compositions per breakpoint.
- **Interaction:** discoverable, with feedback within 100 ms, and a touch and keyboard equivalent for every pointer effect.
- **Motion:** each animation has a purpose from the motion language; nothing moves while people read; never all at once. CSS and the Web Animations API first. A library (GSAP and ScrollTrigger, Motion, Lenis, Rive, Three.js, React Three Fiber, TresJS) only when the plan names it or the user approves it; ask before installing. One animation system per property. For the animation itself (tool choice, tokens, reduced motion, cleanup), use the `creative:motion` skill.
- **React:** sensible component boundaries, no animation state in React state that re-renders every frame, cleanup in effects (or `useGSAP`). **Vue:** the project's Composition API conventions, cleanup in `onScopeDispose` or `onUnmounted`. **Next and Nuxt:** browser-only code (`window`, canvas, scroll libraries) runs on the client only, without hydration mismatches.
- **Scenes:** any 3D, canvas or shader work goes to the `creative:webgl` skill: whether 3D earns its place, the tool (Three.js, React Three Fiber, TresJS, GLSL, Spline), quality tiers, the fallback and the lazy chunk budget. The basics stay: colours from the token file, shader colours as uniforms, one WebGL context, paused when off screen, disposed on unmount.
- **Performance:** `transform` and `opacity`, lazy loading for heavy parts, optimized images and fonts, no layout shift, no leaks.

## 4. Verify and refine

Do not stop when it compiles or when it technically works.
1. Run `verify --fast` (token-lint included) and the build.
2. Run the `experience-verify` skill. It runs `design:ui-verify` (375 and 1280 px, light and dark, axe), then the experience spec (frame strip and video, reduced motion with the same content, console and WebGL warnings, WebGL contexts, blank canvas, keyboard scrolling, CLS, frame rate and long tasks), explores interactions in the browser when one is available, and loops with the `creative-critic` agent.
3. Fix what it finds in targeted changes, not a restyle, and let it verify again.

Report what was inspected, what was improved, what was verified and what remains. Never claim visual verification that did not happen; a screenshot cannot judge motion or frame rate.
