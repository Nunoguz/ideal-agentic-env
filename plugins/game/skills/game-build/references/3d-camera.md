# 3D: camera and controls

The camera belongs to the drawing. The rules get a direction on the map and never learn where the camera stands.

```ts file=game-web/src/game/follow-camera.ts
// A camera behind the player. It belongs to the drawing: the simulation gets directions on the map and never learns where it stands.
import { MathUtils, type PerspectiveCamera } from "three";

type Vec = { x: number; y: number; z: number };
type Way = { x: number; y: number };

const DISTANCE = 6;
const LOWEST = -0.2; // radians. Below that it looks out of the ground
const HIGHEST = 1.2;

/** `freeWay` tells how much of the way between two places is free of walls, 0 to 1. */
export function createFollowCamera(camera: PerspectiveCamera, face: { x: number; z: number }, freeWay: (from: Vec, to: Vec) => number) {
  let around = 0;
  let above = 0;
  let away = 0;
  let height = 0;
  const reset = () => {
    around = Math.atan2(-face.x, -face.z);
    above = 0.35;
    away = DISTANCE;
    height = NaN;
  };
  reset();
  return {
    reset,
    turn({ x, y }: Way): void {
      around -= x;
      above = MathUtils.clamp(above + y, LOWEST, HIGHEST);
    },
    /** A direction on the screen becomes one on the map: up is away from the camera. */
    onMap: ({ x, y }: Way) => ({ x: x * Math.cos(around) - y * Math.sin(around), z: -x * Math.sin(around) - y * Math.cos(around) }),
    /** Once for every picture. `head` is where it looks. */
    follow(head: Vec, ms: number): void {
      // Stairs shake the picture when the height follows at once. The time counts and not the pictures, as in the rules.
      height = Number.isNaN(height) || Math.abs(head.y - height) > 3 ? head.y : MathUtils.damp(height, head.y, 12, ms / 1000);
      const eye = { x: head.x, y: height, z: head.z };
      const level = Math.cos(above);
      const at = (d: number) => ({ x: eye.x + Math.sin(around) * level * d, y: eye.y + Math.sin(above) * d, z: eye.z + Math.cos(around) * level * d });
      // In front of a wall at once, or it is seen from inside. Back again slowly, or the picture jumps at every pillar.
      const free = DISTANCE * freeWay(eye, at(DISTANCE));
      away = free < away ? free : MathUtils.damp(away, free, 4, ms / 1000);
      const place = at(Math.max(0.3, away));
      camera.position.set(place.x, place.y, place.z);
      camera.lookAt(eye.x, eye.y, eye.z);
      camera.updateMatrixWorld();
    },
  };
}
```

