# 2.5D: depth without a free camera

Read this when flat pictures should have depth: layers that move at different speeds, a box that can be turned, a product taken apart
as an isometric drawing, a small room seen from a fixed corner. Something with rules, score or a player (an isometric game, a map to
walk on) is not a product scene: that is the `game` plugin, when it is installed. In React Native read `depth-react-native.md`.

## The lightest one that does the job

| What it should be | Tool | Costs |
| --- | --- | --- |
| A hero with a far and a near side | Layers moved with CSS, three numbers from a small script | about 1 KB |
| A box, a card or a book with real sides and real text | CSS 3D (`preserve-3d`) | about 1 KB |
| Flat parts in an isometric picture, taken apart by a button | CSS 3D without perspective | no script but the button's |
| An object with light and shadow, seen from a fixed side | Three.js with an orthographic camera | about 130 KB gzip (r187), one lazy chunk |
| Many flat icons or an illustration | an SVG drawn isometrically, or a picture | no script |

An orthographic camera makes nothing smaller with the distance. That is the look of a drawing, and it makes sizes comparable; it is wrong
for "stand in this room". With perspective or a free camera it is a 3D scene: use the skill's section 2.

## What went wrong when we built these

- **`preserve-3d` is switched off without a word** by `overflow` other than `visible`, `filter`, `opacity` below 1, `clip-path`, `mask`
  and `mix-blend-mode` on the same element. The children then lie flat in it. Put such effects on a parent or on a face.
- **A side seen exactly from its edge catches clicks far away.** An element turned by 90 degrees took clicks along its whole line, down to
  buttons several sections below, in Chromium and in WebKit. The turned body gets `pointer-events: none` and its faces `auto`.
- **A face that is turned away still takes the focus.** `backface-visibility: hidden` hides it from the eye only. Set `inert` on every side but the one shown.
- **Playwright's WebKit draws CSS 3D flat in screenshots.** The page is right in Safari; the picture shows an empty place or parts
  lying in each other. Test positions there (`getBoundingClientRect`, `elementFromPoint`), take pictures in Chromium, and look at Safari itself.
- **A point light with a shadow draws the scene up to six more times.** Our room needed 39 draw calls instead of 13. Give the shadow
  to one directional or spot light.
- **What lies under a transparent canvas shows through.** Hide the still picture's words from the eye when the scene runs, not from a screen reader.
- **Layers need room at the edges**, or a gap appears when they move: make them wider than the stage and clip the stage (`overflow: clip`).

## Rules for all of them

- Everything can be reached with buttons; dragging and the pointer are extras. A finger scrolls the page: `touch-action: pan-y` on what is dragged sideways.
- With reduced motion layers stand still, and a turn or a taking apart is there at once. The same content is seen.
- Nothing runs when nothing moves. The loop asks for the next picture only while something is on its way.
- Motion is counted in time, not in pictures, so that it is equally fast at 60 and 120 pictures a second.
- Colours and durations come from the token file. The names in the code below (`--cloth`, `--slow`) are the example's: use the project's.

## Layers

`--depth` is 0 for what stands still and 1 for what moves most. The layers are pictures with `aria-hidden`; the words are a normal child of the stage.

```css file=depth/src/depth/layers.css
/* Layered depth: what is far moves less. Every layer lies behind the content and is wider than the stage, so no edge shows. */
.depth { position: relative; isolation: isolate; overflow: clip; --x: 0; --y: 0; --scroll: 0; }
.depth-layer {
  position: absolute; inset: -6%; z-index: -1; pointer-events: none;
  transform: translate3d(calc(var(--x) * var(--depth) * 1.5rem), calc((var(--y) * 1rem + var(--scroll) * 3rem) * var(--depth)), 0);
}
```

