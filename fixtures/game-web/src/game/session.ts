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
