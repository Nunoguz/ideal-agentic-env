# GLSL patterns

For `ShaderMaterial` and `RawShaderMaterial` with `WebGLRenderer`. `WebGPURenderer` does not run GLSL materials; it
uses TSL (`webgpu.md`). Shader files (`.glsl`, `.vert`, `.frag`, `.wgsl`) are outside design's token-lint globs, so the
discipline below is on you.

## Structure

- Keep shaders in their own files (`*.vert`, `*.frag`) and import them as strings: Vite `?raw`, `vite-plugin-glsl`
  (TresJS's Nuxt module can enable it with `tres: { glsl: true }`), or a webpack raw loader in Next.
- One uniform object per material, typed in TypeScript next to the material.
- **Colours are uniforms from the token file:** `uColor: { value: new THREE.Color(palette.accent) }`. No `vec3(1.0,
  0.23, 0.0)` colour literals in the shader. Theme changes update the uniform.
- **Time** is a uniform (`uTime`) advanced by the loop's delta; under reduced motion it stays fixed, so the shader
  shows a still frame of the same composition.
- End fragment shaders with `#include <tonemapping_fragment>` and `#include <colorspace_fragment>` when the material
  should match the rest of the scene's colour management.

## Precision and mobile

- Declare `precision highp float;` for maths that needs it (positions, large `uTime` values); `mediump` is faster on
  some mobile GPUs but breaks for values above about 2^14. Wrap `uTime` (`mod(uTime, 1000.0)`) for long sessions.
- Avoid dynamic loops and branches that depend on per-pixel data; use `step`, `mix` and `smoothstep`.
- Texture reads are the cost on mobile: fewer samples, smaller textures, no dependent reads in loops.
- Full-screen effects multiply by every pixel: the DPR cap matters most here.

## Patterns

| Pattern | How | Notes |
| --- | --- | --- |
| Noise | Simplex or value noise functions (for example the widely copied Ashima/Stefan Gustavson simplex noise, MIT) | Record the source and licence in a comment. Fractal noise (fbm) costs one noise call per octave; 3–4 octaves on mobile. |
| Distortion | Offset `vUv` by noise or a displacement texture before sampling | Keep the offset small; large offsets reveal texture edges (set wrapping or clamp). |
| Vertex displacement | Move `position` along `normal` by noise in the vertex shader | Needs enough geometry segments; recompute normals or fake them in the fragment. |
| Fresnel rim | `pow(1.0 - dot(normal, viewDir), power)` | Cheap depth cue for glassy or holographic looks. |
| Gradients without banding | Add a little ordered or blue-noise dithering before output | Smooth dark gradients band on 8-bit displays. |
| Image transitions | Mix two textures by a noise or mask threshold driven by a `uProgress` uniform | Drive `uProgress` from GSAP or scroll (the `creative:motion` skill), one system per property. |

## Post-processing

Every effect pass is a full-screen draw. pmndrs `postprocessing` (6.39, Zlib licence; `@react-three/postprocessing`
for R3F, `@tresjs/post-processing` for TresJS) merges compatible effects into one pass. Budget: none or one on the
mobile tier. Bloom, film grain, chromatic aberration and noise overlays are defaults the `art-direction` skill's
`creative-cliches.md` warns about; use them only when the Creative direction chose them.

## Debug

- Compile errors appear in the console with the line; `renderer.debug.checkShaderErrors` is on by default (turn it off
  in production for speed only if you have tested the shaders).
- Output intermediate values as colour (`gl_FragColor = vec4(vec3(n), 1.0)`) to see a noise field or a mask.
