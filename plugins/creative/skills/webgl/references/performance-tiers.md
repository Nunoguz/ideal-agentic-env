# Performance tiers

Facts checked on 2026-12-13: `@pmndrs/detect-gpu` 6.0.34 (MIT) is the maintained successor of `detect-gpu`, whose last
release was 5.0.70 in February 2025. Re-check before relying on them.

## Tiers

Decide the tiers in the experience plan; the numbers below are starting points to agree there, not laws.

| | Desktop (high) | Mobile or weak GPU (low) | Fallback |
| --- | --- | --- | --- |
| When | GPU tier 2–3, fine pointer | GPU tier 1, coarse pointer, `saveData`, low memory | No WebGL 2, software rendering, GPU tier 0, context lost |
| DPR cap | 2 | 1.5 | — |
| Draw calls per frame | ≤ 150 | ≤ 50 | — |
| Triangles on screen | ≤ 500k | ≤ 100k | — |
| Largest texture | 2048 px (KTX2) | 1024 px (KTX2) | — |
| Shadows and post-processing | Soft shadows, ≤ 2 merged passes | Baked lighting, ≤ 1 pass | — |
| Loop | 60 fps target | 30 fps floor; on demand where possible | — |
| Content | The full scene | The same scene, simplified: fewer objects, lower detail, no physics | A designed poster image or short video with the same message and call to action |

The mobile scene is the same idea in fewer parts, not a different page. The fallback is a designed state, not an
error message.

## Detection

Detect once, before loading the scene chunk, and pass the tier down.

1. **Capability:** create a throwaway canvas; `getContext("webgl2", { failIfMajorPerformanceCaveat: true })` returning
   null means no WebGL 2 or a software renderer: use the fallback. Release the test context
   (`getExtension("WEBGL_lose_context")?.loseContext()`) so it does not count against the context limit.
   **Headless Chromium (Playwright, CI) renders with SwiftShader, so this probe returns null there** and every
   automated check would test only the fallback. Give tests a way in that real visitors never hit, for example a
   `?tier=high` query read only when `navigator.webdriver` is true, and list the scene's routes in
   `EXPERIENCE_VERIFY_SCENES` so experience-verify fails when no canvas renders.
2. **GPU class:** `getGPUTier()` from `@pmndrs/detect-gpu` returns a tier (0–3) from benchmark data. By default it
   fetches that data from a CDN: self-host the benchmark files (its `benchmarksURL` option) when the CSP or privacy
   policy forbids third-party requests. Without the library, the `WEBGL_debug_renderer_info` renderer string and a
   short list of known weak GPUs is a rougher alternative.
3. **Device signals:** `matchMedia("(pointer: coarse)")`, `navigator.connection?.saveData`, and
   `navigator.deviceMemory` (Chromium only) lower the tier; none of them alone raises it.
4. **Preference:** `prefers-reduced-motion: reduce` keeps the tier but stops autoplaying motion.

## At runtime

Measure, then adapt: a rolling average of frame time (R3F: Drei's `<PerformanceMonitor>`; elsewhere a small rAF
sampler) steps the DPR down first, then effects, then detail. Step back up only after a stable period, and never
oscillate.

## Measure

- `renderer.info.render.calls` and `.triangles` per frame, `renderer.info.memory` after navigation.
- Chrome DevTools Performance with 4× CPU throttling and mobile emulation; a real mid-range phone when one is
  available. Emulation does not throttle the GPU: say so when no real device was used.
- The lazy chunk's gzip size in `bundle-budget` output (stack-web 1.1.0's `web.budget.lazyChunks`).