```ts file=depth/src/depth/layers.ts
// Moves the layers of a stage with the pointer and the scroll position. Only three numbers are written, once for each picture;
// CSS does the rest, so there is one place for the distances and no library.

/** Returns the clean-up. In React: useEffect(() => createLayers(ref.current!), []). In Vue: call it in onMounted, and the result in onBeforeUnmount. */
export function createLayers(stage: HTMLElement): () => void {
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  const all = new AbortController();
  const { signal } = all;
  const to = { x: 0, y: 0 };
  const now = { x: 0, y: 0 };
  let seen = false;
  let asked = 0;
  let last = 0;

  const ask = () => {
    if (!asked && seen && !calm.matches) asked = requestAnimationFrame(draw);
  };
  function draw(at: number): void {
    const ms = Math.min(50, at - (last || at - 16));
    asked = 0;
    // Counted in time, so that it is as fast at 120 pictures a second as at 60.
    const part = 1 - Math.exp(-ms / 120);
    now.x += (to.x - now.x) * part;
    now.y += (to.y - now.y) * part;
    const box = stage.getBoundingClientRect(); // read before anything is written
    stage.style.setProperty("--x", now.x.toFixed(4));
    stage.style.setProperty("--y", now.y.toFixed(4));
    stage.style.setProperty("--scroll", Math.max(-1, Math.min(1, -box.top / box.height)).toFixed(4));
    const moves = Math.abs(to.x - now.x) + Math.abs(to.y - now.y) > 0.002;
    last = moves ? at : 0;
    if (moves) ask(); // otherwise it stands still, and nothing runs
  }
  const still = () => {
    cancelAnimationFrame(asked);
    asked = 0;
    for (const name of ["--x", "--y", "--scroll"]) stage.style.removeProperty(name);
  };

  // A finger scrolls: only a mouse or a pen moves the layers directly.
  stage.addEventListener("pointermove", (e) => {
    if (e.pointerType === "touch") return;
    const box = stage.getBoundingClientRect();
    to.x = 1 - ((e.clientX - box.left) / box.width) * 2;
    to.y = 1 - ((e.clientY - box.top) / box.height) * 2;
    ask();
  }, { signal });
  stage.addEventListener("pointerleave", () => {
    to.x = to.y = 0;
    ask();
  }, { signal });
  addEventListener("scroll", ask, { signal, passive: true });
  calm.addEventListener("change", () => (calm.matches ? still() : ask()), { signal });
  const eye = new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    ask();
  });
  eye.observe(stage);
  return () => {
    all.abort();
    eye.disconnect();
    still();
  };
}
```

## A box that can be turned

```css file=depth/src/depth/box.css
/* A box of six real faces. Text on them stays text: it can be read, selected and translated. */
.box { --w: 14rem; --h: 18rem; --d: 8rem; perspective: 60rem; padding: 2rem; }
/* No overflow, filter, opacity or clip-path on .box-body: each of them makes it flat. */
.box-body { position: relative; width: var(--w); height: var(--h); transform-style: preserve-3d; transform: translateZ(calc(var(--d) / -2)) rotateX(var(--tilt, -12deg)) rotateY(var(--turn, 0deg)); transition: transform var(--slow) ease-out; }
/* The box itself catches no clicks: seen exactly from its edge, its plane would catch them far away from it, all over the page. */
.box-body { pointer-events: none; }
.face { pointer-events: auto; position: absolute; inset: 0; margin: auto; display: grid; place-items: center; backface-visibility: hidden; -webkit-backface-visibility: hidden; background: var(--cloth); }
.front, .back { width: var(--w); height: var(--h); }
.left, .right { width: var(--d); height: var(--h); background: color-mix(in oklab, var(--cloth), var(--night) 18%); }
.top, .bottom { width: var(--w); height: var(--d); background: color-mix(in oklab, var(--cloth), white 25%); }
.front { transform: translateZ(calc(var(--d) / 2)); }
.back { transform: rotateY(180deg) translateZ(calc(var(--d) / 2)); }
.right { transform: rotateY(90deg) translateZ(calc(var(--w) / 2)); }
.left { transform: rotateY(-90deg) translateZ(calc(var(--w) / 2)); }
.top { transform: rotateX(90deg) translateZ(calc(var(--h) / 2)); }
.bottom { transform: rotateX(-90deg) translateZ(calc(var(--h) / 2)); }
```

