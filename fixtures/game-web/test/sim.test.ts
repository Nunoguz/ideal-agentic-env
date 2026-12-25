import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { findGame } from "../src/games/all.ts";
import { lamplighter } from "../src/sim/courtyard.ts";
import { courtyards } from "../src/sim/courtyards.ts";
import { parseLevel } from "../src/sim/level.ts";
import { levels } from "../src/sim/levels.ts";
import { hash, play, type Game, type Recording } from "../src/sim/recording.ts";
import { createWorld, Input, platformer, SIZE, step, TILE, type World } from "../src/sim/world.ts";

const room = (rows: string) => parseLevel("test", rows);
const run = (w: World, level: ReturnType<typeof room>, bits: number, steps: number) => {
  for (let i = 0; i < steps; i++) step(level, w, bits);
};

// Every bug of a run becomes a recording here. A changed rule changes the hash: make the recording again, on purpose.
const games = [...levels.map(platformer), ...courtyards.map(lamplighter), (await findGame("ruin"))!] as Game<{ won: boolean }>[];
const folder = new URL("./replays/", import.meta.url);
const recordings = readdirSync(folder).map((file) => {
  const recording = JSON.parse(readFileSync(new URL(file, folder), "utf8")) as Recording;
  return { file, recording, game: games.find((g) => g.name === recording.level)! };
});

for (const { file, recording, game } of recordings)
  test(`recording ${file} ends the same, twice`, () => {
    assert.equal(recording.rules, game.rules);
    const [first, second] = [play(game, recording), play(game, recording)];
    assert.deepEqual(first, second);
    assert.equal(hash(first), recording.hash);
  });

test("every level can be won: a recording proves it", () => {
  const won = recordings.filter(({ game, recording }) => play(game, recording).won).map(({ game }) => game.name);
  assert.deepEqual([...new Set(won)].sort(), games.map((g) => g.name).sort());
});

test("another seed is another run, the same seed the same", () => {
  const inputs: Recording["inputs"] = [[Input.right, 400]];
  const end = (seed: number) => hash(play(platformer(levels[0]!), { seed, inputs }));
  assert.equal(end(1), end(1));
  assert.notEqual(end(1), end(2));
});

const FLAT = "########\n#......#\n#......#\n#......#\n#......#\n#P....G#\n########";

test("the ball stands on the floor and stops at the wall", () => {
  const level = room(FLAT);
  const w = createWorld(level, 1);
  run(w, level, Input.left, 60);
  assert.equal(w.x, TILE);
  assert.equal(w.y, 6 * TILE - SIZE);
  assert.ok(w.onGround);
});

test("a short press makes a small jump, holding makes a high one, and holding does not jump again", () => {
  const level = room(FLAT);
  const top = (held: number) => {
    const w = createWorld(level, 1);
    run(w, level, 0, 2);
    let min = w.y;
    for (let i = 0; i < 80; i++) {
      step(level, w, i < held ? Input.jump : 0);
      min = Math.min(min, w.y);
    }
    return { height: 6 * TILE - SIZE - min, w };
  };
  assert.ok(top(2).height > 4 && top(2).height < TILE * 1.2, `${top(2).height}`);
  assert.ok(top(80).height > TILE * 2.5);
  assert.ok(top(80).w.onGround, "still held, and on the floor");
});

test("a jump counts a few steps after the edge, and a few steps before the floor", () => {
  const ledge = room("##########\n#........#\n#........#\n#........#\n#P.......#\n####.....#\n#........#\n#.......G#\n##########");
  const jumpAfter = (late: number) => {
    const w = createWorld(ledge, 1);
    while (w.onGround || w.step < 3) step(ledge, w, Input.right);
    run(w, ledge, Input.right, late);
    step(ledge, w, Input.right | Input.jump);
    return w.vy < 0;
  };
  assert.deepEqual([jumpAfter(0), jumpAfter(3), jumpAfter(12)], [true, true, false]);

  const level = room(FLAT);
  const w = createWorld(level, 1);
  w.y -= 20;
  while (w.y < 6 * TILE - SIZE - 6) step(level, w, 0);
  assert.ok(!w.onGround);
  run(w, level, Input.jump, 5);
  assert.ok(w.vy < 0, "pressed in the air, jumped on the floor");
});

test("a one-way platform lets the ball through from below and carries it from above", () => {
  const level = room("########\n#......#\n#......#\n#......#\n#======#\n#P....G#\n########");
  const w = createWorld(level, 1);
  run(w, level, 0, 2);
  run(w, level, Input.jump, 80);
  assert.equal(w.y, 4 * TILE - SIZE);
});

test("the lantern lights only with every seed; thorns and drops send back and keep the seeds", () => {
  const level = room("########\n#......#\n#......#\n#P.G.o^#\n########");
  const w = createWorld(level, 1);
  run(w, level, Input.right, 25);
  assert.equal(w.won, false);
  while (w.falls === 0) step(level, w, Input.right);
  assert.equal(w.seeds.length, 1);
  assert.equal(Math.floor(w.x / TILE), 1);
  run(w, level, Input.right, 40);
  assert.equal(w.won, true);
  const { step: end } = w;
  run(w, level, Input.left, 10);
  assert.equal(w.step, end, "nothing moves after the end");

  const wet = createWorld(level, 1);
  wet.drops.push({ x: wet.x + 5, y: wet.y - 4 });
  run(wet, level, 0, 4);
  assert.equal(wet.falls, 1);
});

test("a mistake in a level is named", () => {
  assert.throws(() => room("####\n#P.#\n#..#\n####"), /exactly one P and one G/);
  assert.throws(() => room("####\n#PG#\n#.#\n####"), /row 3 has 3 tiles, not 4/);
  assert.throws(() => room("####\n#PG#\n#x.#\n####"), /unknown tile "x"/);
});
