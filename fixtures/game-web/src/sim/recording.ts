// A recording is a seed and the inputs. Played again it gives the same end, in every browser and in Node.

/** The rules of one game or level, without a screen. */
export type Game<W> = {
  name: string;
  /** Raise it when a rule or a number changes on purpose: older recordings then need to be made again. */
  rules: number;
  create(seed: number): W;
  /** One step. `input` is one number. */
  step(world: W, input: number): void;
  over(world: W): boolean;
  /** Only when a state holds something that is not freed by itself, like a physics engine. Not to be used afterwards. */
  free?(world: W): void;
};

export type Recording = { rules: number; level: string; seed: number; inputs: [input: number, steps: number][]; hash: string };

/** Adds the input of one step, in runs: a key held for a second is one entry. */
export function record(inputs: Recording["inputs"], input: number): void {
  const last = inputs.at(-1);
  if (last && last[0] === input) last[1]++;
  else inputs.push([input, 1]);
}

export function play<W>(game: Game<W>, recording: Pick<Recording, "seed" | "inputs">): W {
  const world = game.create(recording.seed);
  for (const [input, steps] of recording.inputs) for (let i = 0; i < steps; i++) game.step(world, input);
  return world;
}

/** FNV-1a of the state as text. JSON writes a number the same way in every engine. */
export function hash(world: unknown): string {
  let h = 0x811c9dc5;
  for (const c of JSON.stringify(world)) h = Math.imul(h ^ c.charCodeAt(0), 0x01000193);
  return (h >>> 0).toString(16).padStart(8, "0");
}
