# WebGPU: WebGPURenderer and TSL

Facts checked on 2026-12-13 against three r187; re-check before relying on them.

- `three/webgpu` exports `WebGPURenderer`; `three/tsl` exports TSL (Three Shading Language), node-based shaders
  written in JavaScript that compile to WGSL for WebGPU and to GLSL for the WebGL 2 backend.
- **Fallback:** `WebGPURenderer` falls back to a WebGL 2 backend when WebGPU is unavailable; `forceWebGL: true` tests
  that path. Compute shaders do not run on the WebGL 2 backend, so a scene that needs compute needs its own fallback.
- **Size:** `three.webgpu.min.js` with `three.core.min.js` is about 228 KB gzip, against about 195 KB for the WebGL
  build (`three.module.min.js` with the core).
- **Browsers** (web.dev, "WebGPU is now supported in major browsers"): Chrome and Edge, Safari 26 (macOS, iOS, iPadOS
  and visionOS 26), Firefox 141 on Windows and 145 on Apple-silicon macOS. Firefox on Linux, Android and Intel Macs is
  still in progress, so the WebGL 2 path matters.
- **Maturity:** sources disagree whether it is production-ready; the API still changes between releases. Pin the three
  version and read the release notes before upgrading.
- `ShaderMaterial` GLSL does not run with `WebGPURenderer`; materials move to node materials and TSL. pmndrs
  `postprocessing` targets `WebGLRenderer`; with WebGPU, use three's own TSL post-processing.
- TresJS 5 has a `@tresjs/core/webgpu` entry. R3F 9 accepts an async `gl` factory, which can create and `await
  renderer.init()` a `WebGPURenderer`; check R3F's docs for the current recipe.

## When to choose it

- **Default for an experience today: `WebGLRenderer`.** It is smaller, stable, and every helper supports it.
- Choose WebGPU when the scene needs compute (large particle systems, simulations), very many objects, or TSL's node
  materials, and the team accepts the churn. Test the WebGL 2 fallback path in CI and by hand, and keep the poster
  fallback for devices with neither.

## Rules that still apply

One renderer per page, the DPR cap, pausing when off screen or hidden, disposal (`renderer.dispose()` and node
materials), colours from the token file as uniforms (`uniform(new THREE.Color(palette.accent))` in TSL), lazy loading
and the lazy chunk budget.
