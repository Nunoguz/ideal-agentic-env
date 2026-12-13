# React Three Fiber and Drei

Facts checked on 2026-12-13: `@react-three/fiber` 9.8.2 (React `>=19 <19.4`, three `>=0.156`), `@react-three/drei`
10.7.9 (React 19, Fiber 9), `@react-three/postprocessing` 3.2.2. Re-check before relying on them; R3F pins the React
minor range, so a React upgrade can wait on R3F.

## Mounting

- **Lazy, client only.** The `<Canvas>` component lives in its own module loaded with `React.lazy` (Vite) or
  `next/dynamic(() => import("./Scene"), { ssr: false })` from a client component (Next App Router). The page around it
  renders without it, with the poster or fallback in the same box so nothing shifts.
- **Canvas settings:**
  ```tsx
  <Canvas dpr={[1, tier.dprCap]} frameloop={animated && visible ? "always" : "demand"}
          gl={{ powerPreference: "high-performance", antialias: tier.antialias }}
          aria-hidden="true">
  ```
  `frameloop="demand"` renders after changes; call `invalidate()` (from `useThree`) after an imperative change.
  Switch `frameloop` to `"never"` or `"demand"` when the canvas is off screen (an `IntersectionObserver` on the
  wrapper) or the tab is hidden.
- **Shadows:** with three r183 or newer, `<Canvas shadows>` asks for `PCFSoftShadowMap`, which three has removed: it
  logs "PCFSoftShadowMap has been removed. Using PCFShadowMap instead." on every load, and experience-verify fails it as
  a WebGL warning. Write `shadows="percentage"` (PCF) or `shadows="variance"` (VSM) instead.
- **The `THREE.Clock` deprecation notice** ("This module has been deprecated. Please use THREE.Timer instead.") comes
  from R3F 9.8 itself with three r183 and newer; the app cannot remove it. experience-verify lists it and does not fail
  on it; do not filter the console to hide it.
- **Colours from tokens:** `<meshStandardMaterial color={palette.accent} />` with `palette` imported from the token
  file; never a literal such as `color="#ff3b00"` (design's token-lint flags it).

## Inside the scene

- `useFrame` mutates refs (`ref.current.rotation.y += delta * speed`); it never sets React state, which would re-render
  every frame. Use the `delta` argument, not a fixed step.
- Many copies of one object: `<instancedMesh>` or Drei's `<Instances>`; one draw call instead of hundreds.
- Models: `useGLTF(url)` (Draco and meshopt supported; host the decoders yourself or use the defaults knowingly),
  `useGLTF.preload(url)` for the next route. `gltfjsx` turns a model into a typed component.
- Several viewports on one page: Drei's `<View>` with one shared `<Canvas>`: one WebGL context.

## Drei helpers worth knowing

| Helper | Use |
| --- | --- |
| `<PerformanceMonitor>` | Lowers or raises quality when the frame rate drops or recovers; pair it with the tier. |
| `<AdaptiveDpr>`, `<AdaptiveEvents>` | Lower the DPR and pause raycasting while the scene is moving or struggling. |
| `<Bvh>` | Faster raycasting on dense meshes. |
| `<Preload all>` | Uploads textures and compiles materials before first view, avoiding a hitch. |
| `<Environment>` | Image-based lighting; prefer a small self-hosted `.hdr` or a preset over a large file. |
| `<ScrollControls>` | Drei's own scroll container; it hijacks scrolling. Prefer the page's scroll with GSAP ScrollTrigger (the `creative:motion` skill). |

Import helpers one by one (`import { Instances } from "@react-three/drei"` is tree-shaken); check the lazy chunk's
size after adding one.

## Clean up

- R3F disposes objects and materials it created when they unmount. Pass `dispose={null}` on primitives that come from
  a shared cache, so leaving one scene does not break another.
- Textures, render targets and controls you create with `new` inside effects are disposed in that effect's cleanup.

## Post-processing

`@react-three/postprocessing` (on pmndrs `postprocessing`) merges effects into few passes. Every pass is a full-screen
draw: on the mobile tier use none or one. Bloom, noise and chromatic aberration are cliché defaults unless the Creative
direction chose them.
