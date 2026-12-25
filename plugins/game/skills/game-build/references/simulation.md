# The simulation: state, seed, recordings

One state object, one function that takes it one step further. No engine, no page, no clock.

- **Input is a number.** Every step gets the bits that are held. An analogue stick becomes a few fixed values first, for example -2 to 2.
- **State is plain data.** It can be copied, written as JSON and compared. No sprites, no `Map`, no functions.
- **Mathematics:** `+ - * /`, `Math.floor`, `Math.abs`, `Math.min`, `Math.max`, `Math.imul` and `Math.sqrt` give the same result everywhere. `Math.sin`, `Math.atan2`, `Math.pow` and `**` may differ between browsers. For angles use a table of whole degrees made once and written into the code, or a direction as x and y.
- **Order:** loop over arrays. Remove things after the loop, not during it. When two things hit at once, the order in the array decides, so it has to be the same every time.

## Seeded randomness

```ts file=game-web/src/sim/random.ts
// Seeded randomness (mulberry32). Its state is one integer inside the game state, so a seed and the inputs repeat a whole run.

/** The next number in [0, 1). It changes `state.random`. */
export function random(state: { random: number }): number {
  state.random = (state.random + 0x6d2b79f5) | 0;
  let t = state.random;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A whole number from 0 to `below` - 1. */
export const pick = (state: { random: number }, below: number): number => Math.floor(random(state) * below);
```

## Recordings

```ts file=game-web/src/sim/recording.ts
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
```

The hash must notice a rule that changed. The end of a run alone does not: a ball that lands on the same platform has the same end with another gravity. So the state carries a checksum of the way (`trail` in `references/platformer.md`), added to in every step.

## Levels as text

```ts file=game-web/src/sim/level.ts
// A level is text: every character is one tile. A mistake in it stops the start, not the player.
//   #  solid   =  one-way: stands from above, lets through from below   o  a seed to collect
//   ^  thorns  P  the start                                              G  the lantern, the goal

export type Level = { name: string; width: number; height: number; rows: readonly string[]; start: { x: number; y: number }; seeds: number };

const TILES = new Set("#=o^PG. ");

export function parseLevel(name: string, text: string): Level {
  const rows = text.split("\n").filter((r) => r.trim() !== "");
  const width = rows[0]?.length ?? 0;
  const fail = (why: string): never => {
    throw new Error(`level ${name}: ${why}`);
  };
  if (width < 4 || rows.length < 4) fail("needs at least 4 by 4 tiles");
  const count = { P: 0, G: 0, o: 0 };
  const start = { x: 0, y: 0 };
  rows.forEach((row, y) => {
    if (row.length !== width) fail(`row ${y + 1} has ${row.length} tiles, not ${width}`);
    [...row].forEach((tile, x) => {
      if (!TILES.has(tile)) fail(`row ${y + 1} has an unknown tile "${tile}"`);
      if (tile === "P" || tile === "G" || tile === "o") count[tile]++;
      if (tile === "P") Object.assign(start, { x, y });
    });
  });
  if (count.P !== 1 || count.G !== 1) fail("needs exactly one P and one G");
  return { name, width, height: rows.length, rows, start, seeds: count.o };
}
```

## Tests

Small levels as text make tests short:

```ts
test("the ball stops at the wall", () => {
  const level = parseLevel("test", "######\n#....#\n#P..G#\n######");
  const w = createWorld(level, 1);
  for (let i = 0; i < 60; i++) step(level, w, Input.left);
  assert.equal(w.x, TILE);
});
```

Also test: every recording ends with its hash, twice; every level has a recording that wins; another seed gives another run.