```ts file=game-web/src/game/stick.ts
// Moving in all directions and looking around: keys, a stick under the thumb, a gamepad, and dragging to turn the camera.
import type { createInput } from "./input.ts";

type Way = { x: number; y: number }; // -1 to 1, y is up on the screen
export type StickBits = { left: number; right: number; up: number; down: number; turnLeft: number; turnRight: number };

const REACH = 48; // pixels from the middle of the stick to its edge
const DEAD_ZONE = 0.2;
const KEYS_TURN = 2; // radians a second
const DRAG_TURNS = 0.006; // radians for a pixel

/** Nothing in the middle, because a worn stick never comes back to 0. From there it starts at 0 and not with a jump. */
export function withDeadZone(x: number, y: number): Way {
  const long = Math.hypot(x, y);
  if (long <= DEAD_ZONE) return { x: 0, y: 0 };
  const f = (Math.min(1, long) - DEAD_ZONE) / (1 - DEAD_ZONE) / long;
  return { x: x * f, y: y * f };
}

/** `picture` takes the fingers: the first one on the left half is the stick, every other one turns the camera. */
export function createStick(input: ReturnType<typeof createInput>, bits: StickBits, picture: HTMLElement, knob: HTMLElement) {
  let stick: { id: number; from: Way; x: number; y: number } | null = null;
  const lookers = new Map<number, Way>();
  let turned: Way = { x: 0, y: 0 };

  picture.addEventListener("pointerdown", (e) => {
    const box = picture.getBoundingClientRect();
    if (e.pointerType !== "mouse" && !stick && e.clientX < box.left + box.width / 2) {
      stick = { id: e.pointerId, from: { x: e.clientX, y: e.clientY }, x: 0, y: 0 };
      Object.assign(knob.style, { left: `${e.clientX - box.left}px`, top: `${e.clientY - box.top}px` });
      knob.hidden = false;
    } else lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
    picture.setPointerCapture(e.pointerId); // or it is lost when the finger leaves the picture
  });
  picture.addEventListener("pointermove", (e) => {
    if (stick?.id === e.pointerId) {
      const [x, y] = [(e.clientX - stick.from.x) / REACH, (stick.from.y - e.clientY) / REACH];
      const f = 1 / Math.max(1, Math.hypot(x, y));
      Object.assign(stick, { x: x * f, y: y * f });
      knob.style.setProperty("--x", `${stick.x * REACH}px`);
      knob.style.setProperty("--y", `${-stick.y * REACH}px`);
    }
    const last = lookers.get(e.pointerId);
    if (!last) return;
    turned = { x: turned.x + (e.clientX - last.x) * DRAG_TURNS, y: turned.y + (e.clientY - last.y) * DRAG_TURNS };
    lookers.set(e.pointerId, { x: e.clientX, y: e.clientY });
  });
  const up = (e: PointerEvent) => {
    lookers.delete(e.pointerId);
    if (stick?.id === e.pointerId) letGo();
  };
  const letGo = () => {
    stick = null;
    knob.hidden = true;
    knob.style.removeProperty("--x");
    knob.style.removeProperty("--y");
  };
  for (const type of ["pointerup", "pointercancel"] as const) picture.addEventListener(type, up);
  const release = () => {
    letGo();
    lookers.clear();
    turned = { x: 0, y: 0 };
    input.release();
  };
  addEventListener("blur", release);

  const pad = () => navigator.getGamepads?.().find((p) => p?.connected);
  const axis = (held: number, less: number, more: number) => (held & more ? 1 : 0) - (held & less ? 1 : 0);
  return {
    release,
    /** Where to go, as seen on the screen. */
    move(held: number): Way {
      const keys = { x: axis(held, bits.left, bits.right), y: axis(held, bits.down, bits.up) };
      if (keys.x || keys.y) return keys;
      if (stick) return withDeadZone(stick.x, stick.y);
      const [x = 0, y = 0] = pad()?.axes ?? [];
      return withDeadZone(x, -y);
    },
    /** How far the camera turns in this picture. Dragging is a way, keys and the right stick are a speed. */
    look(ms: number): Way {
      const axes = pad()?.axes ?? [];
      const right = withDeadZone(axes[2] ?? 0, axes[3] ?? 0);
      const f = (KEYS_TURN * ms) / 1000;
      const way = { x: turned.x + (axis(input.held(), bits.turnLeft, bits.turnRight) + right.x) * f, y: turned.y + right.y * f };
      turned = { x: 0, y: 0 };
      return way;
    },
  };
}
```

`createInput` is the one from `clock-and-input.md`: keys, buttons on the screen, letting go on `blur`.

## How the parts meet

