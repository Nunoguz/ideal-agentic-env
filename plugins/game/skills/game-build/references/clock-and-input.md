# Clock, input and one run

## The clock

A screen shows 30, 60, 90 or 120 pictures a second. The clock turns real time into whole steps of 1/60 second, and `advance` says how far the next one has come, so that the drawing is smooth in between.

```ts file=game-web/src/game/clock.ts
// Turns the time between two frames into whole steps. The game runs at the same speed on a 30, 60 and 120 Hz screen.

/** `advance` returns how far the next step has come (0 to 1), for drawing between two states. */
export function createClock(stepMs: number, onStep: () => void, maxSteps = 6) {
  let rest = 0;
  return {
    advance(ms: number): number {
      rest += Math.max(0, ms);
      for (let i = 0; i < maxSteps && rest >= stepMs; i++) {
        rest -= stepMs;
        onStep();
      }
      // A device that cannot keep up, or a tab that was away: the game gets slower, it does not race to catch up.
      if (rest >= stepMs) rest = 0;
      return rest / stepMs;
    },
    reset(): void {
      rest = 0;
    },
  };
}
```

## Input

Players hold keys, tap between two pictures, slide a thumb from one button to the next, switch windows and plug in a gamepad. All of it becomes one number.

```ts file=game-web/src/game/input.ts
// Keyboard, touch buttons and gamepad become the bits of one number. The simulation never learns which device it was.

type Keys = Record<string, number>; // KeyboardEvent.code → bit: the place of the key, the same on every keyboard layout
type Pad = { axes: readonly number[]; buttons: readonly { pressed: boolean }[] };

export type Bits = { left: number; right: number; jump: number };
const DEAD_ZONE = 0.35;

/** The standard mapping: left stick or D-pad, and the lower face button. */
export function padBits(pad: Pad | null | undefined, bits: Bits): number {
  if (!pad) return 0;
  const x = pad.axes[0] ?? 0;
  const down = (i: number) => pad.buttons[i]?.pressed ?? false;
  return (x < -DEAD_ZONE || down(14) ? bits.left : 0) | (x > DEAD_ZONE || down(15) ? bits.right : 0) | (down(0) ? bits.jump : 0);
}

export function createInput(keys: Keys, buttons: ReadonlyMap<HTMLElement, number>, bits: Bits) {
  const heldKeys = new Set<string>();
  const pointers = new Map<number, number>();
  let tapped = 0; // a press shorter than one step must still count once

  const press = (bit: number) => void (tapped |= bit);
  const release = () => {
    heldKeys.clear();
    pointers.clear();
    tapped = 0;
  };

  addEventListener("keydown", (e) => {
    const bit = keys[e.code];
    // Not for shortcuts, not while someone types, and a focused button keeps its own Space and Enter.
    if (!bit || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest("input, textarea, select, button"))) return;
    e.preventDefault(); // arrows and Space scroll the page
    if (!heldKeys.has(e.code)) press(bit);
    heldKeys.add(e.code);
  });
  addEventListener("keyup", (e) => void heldKeys.delete(e.code));
  // The keyup goes to the other window: without this the ball keeps running when the player comes back.
  addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => document.hidden && release());

  for (const [button, bit] of buttons) {
    const down = (e: PointerEvent) => {
      if (e.type === "pointerenter" && e.buttons === 0) return; // a mouse that only passes
      button.releasePointerCapture?.(e.pointerId); // a finger may slide from one button to the next
      if (!pointers.has(e.pointerId)) press(bit);
      pointers.set(e.pointerId, bit);
    };
    const up = (e: PointerEvent) => void pointers.delete(e.pointerId);
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerenter", down);
    for (const type of ["pointerup", "pointercancel", "pointerleave"] as const) button.addEventListener(type, up);
    button.addEventListener("contextmenu", (e) => e.preventDefault()); // a long press opens a menu on phones
  }

  const held = (): number => {
    let now = padBits(navigator.getGamepads?.().find((p) => p?.connected), bits);
    for (const code of heldKeys) now |= keys[code] ?? 0;
    for (const bit of pointers.values()) now |= bit;
    return now;
  };
  return {
    held,
    release,
    /** For one step. A short press is given out once. */
    read(): number {
      const now = held() | tapped;
      tapped = 0;
      return now;
    },
  };
}
```

- The touch buttons are real `<button>` elements with a name for screen readers, `touch-action: none`, at least 48 px, beside the picture and not over the player.
- Let players choose their keys: `keys` is data. Store it in the save.
- A gamepad is read, it sends no events. It appears after its first button press.

## One run

```ts file=game-web/src/game/session.ts
// One run: the world, the inputs that were given, and whether time passes. It knows nothing of the engine that draws it.
import { type Level } from "../sim/level.ts";
import { hash, record, RULES, type Recording } from "../sim/recording.ts";
import { createWorld, step, STEPS_PER_SECOND } from "../sim/world.ts";
import { createClock } from "./clock.ts";

export function createSession(level: Level, seed: number, read: () => number, onWon: () => void) {
  const world = createWorld(level, seed);
  const inputs: Recording["inputs"] = [];
  const before = { x: world.x, y: world.y };
  let paused = false;
  const clock = createClock(1000 / STEPS_PER_SECOND, () => {
    if (world.won) return;
    const bits = read();
    record(inputs, bits);
    const { falls } = world;
    Object.assign(before, { x: world.x, y: world.y });
    step(level, world, bits);
    if (world.falls !== falls) Object.assign(before, { x: world.x, y: world.y }); // back at the start: do not draw a flight there
    if (world.won) onWon();
  });
  return {
    level,
    world,
    get paused() {
      return paused;
    },
    pause(on: boolean): void {
      paused = on;
      clock.reset();
    },
    /** Called once a frame. Returns where to draw the ball: between the last two states. */
    frame(ms: number): { x: number; y: number } {
      const part = paused ? 1 : clock.advance(ms);
      return { x: before.x + (world.x - before.x) * part, y: before.y + (world.y - before.y) * part };
    },
    recording: (): Recording => ({ rules: RULES, level: level.name, seed, inputs: inputs.map(([b, n]) => [b, n]), hash: hash(world) }),
  };
}
export type Session = ReturnType<typeof createSession>;
```
