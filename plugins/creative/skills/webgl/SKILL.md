---
name: webgl
description: Design and build 3D, 2.5D and WebGL for an expressive experience in React, Vue or React Native - a Three.js scene, React Three Fiber and Drei, TresJS, GLSL shaders and post-processing, Spline, Theatre.js, WebGPU, Skia shaders, and depth without a free camera (layered parallax, CSS 3D, an isometric or orthographic product scene) - with a fallback, a mobile tier and a draw-call budget. Use when adding, choosing, optimizing or fixing a 3D or isometric scene, canvas or shader. Not for a playable game or a quick API question.
---

# WebGL and 3D

3D is the most expensive thing a page can do: bundle, GPU, battery, accessibility. It earns its place or it is not built. The project's webgl rule (`.claude/rules/creative/webgl.md`, when setup installed it) applies to every file you touch.

**React Native or Expo app?** The gate in section 1 applies as written; for the tools, tiers and checks read `references/react-native.md` (Skia shaders, Three.js on WebGPU, `expo-gl`), for 2.5D `references/depth-react-native.md`, and follow the `.claude/rules/creative/rn-creative.md` rule instead of sections 2, 4 and 5.

## 1. The gate: does 3D add something meaningful?

Read the "Creative direction" section of `DESIGN.md` and the key moment in `docs/experience/<name>.md`. Build 3D only when it does a job nothing lighter can do:
- the user explores or manipulates an object (a product, a space, data with real depth),
- depth, light or material **is** the concept the Creative direction names,
- a signature moment the plan calls for that a video, an image sequence, CSS 3D transforms, SVG or Rive cannot reach.

If a looping video, a sprite or image sequence, CSS 3D or a Rive file gives the same result, propose that instead and say why. "It looks impressive" is not a reason. When the direction or plan is missing, suggest `/creative:art-direction` or `/creative:kickoff` before building a scene.

**A game is not a product scene.** With rules, a player, score or levels, it belongs to the `game` plugin's `game-build` skill when that is installed; otherwise propose the plugin (`/core:plugins`). A scene that only shows or explains something stays here, isometric or not.

## 2. Pick the tool for the project

Inspect `package.json`, the framework (React, Next, Vue, Nuxt) and any existing scene code first. Extend what is there.

| Situation | First choice | Read |
| --- | --- | --- |
| Depth without a free camera: layers, a box with sides, an isometric or orthographic picture | CSS first, Three.js when light and shadow matter | `references/depth.md` |
| Any 3D, the core of everything below | Three.js | `references/three-lifecycle.md` |
| React or Next | React Three Fiber with Drei | `references/r3f-drei.md` |
| Vue or Nuxt | TresJS (`@tresjs/core`, `@tresjs/nuxt`), or a plain Three.js composable for one small scene | `references/vue-three.md` |
| Custom surfaces, noise, distortion, post-processing | GLSL in a `ShaderMaterial`, colours as uniforms | `references/glsl-patterns.md` |
| A designer authors the scene visually and it is mostly presentational | Spline, after weighing its runtime size | `references/spline.md` |
| A choreographed camera or object timeline edited visually | Theatre.js (optional: maintenance is weak) or a GSAP timeline | `references/theatre.md` |
| Compute, very many objects, or a WebGPU-first scene | WebGPURenderer and TSL, with the WebGL 2 fallback | `references/webgpu.md` |

Never force a React-only library (R3F, Drei, `@react-three/postprocessing`, `@splinetool/react-spline`, `@theatre/r3f`) onto Vue. A library that is not installed is a proposal: name the job, its gzip size, and ask the user before installing (the upgrade-deps cooldown applies).

## 3. Plan the scene before the code

Write down, in the experience plan or your reply:
- **What is on screen:** objects, materials, lights, camera, interaction. Every element serves the key moment.
- **Quality tiers:** desktop, mobile and the fallback, with what changes in each (`references/performance-tiers.md`). The fallback is designed, not an afterthought: a poster image or video with the same message.
- **Budgets:** draw calls, triangles, texture memory, the DPR cap, the lazy chunk's gzip size.
- **Colours:** every scene colour comes from the TypeScript token file (`tokens.ts`) or from the CSS custom properties read at runtime, never from literals in the scene; shaders take them as uniforms.
- **Assets:** glTF with Draco or meshopt, KTX2 textures; record provenance (the `assets` skill, when installed, handles optimization and records).

## 4. Build

1. **Lazy load per route.** The scene and its 3D dependencies sit in their own dynamic import (`React.lazy`, `next/dynamic` with `ssr: false`, `defineAsyncComponent`, Nuxt's `<ClientOnly>` or a `.client.vue` component). The page's content and calls to action render without it.
2. **Check the bundle budget.** A Three.js chunk alone is about 195 KB gzip (r187), which can fail stack-web's `largestChunkKb` even when lazy. Do not raise that budget. If the chunk is truly lazy, propose a separate `web.budget.lazyChunks` budget (stack-web 1.1.0 or newer; the `stack-web:perf-budget` skill explains it) to the user; it is a protected file, so ask. Vite names the chunk after its module (`Scene-*.js`); Nuxt hashes every chunk name, so name the three.js chunk first (`references/vue-three.md`).
3. **One context, one loop.** One canvas and one renderer per page; render on demand or pause when the canvas is off screen or the tab is hidden.
4. **Dispose everything** on unmount: geometries, materials, textures, render targets, controls, listeners and the renderer (`references/three-lifecycle.md`). R3F and TresJS dispose what they create declaratively; what you create imperatively is yours.
5. **Accessibility.** The canvas is decorative (`aria-hidden="true"`) or has a text equivalent; anything interactive in the scene also exists as real buttons or links. Reduced motion: no camera flights or autoplaying loops, a still composition with the same content.
6. **Motion around the scene** (scroll-linked camera, timelines) follows the `creative:motion` skill; GSAP may drive scene values, but one system per property.

## 5. Check

1. Run `verify --fast` (token-lint included on the web), the build and `verify --full` (the bundle budget).
2. In the browser (the built-in browser when `mcp__Claude_Browser__*` is available): the scene renders (not a blank canvas), the console has no WebGL warnings, navigating away and back leaves one context and no growing memory, the tab-hidden and off-screen pause works, mobile emulation gets the mobile tier, and the fallback appears with WebGL disabled.
3. Run the `experience-verify` skill: it counts WebGL contexts, catches a blank canvas and WebGL warnings, and measures frame rate with mobile emulation and CPU throttling.
4. Read the renderer's `info` (`renderer.info.render.calls`, `.triangles`, `info.memory`) against the budget in the plan.

Report the scene, the tier choices, the measured draw calls and chunk size, what the fallback shows, and what you could not verify. A screenshot cannot judge frame rate on a real phone; say so rather than claim it.