```ts file=depth/src/depth/box.ts
// Turns the box to a side with buttons. Dragging is an extra: everything can be seen without it.
const SIDES = { front: 0, right: -90, back: -180, left: -270 } as const;
type Side = keyof typeof SIDES;

export function createBox(box: HTMLElement, controls: HTMLElement): () => void {
  const body = box.querySelector<HTMLElement>(".box-body")!;
  const all = new AbortController();
  const { signal } = all;
  let turn = 0;
  let from: { x: number; turn: number } | null = null;

  /** `degrees` may be more than one round: the box takes the short way. */
  function put(degrees: number): void {
    turn = degrees;
    body.style.setProperty("--turn", `${turn}deg`);
  }
  function show(side: Side): void {
    const way = (((SIDES[side] - turn) % 360) + 540) % 360 - 180;
    put(turn + way);
    box.dataset.view = side;
    // A link on a side that is turned away cannot be seen, so it must not get the focus either.
    for (const name of Object.keys(SIDES)) body.querySelector<HTMLElement>(`.${name}`)!.inert = name !== side;
    for (const b of buttons) b.setAttribute("aria-pressed", String(b.value === side));
  }
  const nearest = (): Side => {
    const far = (side: Side) => Math.abs((((SIDES[side] - turn) % 360) + 540) % 360 - 180);
    return (Object.keys(SIDES) as Side[]).sort((a, b) => far(a) - far(b))[0]!;
  };

  const buttons = (Object.keys(SIDES) as Side[]).map((side) => {
    const button = document.createElement("button");
    Object.assign(button, { type: "button", value: side, textContent: side[0]!.toUpperCase() + side.slice(1) });
    button.addEventListener("click", () => show(side), { signal });
    controls.append(button);
    return button;
  });
  box.style.touchAction = "pan-y"; // a finger still scrolls the page
  box.addEventListener("pointerdown", (e) => {
    if ((e.target as Element).closest("a, button")) return;
    from = { x: e.clientX, turn };
    box.setPointerCapture(e.pointerId);
    body.style.transition = "none"; // it follows the finger at once
  }, { signal });
  box.addEventListener("pointermove", (e) => from && put(from.turn + (e.clientX - from.x) / 2), { signal });
  for (const type of ["pointerup", "pointercancel"] as const)
    box.addEventListener(type, () => {
      if (!from) return;
      from = null;
      body.style.transition = "";
      show(nearest());
    }, { signal });
  show("front");
  return () => {
    all.abort();
    for (const b of buttons) b.remove();
  };
}
```

The markup is `.box > .box-body > .face.front …` with the text in it, and an empty group with a label for the buttons. The names of the buttons are content: translate them.

## An isometric picture out of flat parts

`<ol class="iso-stack">` with one `<li class="iso-part" style="--level: 2"><span>Light</span></li>` for each part, from the bottom to the top. The button sets `data-apart` on `.iso`.

```css file=depth/src/depth/iso.css
/* An isometric picture out of flat elements: no perspective, turned by 45 degrees and laid back by 54.7356 degrees. All three
   directions are then equally long, and what is farther away is not smaller. */
.iso { --size: 9rem; --gap: 1.2rem; display: grid; place-items: center; height: 24rem; width: 100%; }
.iso-stack { position: relative; width: var(--size); height: var(--size); margin: 0; padding: 0; list-style: none; transform-style: preserve-3d; transform: translateY(4rem) rotateX(54.7356deg) rotateZ(45deg); }
.iso-part { position: absolute; inset: 0; transform-style: preserve-3d; background: var(--part, var(--cloth)); border: 1px solid var(--night); border-radius: 12%; transform: translateZ(calc(var(--level) * var(--gap))); transition: transform var(--slow) ease-out; }
.iso-part:nth-child(2) { --part: var(--wood); }
.iso-part:nth-child(3) { --part: var(--light); }
.iso[data-apart] { --gap: 4.5rem; }
/* The names stand upright beside the parts: the same turns the other way round. */
.iso-part span { position: absolute; left: 100%; top: 0; line-height: 1; transform-origin: 0 0; transform: rotateZ(-45deg) rotateX(-54.7356deg) translate(0.75rem, -50%); white-space: nowrap; font-weight: 600; }
```

