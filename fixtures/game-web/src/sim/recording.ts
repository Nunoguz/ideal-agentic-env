// A recording is a seed and the inputs. Played again it gives the same end, in every browser and in Node.
import { type Level } from "./level.ts";
import { createWorld, step, type World } from "./world.ts";

/** Raise it when a rule or a number of the simulation changes on purpose: older recordings then need to be made again. */
export const RULES = 1;

export type Recording = { rules: number; level: string; seed: number; inputs: [bits: number, steps: number][]; hash: string };

/** Adds the input of one step, in runs: a key held for a second is one entry. */
export function record(inputs: Recording["inputs"], bits: number): void {
  const last = inputs.at(-1);
  if (last && last[0] === bits) last[1]++;
  else inputs.push([bits, 1]);
}

export function play(level: Level, recording: Pick<Recording, "seed" | "inputs">): World {
  const world = createWorld(level, recording.seed);
  for (const [bits, steps] of recording.inputs) for (let i = 0; i < steps; i++) step(level, world, bits);
  return world;
}

/** FNV-1a of the state as text. JSON writes a number the same way in every engine. */
export function hash(world: World): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify(world)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}
