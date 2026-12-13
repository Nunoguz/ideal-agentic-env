# Three.js in Vue and Nuxt

Facts checked on 2026-12-13: `@tresjs/core` 5.12.0 (Vue `>=3.4`, three `>=0.133`), `@tresjs/cientos` 5.13.0 (helpers,
the Drei of TresJS), `@tresjs/nuxt` 5.10.0, `@tresjs/post-processing` 3.14.0 (MIT). TresJS 5 supports Nuxt 4 and has
a separate `@tresjs/core/webgpu` entry. Re-check before relying on them. React libraries (R3F, Drei, react-spline) are
never used in Vue.

## Which one

- **TresJS** when the scene has several objects, interaction or will grow: a declarative scene graph in templates,
  `useLoop`, loaders, devtools, and Cientos helpers.
- **A plain Three.js composable** for one small scene (a hero object, a shader background): no extra dependency,
  full control. Below is the shape.

## TresJS

- Nuxt: `npx nuxi module add tresjs` adds `@tresjs/nuxt`, which registers the components and renders the canvas on the
  client only. Vite + Vue: register the template compiler options (`@tresjs/core/template-compiler-options`) in
  `vite.config` so Three elements are not treated as unknown components.
- `<TresCanvas :dpr="[1, tier.dprCap]" render-mode="on-demand">` renders only when something changes; `invalidate()`
  from the context requests a frame. `render-mode` is `'always' | 'on-demand' | 'manual'`.
- Per-frame work goes in `useLoop().onBeforeRender(({ delta }) => …)`, mutating template refs, never reactive state.
- Load the scene component lazily: `defineAsyncComponent(() => import("./Scene.vue"))`, or a `.client.vue` component
  in Nuxt, so three stays out of the main chunk.
- TresJS disposes what the template created on unmount. Textures and objects you create in script are yours.
- TresJS 5 renamed events (for example `@pointerdown`); check the migration guide when upgrading from 4.

## A plain composable

```ts
// useScene.ts
import { onMounted, onScopeDispose, shallowRef, type Ref } from "vue";
import * as THREE from "three";
import { palette } from "@/styles/tokens";

export function useScene(canvas: Ref<HTMLCanvasElement | null>, tier: { dprCap: number }) {
  const renderer = shallowRef<THREE.WebGLRenderer>();
  let io: IntersectionObserver | undefined;
  const onVisibility = () => (document.hidden ? stop() : start());
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(40, 1, 0.1, 100);
  const mesh = new THREE.Mesh(new THREE.IcosahedronGeometry(1, 4), new THREE.MeshStandardMaterial({ color: palette.accent }));
  scene.add(mesh);
  const frame = () => renderer.value?.render(scene, camera);
  const start = () => renderer.value?.setAnimationLoop(frame);
  const stop = () => renderer.value?.setAnimationLoop(null);

  onMounted(() => {
    if (!canvas.value) return;
    renderer.value = new THREE.WebGLRenderer({ canvas: canvas.value, antialias: true });
    renderer.value.setPixelRatio(Math.min(devicePixelRatio, tier.dprCap));
    io = new IntersectionObserver(([e]) => (e.isIntersecting ? start() : stop()));
    io.observe(canvas.value);
    document.addEventListener("visibilitychange", onVisibility);
  });

  onScopeDispose(() => {
    stop();
    io?.disconnect();
    document.removeEventListener("visibilitychange", onVisibility);
    mesh.geometry.dispose();
    mesh.material.dispose();
    renderer.value?.dispose();
  });
}
```

Resize handling and the reduced-motion branch are left out for brevity; add them (`three-lifecycle.md`).

## Vue pitfalls

- **Never make Three objects deeply reactive.** `ref(scene)` or `reactive({ mesh })` wraps every nested object in a
  proxy: slow, and some Three internals break. Use `shallowRef`, `markRaw`, or plain variables in the composable.
- Read colours from the token file, not from template literals; for theme changes, `watch` the theme and update the
  material, then render once.
- Nuxt: no `window`, `document` or WebGL at module level or in `setup` outside `onMounted`; the server render shows
  the poster.