## A room with an orthographic camera

The scene knows nothing of the screen, so a website and an app can show the same one. In React Three Fiber the same is `<Canvas orthographic
frameloop="demand">` with the numbers of `size` and `move`; that variant has not been built here.

```ts file=depth/src/scene/room.ts
// A small room for an orthographic camera: real light and shadow, and the calm of a drawing, because nothing gets smaller with the
// distance. It knows nothing of the screen, so the website (WebGL) and the app (WebGPU) show the same one.
import * as THREE from "three";
import { palette } from "./tokens.ts";

const SIZE = 6.4; // the part of the world that must always be seen, in metres
const HOME = Math.PI / 4;
const SWING = Math.PI / 7; // farther round, the open side of the room would be seen

export function createRoom() {
  const scene = new THREE.Scene();
  const camera = new THREE.OrthographicCamera();

  // One geometry and one material for each colour, however many boxes there are.
  const block = new THREE.BoxGeometry(1, 1, 1);
  const paints = new Map<string, THREE.MeshLambertMaterial>();
  const paint = (colour: string) => paints.get(colour) ?? paints.set(colour, new THREE.MeshLambertMaterial({ color: colour })).get(colour)!;
  const box = (colour: string, [w, h, d]: [number, number, number], [x, y, z]: [number, number, number]) => {
    const mesh = new THREE.Mesh(block, paint(colour));
    mesh.scale.set(w, h, d);
    mesh.position.set(x, y + h / 2, z);
    mesh.castShadow = mesh.receiveShadow = true;
    scene.add(mesh);
  };
  box(palette.dusk, [4, 0.2, 4], [0, -0.2, 0]);
  box(palette.dusk, [4, 2.4, 0.15], [0, 0, -2]);
  box(palette.dusk, [0.15, 2.4, 4], [-2, 0, 0]);
  box(palette.wood, [1.6, 0.4, 2.6], [-0.9, 0, -0.5]);
  box(palette.paper, [1.5, 0.25, 2.5], [-0.9, 0.4, -0.5]);
  box(palette.wood, [0.7, 0.7, 0.7], [0.6, 0, -1.4]);
  const shade = new THREE.Mesh(new THREE.SphereGeometry(0.28, 24, 16), new THREE.MeshBasicMaterial({ color: palette.light }));
  shade.position.set(0.6, 0.95, -1.4);
  const lamp = new THREE.PointLight(palette.light, 10, 8);
  lamp.position.set(0.6, 1.5, -1.1);
  // The shadow is the window's, not the lamp's: a point light looks in six directions and draws the room again for each of them.
  const sun = new THREE.DirectionalLight(palette.paper, 1.6);
  sun.position.set(4, 5, 2);
  sun.castShadow = true;
  sun.shadow.mapSize.set(1024, 1024);
  Object.assign(sun.shadow.camera, { left: -4, right: 4, top: 4, bottom: -4, near: 1, far: 14 });
  sun.shadow.normalBias = 0.03;
  scene.add(shade, lamp, sun, new THREE.HemisphereLight(palette.paper, palette.night, 0.9));

  let angle = HOME;
  let aim = HOME;
  return {
    scene,
    camera,
    /** Fits the room into the picture, whatever its shape. */
    size(width: number, height: number): void {
      const [w, h] = width > height ? [(SIZE * width) / height, SIZE] : [SIZE, (SIZE * height) / width];
      Object.assign(camera, { left: -w / 2, right: w / 2, top: h / 2, bottom: -h / 2, near: 1, far: 40 });
      camera.updateProjectionMatrix();
    },
    turn(by: number): void {
      aim = Math.max(HOME - SWING, Math.min(HOME + SWING, aim + by));
    },
    /** Moves the camera on. True while it still has a way to go: then another picture is needed, otherwise none. */
    move(ms: number, calm: boolean): boolean {
      angle = calm || Math.abs(aim - angle) < 0.001 ? aim : angle + (aim - angle) * (1 - Math.exp(-ms / 150));
      // Looking down by 35.26 degrees from a corner is the isometric view. The distance changes no size, only what is cut off.
      camera.position.setFromSphericalCoords(20, Math.PI / 2 - Math.atan(Math.SQRT1_2), angle);
      camera.lookAt(0, 0.9, 0);
      return angle !== aim;
    },
    dispose(): void {
      block.dispose();
      for (const p of paints.values()) p.dispose();
      shade.geometry.dispose();
      shade.material.dispose();
      sun.dispose(); // its shadow map is a texture
    },
  };
}
```

