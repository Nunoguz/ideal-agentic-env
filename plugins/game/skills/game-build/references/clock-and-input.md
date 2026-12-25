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
import type { Keys } from "./keys.ts";

type Pad = { axes: readonly number[]; buttons: readonly { pressed: boolean }[] };

export type Bits = { left: number; right: number; up?: number; down?: number; jump?: number };
const DEAD_ZONE = 0.35;

/** The standard mapping: left stick or D-pad, and the lower face button. */
export function padBits(pad: Pad | null | undefined, bits: Bits): number {
  if (!pad) return 0;
  const [x = 0, y = 0] = pad.axes;
  const when = (on: boolean, button: number, bit = 0) => (on || pad.buttons[button]?.pressed ? bit : 0);
  return when(x < -DEAD_ZONE, 14, bits.left) | when(x > DEAD_ZONE, 15, bits.right) | when(y < -DEAD_ZONE, 12, bits.up) | when(y > DEAD_ZONE, 13, bits.down) | when(false, 0, bits.jump);
}

/** `keys` may change while the game runs: the player can choose them (keys.ts). */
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
- Let players choose their keys: `keys` is data and may change while the game runs. The panel for it is in `accessibility.md`.
- A gamepad is read, it sends no events. It appears after its first button press.

## One run

`session` runs one game and knows neither its rules nor the engine. `shell` puts the menu, the pause and the end around it.

```ts file=game-web/src/game/session.ts
// One run: the world, the inputs that were given, and whether time passes. It knows neither the rules nor the engine that draws.
import { hash, play, record, type Game, type Recording } from "../sim/recording.ts";
import { createClock } from "./clock.ts";

export const STEPS_PER_SECOND = 60;

/** `from` is a run to go on with: its inputs are played first. */
export function createSession<W>(game: Game<W>, seed: number, read: () => number, onOver: () => void, from: Recording["inputs"] = []) {
  const world = play(game, { seed, inputs: from });
  const inputs: Recording["inputs"] = from.map(([i, n]) => [i, n]);
  let before = structuredClone(world);
  let steps = from.reduce((sum, [, n]) => sum + n, 0);
  let paused = false;
  let part = 0;
  const clock = createClock(1000 / STEPS_PER_SECOND, () => {
    if (game.over(world)) return;
    const input = read();
    record(inputs, input);
    before = structuredClone(world);
    game.step(world, input);
    steps++;
    if (game.over(world)) onOver();
  });
  return {
    world: world as Readonly<W>,
    /** The state one step earlier. A scene draws between the two: before + (world - before) * part. */
    get before(): Readonly<W> {
      return before;
    },
    get steps() {
      return steps;
    },
    get paused() {
      return paused;
    },
    pause(on: boolean): void {
      paused = on;
      clock.reset();
    },
    /** Called once a frame. Returns `part`, how far the next step has come. */
    frame(ms: number): number {
      if (!paused) part = clock.advance(ms);
      return part;
    },
    /** Called when the run is not shown any more. */
    free: () => game.free?.(world),
    recording: (): Recording => ({ rules: game.rules, level: game.name, seed, inputs: inputs.map(([i, n]) => [i, n]), hash: hash(world) }),
  };
}
export type Session<W> = ReturnType<typeof createSession<W>>;
```

```ts file=game-web/src/game/shell.ts
// Start, pause and end around a run: a menu in HTML, so that it can be read aloud, translated and used with the keyboard.
import { hash, record, type Game, type Recording } from "../sim/recording.ts";
import { app, store } from "./app.ts";
import { createRunSave } from "./run-save.ts";
import { createSession, type Session } from "./session.ts";

const RUN = "moss-lantern.run";
type Input = { read(): number; release(): void };

/** `ended` gets the run and returns what the menu says. */
export function createShell<W>(game: Game<W>, input: Input, intro: string, ended: (session: Session<W>) => string) {
  const at = <T extends HTMLElement>(id: string) => document.getElementById(id) as T;
  const [menu, text, start] = [at("menu"), at("text"), at<HTMLButtonElement>("start")];
  let session: Session<W> | null = null;
  const runs = createRunSave(store, `${RUN}.${game.name}`);
  const old = runs.find(game.name, game.rules);

  function show(message: string, button: string): void {
    text.textContent = message;
    start.textContent = button;
    menu.hidden = false;
    start.focus();
  }

  function run(seed: number, from?: Recording["inputs"]): Session<W> {
    session?.free();
    return createSession(game, seed, input.read, () => {
      runs.drop();
      app?.say({ type: "playing", on: false });
      show(ended(session!), "Play again");
    }, from);
  }
  /** The run from before the app was closed, or null when it does not end where it was. */
  function goOn({ seed, inputs, hash: end }: Recording): Session<W> | null {
    const again = run(seed, inputs);
    if (hash(again.world) === end && !game.over(again.world)) return again;
    again.free();
    runs.drop();
    return null;
  }

  start.addEventListener("click", () => {
    if (session?.paused && !game.over(session.world)) session.pause(false);
    else session = (!session && old && goOn(old)) || run(crypto.getRandomValues(new Int32Array(1))[0]!);
    app?.say({ type: "playing", on: true });
    input.release();
    menu.hidden = true;
    start.blur();
  });

  function pause(): void {
    if (!session || session.paused || game.over(session.world)) return;
    session.pause(true);
    runs.keep(session.recording()); // it may be the last moment
    app?.say({ type: "playing", on: false });
    show("Paused", "Continue");
  }
  // The player decides when it goes on: nobody comes back to a run that has already started again.
  document.addEventListener("visibilitychange", () => document.hidden && pause());
  addEventListener("blur", pause);
  addEventListener("keydown", (e) => e.code === "Escape" && pause());

  /** For game-check: a moment of a recording, standing still, or going on with its inputs. False when it is of another game. */
  function showRecording(recording: Recording, step: number, goesOn = false): boolean {
    if (recording.level !== game.name) return false;
    const all = recording.inputs.flatMap(([n, times]) => Array<number>(times).fill(n));
    const until: Recording["inputs"] = [];
    for (const n of all.slice(0, step)) record(until, n);
    let next = step;
    session?.free();
    session = createSession(game, recording.seed, () => all[next++] ?? 0, () => {}, until);
    session.pause(!goesOn);
    menu.hidden = true;
    return true;
  }

  show(old ? `Your last run is waiting. ${intro}` : intro, old ? "Continue" : "Start");
  return { session: () => session, show: showRecording };
}
```
