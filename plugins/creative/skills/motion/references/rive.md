# Rive

Facts checked on 2026-12-13; re-check before relying on them.

## Packages

| Use | Package |
| --- | --- |
| Web, plain or Vue | `@rive-app/canvas` (Canvas 2D renderer, smaller) or `@rive-app/webgl2` (the Rive Renderer, for effects the canvas renderer lacks; a larger runtime) |
| React | `@rive-app/react-canvas` or `@rive-app/react-webgl2`: `useRive`, `useStateMachineInput`, and data-binding hooks |
| Lighter variants | `@rive-app/canvas-lite` and `@rive-app/react-canvas-lite` (a smaller runtime without some features such as Rive Text; check the docs before choosing it) |

- There is **no official Vue runtime**. In Vue, create a `Rive` instance from `@rive-app/canvas` against a `<canvas>`
  template ref in a composable, and clean it up there. Never pull the React package into a Vue project.
- No Rive MCP server is added (ADR-0025). The designer authors the `.riv` file in the Rive editor.

## When it is the right tool

Interactive vector animation with states that a designer authors: an animated mascot, an interactive icon set, an
onboarding illustration that reacts to input. For a decorative loop, a video or CSS is lighter; for a 3D scene, see
the `webgl` skill.

## State machines and data binding

- Drive behaviour through the file's state machine (`stateMachines: "Main"`), not by playing timelines by hand.
- For new work, Rive recommends **data binding** (view models) over raw state machine inputs. Agree the view model's
  property names with the designer and write them down in the experience plan.
- Inputs or view-model properties are available only after the file has loaded (`onLoad`); read them there.

## Vue composable sketch

```ts
import { Rive, Layout, Fit, Alignment } from "@rive-app/canvas";
import { onMounted, onScopeDispose, shallowRef, type Ref } from "vue";

export function useRiveCanvas(canvas: Ref<HTMLCanvasElement | null>, src: string, stateMachine: string) {
  const rive = shallowRef<Rive | null>(null);
  onMounted(() => {
    if (!canvas.value) return;
    rive.value = new Rive({
      src, canvas: canvas.value, stateMachines: stateMachine, autoplay: true,
      layout: new Layout({ fit: Fit.Contain, alignment: Alignment.Center }),
      onLoad: () => rive.value?.resizeDrawingSurfaceToCanvas(),
    });
  });
  onScopeDispose(() => rive.value?.cleanup());
  return rive;
}
```

## Rules

- Lazy load the runtime and the `.riv` file; reserve the canvas size so nothing shifts.
- Pause when off screen (`IntersectionObserver` → `rive.pause()`/`play()`) and under reduced motion (show a still
  state that carries the same meaning).
- Text inside a Rive file is not in the DOM: anything essential is also in HTML (an `aria-label` on the canvas, or
  visible text next to it).
- Every pointer interaction in the file has a keyboard and touch equivalent wired from the page.
- Record the file's author and licence in the asset provenance record (the `assets` skill, when it ships).
