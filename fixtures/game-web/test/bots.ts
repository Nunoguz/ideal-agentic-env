// Two players that never get tired, for games whose state can be copied. The explorer looks for a way to win, so that a level that
// nobody can finish is noticed before a player sits in it. The monkey presses anything, so that what must never happen is noticed.
import { record, type Game, type Recording } from "../src/sim/recording.ts";
import { pick } from "../src/sim/random.ts";

export type Moves<W> = {
  /** What the bot may hold, for `hold` steps at a time. */
  inputs: (world: W) => readonly number[];
  hold: number;
  /** Two states with the same key count as the same place: leave out what the bot need not plan for, like the exact speed. */
  place: (world: W) => string;
};
type Found<W> = { recording: Omit<Recording, "hash">; world: W } | { stuck: true; places: number };

/** The shortest way to win that it finds, always the same for the same seed. */
export function explore<W>(game: Game<W>, seed: number, { inputs, hold, place }: Moves<W>, most = 200_000): Found<W> {
  type Node = { world: W; input: number; from: Node | null; steps: number };
  const first = game.create(seed);
  let edge: Node[] = [{ world: first, input: 0, from: null, steps: 0 }];
  const seen = new Set([place(first)]);
  while (edge.length && seen.size < most) {
    const next: Node[] = [];
    for (const from of edge)
      for (const input of inputs(from.world)) {
        const world = structuredClone(from.world);
        let steps = 0;
        while (steps < hold && !game.over(world)) {
          game.step(world, input);
          steps++;
        }
        const node = { world, input, from, steps };
        if (game.over(world)) return { recording: { rules: game.rules, level: game.name, seed, inputs: way(node) }, world };
        const here = place(world);
        if (seen.has(here)) continue;
        seen.add(here);
        next.push(node);
      }
    edge = next;
  }
  return { stuck: true, places: seen.size };

  function way(end: Node): Recording["inputs"] {
    const nodes: Node[] = [];
    for (let n: Node | null = end; n?.from; n = n.from) nodes.unshift(n);
    const list: Recording["inputs"] = [];
    for (const n of nodes) for (let i = 0; i < n.steps; i++) record(list, n.input);
    return list;
  }
}

/** Presses anything. `check` throws when the world is not allowed to look like this; the error then has the recording. */
export function monkey<W>(game: Game<W>, seed: number, { inputs, hold }: Pick<Moves<W>, "inputs" | "hold">, steps: number, check: (world: W) => void): void {
  const world = game.create(seed);
  const dice = { random: seed };
  const pressed: Recording["inputs"] = [];
  for (let i = 0, input = 0; i < steps && !game.over(world); i++) {
    if (i % hold === 0) {
      const all = inputs(world);
      input = all[pick(dice, all.length)]!;
    }
    record(pressed, input);
    game.step(world, input);
    try {
      check(world);
    } catch (e) {
      throw new Error(`${game.name}, step ${i + 1}: ${(e as Error).message}\n${JSON.stringify({ rules: game.rules, level: game.name, seed, inputs: pressed })}`);
    }
  }
}
