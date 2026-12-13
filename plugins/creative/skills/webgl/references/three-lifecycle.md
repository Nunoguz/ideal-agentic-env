# Three.js lifecycle

Facts checked on 2026-12-13 against three r187 (`three@0.187.0`); re-check before relying on them.

The core every framework layer sits on. R3F and TresJS do most of this for what they create declaratively; anything
created imperatively (`new THREE.Texture`, a render target, a controls instance, a listener) is yours to clean up.

## Create

- **One renderer, one canvas per page.** Browsers cap live WebGL contexts (often around 16) and drop the oldest when
  the cap is reached. Several scenes on one page share one canvas (R3F's Drei `<View>`, scissor rendering) instead of
  opening one context each.
- **DPR cap:** `renderer.setPixelRatio(Math.min(window.devicePixelRatio, cap))` with `cap` from the quality tier
  (`performance-tiers.md`: 2 on desktop, 1.5 on mobile is a common start). A 3× phone renders 2.25× the pixels of 2×.
- **Size from the container, not the window:** a `ResizeObserver` on the canvas's parent calls
  `renderer.setSize(w, h, false)` and updates the camera's `aspect` and `updateProjectionMatrix()`.
- **Detect before creating:** without WebGL 2 (`canvas.getContext("webgl2")` returns null) or with
  `failIfMajorPerformanceCaveat: true` failing (software rendering), show the fallback instead of a renderer.

## Render: on demand or paused

- Static or interaction-driven scenes render **on demand**: render after a change (input, a loaded asset, a resize),
  not 60 times a second.
- Animated scenes use `renderer.setAnimationLoop(fn)`, and stop it with `renderer.setAnimationLoop(null)`:
  - when the canvas leaves the viewport (`IntersectionObserver`),
  - when the tab is hidden (`document.visibilitychange`; browsers throttle rAF there, but timers and work you start
    yourself keep going),
  - under `prefers-reduced-motion: reduce` for anything that loops on its own.
- Use a `THREE.Timer` (or clock) delta for movement, so a paused loop does not jump when it resumes.

## Colours from tokens

- Scene colours come from the TypeScript token file: `new THREE.Color(palette.accent)`. With colour management on
  (the default since r152), hex and CSS strings are read as sRGB and converted to linear for lighting: the scene
  matches the CSS colour.
- Reading CSS custom properties at runtime works too: `getComputedStyle(document.documentElement)
  .getPropertyValue("--color-accent")`. `Color.setStyle` parses hex, `rgb()` and `hsl()`, not `oklch()`: if the tokens
  are OKLCH, keep a hex or sRGB mirror in `tokens.ts`.
- Light and dark themes: listen for the theme change and update material colours and uniforms; then render once.

## Dispose

On unmount or route change, in this order:

1. Stop the loop (`setAnimationLoop(null)`), disconnect observers, remove listeners, dispose controls
   (`controls.dispose()`).
2. Traverse the scene and dispose what the GPU holds:
   ```ts
   scene.traverse((o) => {
     if ((o as THREE.Mesh).isMesh) {
       const m = o as THREE.Mesh;
       m.geometry.dispose();
       for (const mat of [m.material].flat()) {
         for (const v of Object.values(mat)) if (v instanceof THREE.Texture) v.dispose();
         mat.dispose();
       }
     }
   });
   ```
3. Render targets (`target.dispose()`), post-processing composers and passes, PMREM and environment maps,
   `ImageBitmap`s (`bitmap.close()`).
4. `renderer.dispose()`. Call `renderer.forceContextLoss()` only when the page will not render 3D again soon; it frees
   the context for good.

Shared assets (a cached glTF used on several routes) are disposed by whoever owns the cache, not by each scene.

## Check

- `renderer.info.memory.geometries` and `.textures` return to their earlier values after leaving and re-entering the
  route. Growing numbers mean a leak.
- `renderer.info.render.calls` and `.triangles` per frame stay within the tier's budget.
- Handle `webglcontextlost` (stop the loop, show the fallback) and `webglcontextrestored` (rebuild or reload).
