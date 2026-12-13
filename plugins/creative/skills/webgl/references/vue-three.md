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
- **The Nuxt module is heavy to install.** `@tresjs/nuxt` 5.10.0 depends on `@nuxt/ui` ^4.11 (with Tailwind 4, reka-ui
  and about 65 direct dependencies of its own). The client bundle of a page that does not use Nuxt UI is not affected
  (C7 trial), but install size, the audit surface and the licence gate are. Say so when you propose it. The lighter
  path, not built in the C7 trial: `@tresjs/core` alone, its compiler options in `nuxt.config.ts`
  (`vue: { compilerOptions: templateCompilerOptions.template.compilerOptions }`, imported from
  `@tresjs/core/template-compiler-options`), and the scene in a `.client.vue` component or inside `<ClientOnly>`, with
  `TresCanvas` imported from `@tresjs/core`.
- **Tone mapping changes token colours.** `TresCanvas` defaults to `ACESFilmicToneMapping` (its type definitions call
  it an opinionated default), which shifts every colour in the scene away from the token values. When scene colours
  must match the tokens, set `:tone-mapping="NoToneMapping"` (from `three`) or check the tokens under ACES on purpose.
  A `ShaderMaterial` that writes token colours ends with `#include <colorspace_fragment>` so it gets the same output
  colour space as the built-in materials.
- `<TresCanvas :dpr="[1, tier.dprCap]" render-mode="on-demand">` renders only when something changes; `invalidate()`
  from the context requests a frame. `render-mode` is `'always' | 'on-demand' | 'manual'`.
- Per-frame work goes in `useLoop().onBeforeRender(({ delta }) => …)`, mutating template refs, never reactive state.
- Load the scene component lazily: `defineAsyncComponent(() => import("./Scene.vue"))`, or a `.client.vue` component
  in Nuxt, so three stays out of the main chunk.
- **The bundle budget.** The lazy chunk with three.js is about 200 KB gzip and Nuxt names every chunk
  `_nuxt/<hash>.js`, so `web.budget.lazyChunks` cannot match it until the chunk has a name. Checked with Nuxt 4.7 and
  Vite 8 on 2026-12-13 (the chunk became `_nuxt/three-<hash>.js` and matched `"match": ["three-*.js"]`):

  ```ts
  // nuxt.config.ts
  export default defineNuxtConfig({
    hooks: {
      "vite:extendConfig"(config, { isClient }) {
        if (!isClient) return;
        const output = config.build?.rollupOptions?.output;
        for (const o of Array.isArray(output) ? output : [output]) {
          if (!o) continue;
          const base = o.chunkFileNames;
          o.chunkFileNames = (chunk) =>
            chunk.moduleIds.some((id) => id.includes("/node_modules/three/"))
              ? "_nuxt/three-[hash].js"
              : typeof base === "function" ? base(chunk) : (base ?? "_nuxt/[hash].js");
        }
      },
    },
  });
  ```

  Then propose `lazyChunks` with the measured size (the `stack-web:perf-budget` skill); never raise the main budget.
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
