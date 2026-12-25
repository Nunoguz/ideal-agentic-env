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