```ts file=game-web/src/games/ruin.ts
import { most, type Cost } from "../game/cost.ts";
import { app } from "../game/app.ts";
import { createFollowCamera } from "../game/follow-camera.ts";
import { createInput } from "../game/input.ts";
import { createKeys } from "../game/keys.ts";
import { loadPhysics } from "../game/load-physics.ts";
import { createShell } from "../game/shell.ts";
import { createStick } from "../game/stick.ts";
import { installVerifyHook } from "../game/verify-hook.ts";
import type { Best } from "../main.ts";
import type { Recording } from "../sim/recording.ts";
import { climber, physicsOf, walk, type Climb } from "../sim/ruin.ts";
import level from "../sim/ruin-level.json" with { type: "json" };
import { createView } from "../scenes/ruin-3d.ts";
import model from "../scenes/ruin.glb?url";
import { findGame } from "./all.ts";

const Keys = { left: 1, right: 2, up: 4, down: 8, jump: 16, turnLeft: 32, turnRight: 64 } as const;

export async function start(best: Best): Promise<void> {
  const at = (id: string) => document.getElementById(id)!;
  const parent = at("game");
  const button = at("start") as HTMLButtonElement;
  button.disabled = true;
  at("text").textContent = "Loading the ruin …";
  let view: Awaited<ReturnType<typeof createView>>;
  try {
    [view] = await Promise.all([createView(level, model), loadPhysics()]);
  } catch (e) {
    console.error(e);
    at("text").textContent = "The game could not be loaded. Look at the connection and reload the page. It also needs WebGL.";
    return;
  }
  button.disabled = false;
  document.body.classList.add("wide");
  parent.prepend(view.canvas);

  const keys = createKeys(
    level.name,
    { "Walk left": Keys.left, "Walk right": Keys.right, "Walk away": Keys.up, "Walk back": Keys.down, Jump: Keys.jump, "Turn the camera left": Keys.turnLeft, "Turn the camera right": Keys.turnRight },
    { ArrowLeft: Keys.left, KeyA: Keys.left, ArrowRight: Keys.right, KeyD: Keys.right, ArrowUp: Keys.up, KeyW: Keys.up, ArrowDown: Keys.down, KeyS: Keys.down, Space: Keys.jump, KeyQ: Keys.turnLeft, KeyE: Keys.turnRight },
  );
  const input = createInput(
    keys,
    new Map([[at("jump"), Keys.jump]]),
    { left: 0, right: 0, jump: Keys.jump }, // the stick of a gamepad is read with all its directions in stick.ts
  );
  const stick = createStick(input, Keys, view.canvas, at("stick"));
  const game = climber(level);
  const camera = createFollowCamera(view.camera, level.face, (from, to) => {
    const run = session();
    return run ? physicsOf(run.world).freeWay(from, to) : 1;
  });
  const step = (held: number) => {
    const { x, z } = camera.onMap(stick.move(held));
    return walk(x, z, (held & Keys.jump) !== 0);
  };

  const how = matchMedia("(pointer: coarse)").matches
    ? "Walk with the left thumb, turn the camera with the right one."
    : "Walk with the arrow keys or WASD, jump with Space, turn the camera with Q and E or by dragging.";
  const { session, show } = createShell(
    game,
    { read: () => step(input.read()), release: stick.release },
    best.intro(level.name, `Collect three embers and light the beacon on the tower. ${how}`),
    ({ world }) => best.ended(level.name, world.step, `The beacon burns, with ${world.falls} falls,`),
  );

  const head = () => ({ x: view.player.x, y: view.player.y + 0.6, z: view.player.z });
  let shown: unknown = null;
  let felt = { taken: 0, falls: 0 };
  let last = performance.now();
  new ResizeObserver(() => {
    view.size(parent.clientWidth, parent.clientHeight);
    view.draw(); // a new size empties the canvas
  }).observe(parent);
  view.put(null, null, 1, () => level.start.y);
  camera.follow(head(), 0);
  await view.prepare();
  view.loop(() => {
    const now = performance.now();
    const ms = now - last;
    last = now;
    const run = session();
    if (run) {
      const fresh = run !== shown;
      if (fresh) camera.reset();
      shown = run;
      if (!run.paused) {
        camera.turn(stick.look(ms));
        view.pace(ms); // before drawing: a change empties the canvas
      }
      const part = run.frame(ms);
      // An ember and a fall can be felt. The rules do not know about it: the drawing notices that a number changed.
      const { taken, falls } = run.world;
      const all = { taken: taken.filter(Boolean).length, falls };
      if (!fresh && all.falls > felt.falls) app?.say({ type: "buzz", kind: "heavy" });
      else if (!fresh && all.taken > felt.taken) app?.say({ type: "buzz", kind: "light" });
      felt = all;
      view.put(run.before, run.world, part, physicsOf(run.world).groundUnder);
      camera.follow(head(), ms);
    }
    view.draw();
  });

  /** Draws a recording again, once for every second of it and in four directions, and gives the most that a picture needed. */
  function cost(recording: Recording): Cost | null {
    if (recording.level !== level.name) return null;
    const climb: Climb = game.create(recording.seed);
    const physics = physicsOf(climb);
    const eye = createFollowCamera(view.camera, level.face, physics.freeWay);
    let found: Cost = { drawCalls: 0, triangles: 0, textureMb: 0 };
    let steps = 0;
    for (const [n, times] of recording.inputs)
      for (let i = 0; i < times; i++) {
        game.step(climb, n);
        if (steps++ % 60) continue;
        view.put(climb, climb, 1, physics.groundUnder);
        for (let side = 0; side < 4; side++) {
          eye.turn({ x: Math.PI / 2, y: 0 });
          eye.follow(head(), 0);
          found = most(found, view.draw());
        }
      }
    game.free?.(climb);
    return found;
  }
  installVerifyHook(findGame, session, () => step(input.held()), { cost, show });
}
```

## What goes wrong

| Seen | Reason |
| --- | --- |
| The player walks in a wrong direction after turning the camera | The stick was not turned by the camera, or by its angle of another moment. Turn it where the step reads the input |
| The camera shows the inside of a wall | Test the way with a ball, not with a line: the picture has a width. In front of the wall at once, back again slowly |
| The picture jumps at every pillar and crate | It comes back at once, or movable things count as walls |
| The picture shakes on stairs | The height follows at once. Damp it with the time that passed |
| The camera is faster on a fast screen | A fixed part per picture. Use `MathUtils.damp` with the time |
| The page scrolls or zooms while playing | `touch-action: none` on the canvas |
| A finger that leaves the canvas keeps walking | `setPointerCapture`, and letting go on `pointercancel` |
| A gamepad walks by itself | No dead zone |

## Everyone can play

- Everything works with the keyboard alone, turning the camera as well.
- The camera moves only when the player moves or turns it: no swaying, no shaking, no change of the field of view with the speed. Many people get sick from it. If the game wants such effects, they are off with `prefers-reduced-motion` and have a switch.
- The floating stick appears where the thumb lands. The jump button is in reach of the other thumb and at least 48 px large.
- A round shadow straight below the player shows where a jump ends. Without it nobody can judge heights.
