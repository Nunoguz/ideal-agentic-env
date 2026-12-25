# WebGL rules (creative)

These files are in a package that uses Three.js, React Three Fiber, TresJS, Spline or Theatre.js. `creative.md` and
design's UI rules still apply. For choosing a tool, tiers and building a scene, use the `creative:webgl` skill.

- **3D earns its place.** A scene exists because the experience plan's key moment needs depth, light or
  manipulation that a video, an image sequence, CSS or Rive cannot give. Otherwise, propose the lighter option.
- **Dispose everything.** On unmount or route change: stop the loop, then dispose geometries, materials, textures,
  render targets, post-processing passes, controls and the renderer, and remove observers and listeners. R3F and
  TresJS dispose what they created declaratively; what you created with `new` is yours. Shared cached assets are
  disposed by their owner (`dispose={null}` on primitives in R3F).
- **One WebGL context per page.** One canvas and one renderer. Several views share it (Drei's `<View>`, scissor
  rendering); a test canvas for detection releases its context at once.
- **Cap the DPR.** `Math.min(devicePixelRatio, cap)` with the cap from the quality tier (`dpr={[1, cap]}` in R3F,
  `:dpr` in TresJS); never the raw device ratio.
- **Render on demand or pause.** `frameloop="demand"` (R3F) or `render-mode="on-demand"` (TresJS) for scenes that only
  change on input; animated scenes stop their loop when the canvas is off screen (`IntersectionObserver`) or the tab
  is hidden (`visibilitychange`). Under reduced motion nothing loops by itself.
- **Lazy load per route.** The scene and its 3D dependencies are a dynamic import loaded on the route that shows them,
  client only (`next/dynamic` with `ssr: false`, `defineAsyncComponent`, `<ClientOnly>`). Never import `three` from a
  module the whole app loads. A lazy 3D chunk that exceeds stack-web's budget gets a separate
  `web.budget.lazyChunks` budget agreed with the user, never a raised `largestChunkKb`.
- **A fallback, always.** Without WebGL 2, with software rendering, on a weak GPU or after a lost context, a designed
  poster or video with the same message and actions takes the canvas's place, in the same box (no layout shift).
- **A simpler mobile scene.** Coarse pointers and weak GPUs get the low tier: fewer objects, lower detail, smaller
  textures, a lower DPR cap, at most one post-processing pass. Same idea, fewer parts.
- **A draw-call budget.** The experience plan sets draw calls and triangles per tier; check
  `renderer.info.render.calls`. A point light's shadow costs up to six more
  passes: give the shadow to one directional or spot light. Repeated objects use instancing; materials and geometries are shared, not cloned.
- **Colours from the token file.** Scene colours come from the TypeScript token file (or CSS custom properties read at
  runtime), never from literals such as `color="#ff3b00"` or `new Color(0xff3b00)`; shaders take them as uniforms.
  Theme changes update materials and uniforms.
- **The canvas is not the content.** It is `aria-hidden` or has a text equivalent; every action inside the scene also
  exists as a real button or link reachable by keyboard and touch.
- **No React-only library in Vue.** R3F, Drei, `@react-three/*` and `@splinetool/react-spline` belong to React; Vue uses
  TresJS, Cientos or plain Three.js. In Vue, Three objects are never deeply reactive (`shallowRef`, `markRaw`).