```ts file=depth/src/depth/diorama.ts
// Shows the room on a web page. It is drawn when something changed, and never otherwise.
import { WebGLRenderer } from "three";
import { createRoom } from "../scene/room.ts";

export type Diorama = { turn(by: number): void; info(): { calls: number; drawn: number }; destroy(): void };

/** Null when there is no WebGL 2. The still picture under the canvas then stays, as it does when WebGL is lost later. */
export function createDiorama(stage: HTMLElement): Diorama | null {
  let renderer: WebGLRenderer;
  try {
    renderer = new WebGLRenderer({ antialias: true, alpha: true });
  } catch {
    return null;
  }
  const { domElement: canvas } = renderer;
  canvas.setAttribute("aria-hidden", "true"); // the sentence under it says the same
  renderer.shadowMap.enabled = true;
  const room = createRoom();
  const calm = matchMedia("(prefers-reduced-motion: reduce)");
  let asked = 0;
  let last = 0;
  let drawn = 0;
  let seen = true;
  const ask = () => {
    if (!asked && seen) asked = requestAnimationFrame(draw);
  };
  function draw(at: number): void {
    asked = 0;
    const goesOn = room.move(last ? Math.min(50, at - last) : 16, calm.matches);
    renderer.render(room.scene, room.camera);
    drawn++;
    last = goesOn ? at : 0;
    if (goesOn) ask();
  }

  const size = new ResizeObserver(([entry]) => {
    const { width, height } = entry!.contentRect;
    if (!width || !height) return;
    renderer.setPixelRatio(Math.min(devicePixelRatio, 2));
    renderer.setSize(width, height, false);
    room.size(width, height);
    ask();
  });
  const eye = new IntersectionObserver(([entry]) => {
    seen = entry!.isIntersecting;
    ask();
  });
  const destroy = () => {
    canvas.removeEventListener("webglcontextlost", destroy);
    cancelAnimationFrame(asked);
    size.disconnect();
    eye.disconnect();
    room.dispose();
    renderer.dispose();
    renderer.forceContextLoss();
    canvas.remove();
  };
  canvas.addEventListener("webglcontextlost", destroy); // back to the still picture
  stage.append(canvas);
  size.observe(stage);
  eye.observe(stage);
  return {
    turn(by) {
      room.turn(by);
      ask();
    },
    info: () => ({ calls: renderer.info.render.calls, drawn }),
    destroy,
  };
}
```

```css file=depth/src/depth/diorama.css
/* The still picture and its words lie under the canvas. When the scene is there, only a screen reader meets the words. */
.diorama { position: relative; width: min(100%, 40rem); aspect-ratio: 4 / 3; background: var(--dusk); color: var(--paper); display: grid; place-items: center; }
.diorama canvas { position: absolute; inset: 0; width: 100%; height: 100%; }
.diorama:has(canvas) .diorama-still { position: absolute; width: 1px; height: 1px; overflow: hidden; clip-path: inset(50%); }
```

Load it when it comes near (`await import("./depth/diorama.ts")` from an `IntersectionObserver`), and call `destroy` when its component goes away.

## Check

- The page without scripts, without WebGL and with reduced motion: the same words and actions.
- `renderer.info.render.calls` against the plan's budget, and that the count of drawn pictures stands still when nothing moves.
- Tab through every side of the box; click what lies above and below it when it is turned by 90 degrees.
- The width of the page did not grow (`scrollWidth <= innerWidth`).
