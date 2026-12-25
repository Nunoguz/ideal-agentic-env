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
