# Bots: is the level possible, and what breaks it

A recording proves that one way through a level works, today. A bot looks for a way itself, with every seed, after every change of a level or a number. Both run without a screen in the tests: thousands of runs take a second.

| Bot | What it answers | Needs |
| --- | --- | --- |
| The explorer | Can this level be won, with these seeds? It returns the way as a recording | a state that can be copied |
| The monkey | Does anything happen that must never happen? On an error it gives the run | nothing |
| A route | The same as the explorer for a game with physics, whose state cannot be copied: a list of places to walk to, each with a condition that ends it | somebody who writes the way down once |

```ts file=game-web/test/bots.ts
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
```

```ts file=game-web/test/bots.test.ts
import assert from "node:assert/strict";
import { test } from "node:test";
import { lamplighter, tap, type Evening } from "../src/sim/courtyard.ts";
import { courtyards } from "../src/sim/courtyards.ts";
import { parseLevel } from "../src/sim/level.ts";
import { levels } from "../src/sim/levels.ts";
import { hash, play } from "../src/sim/recording.ts";
import { Input, platformer, SIZE, TILE, type World } from "../src/sim/world.ts";
import { explore, monkey, type Moves } from "./bots.ts";

const { left, right, jump } = Input;
const roll: Moves<World> = {
  inputs: () => [right, right | jump, left, left | jump, 0],
  hold: 8,
  place: (w) => [w.x >> 3, w.y >> 3, Math.sign(w.vx), w.vy < 0, w.onGround, [...w.seeds].sort()].join(),
};
const SEEDS = [1, 2, 3, 4, 5];

for (const level of levels)
  test(`${level.name} can be won with every seed, and the way is a recording`, () => {
    const game = platformer(level);
    for (const seed of SEEDS) {
      const found = explore(game, seed, roll);
      assert.ok("recording" in found, `seed ${seed}: no way after ${JSON.stringify(found)}`);
      assert.equal(hash(play(game, found.recording)), hash(found.world));
    }
  });

for (const yard of courtyards)
  test(`${yard.name} can be won with every seed`, () => {
    // It taps lamps, as a player does.
    const walk: Moves<Evening> = { inputs: () => yard.lamps.map(tap), hold: 32, place: (e) => [e.player.from, [...e.lit].sort(), e.step >> 6].join() };
    for (const seed of SEEDS) assert.ok("recording" in explore(lamplighter(yard), seed, walk), `seed ${seed}`);
  });

test("a level that nobody can finish is found", () => {
  const closed = parseLevel("closed", "##########\n#.....#..#\n#.....#..#\n#.....#..#\n#P.o..#.G#\n##########");
  assert.ok("stuck" in explore(platformer(closed), 1, roll));
});

test("whatever is pressed, the ball stays in the level and every number is one", () => {
  for (const level of levels)
    for (let seed = 1; seed <= 20; seed++)
      monkey(platformer(level), seed, roll, 3600, (w) => {
        assert.ok(w.x >= TILE - 1 && w.x + SIZE <= (level.width - 1) * TILE + 1 && w.y >= 0 && w.y + SIZE <= level.height * TILE, `the ball is at ${w.x}, ${w.y}`);
        assert.ok([w.x, w.y, w.vx, w.vy].every(Number.isFinite), "not a number");
        assert.ok(w.drops.length < 20, `${w.drops.length} drops: they are never removed`);
      });
});

test("the monkey shows the run in which it went wrong", () => {
  assert.throws(() => monkey(platformer(levels[0]!), 1, roll, 600, (w) => assert.ok(w.step < 5, "too late")), /step 5: too late\n\{"rules":1,/);
});
```

## How to use it

- **`place` decides everything.** Two states with the same text are the same place for the explorer. Too exact (the whole speed) and it never ends; too coarse (without "is on the ground") and it misses ways. Leave out what changes by itself, like falling drops.
- **`hold`** is how long a key is held at least: 8 steps suit a platformer. If the explorer finds no way where you know one, halve it first.
- **"No way" is a finding,** not a proof: the bot may be too coarse. Play the level at the place where it stopped before you change it.
- **The explorer plays better than people.** That it wins says nothing about how hard a level is. Compare the length of its way with a person's.
- Use a handful of seeds in the tests, and many once, before a release.
- `check` of the monkey names what is always true: inside the level, every number finite, no list that only grows, never fewer than no lives.
- A run that the monkey broke is a recording. Put it into `test/replays` with the fix.

A route for a game with physics steers by looking at the state: it waits for a lift, jumps at an edge, and gives up with the number of the part where it is stuck. Test it with a dozen seeds.
