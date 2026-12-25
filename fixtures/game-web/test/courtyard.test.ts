import assert from "node:assert/strict";
import { test } from "node:test";
import { lamplighter, nextToward, parseCourtyard, placeOf, STEPS_PER_TILE, tap, Walk, type Courtyard, type Evening } from "../src/sim/courtyard.ts";

const yard = (text: string) => parseCourtyard("test", text);
const run = (y: Courtyard, e: Evening, input: number, steps: number) => {
  for (let i = 0; i < steps; i++) lamplighter(y).step(e, i === 0 || input < 16 ? input : 0);
};
const begin = (y: Courtyard) => lamplighter(y).create(1);

test("the lamplighter walks from tile to tile, climbs one level and not two, and stays on the map", () => {
  const y = yard("0P 1. 3.\n0. 0. 0.\n0. 0. 0L");
  const e = begin(y);
  run(y, e, Walk.right, STEPS_PER_TILE);
  assert.equal(e.player.from, 1);
  run(y, e, Walk.right, STEPS_PER_TILE);
  assert.equal(e.player.from, 1, "level 3 is too high");
  run(y, e, Walk.up, STEPS_PER_TILE);
  assert.equal(e.player.from, 1, "the edge of the map");
  run(y, e, Walk.left, STEPS_PER_TILE);
  run(y, e, Walk.left, STEPS_PER_TILE);
  assert.equal(e.player.from, 0, "not into the row above");
});

test("a tapped tile is reached around what is too high, a lamp from the tile beside it", () => {
  const y = yard("0P 2. 0.\n0. 2. 0.\n0. 0. 0L");
  const e = begin(y);
  const way = [e.player.from];
  run(y, e, tap(8), 1);
  for (let i = 0; i < 200; i++) {
    run(y, e, 0, 1);
    if (way.at(-1) !== e.player.from) way.push(e.player.from);
  }
  assert.deepEqual(way, [0, 3, 6, 7], "the lamp beside tile 7 is lit and the evening ends");
  assert.equal(e.won, true);
  assert.equal(nextToward(y, 0, 1), 0, "no way up: stay");
  assert.equal(nextToward(y, 0, 8), 3);
  assert.equal(nextToward(y, 7, 8), 7, "already beside the lamp");
});

test("a direction ends the walk to a tapped tile; a tap outside the map does nothing", () => {
  const y = yard("0P 0. 0.\n0. 0. 0.\n0. 0. 0L");
  const e = begin(y);
  run(y, e, tap(2), 4);
  assert.equal(e.target, 2);
  run(y, e, Walk.down, 1);
  assert.equal(e.target, -1);
  run(y, e, tap(99), 1);
  assert.equal(e.target, -1);
});

test("the feet are never inside a tile while climbing", () => {
  const y = yard("0P 1. 0.\n0. 0. 0.\n0. 0. 0L");
  const e = begin(y);
  for (let i = 0; i < 2 * STEPS_PER_TILE; i++) {
    run(y, e, Walk.right, 1);
    const { x, z } = placeOf(y, e.player);
    const under = Math.max(...[x - 0.25, x + 0.249].map((v) => y.heights[Math.floor(v)]!));
    assert.ok(z >= under - 1e-9, `at ${x} the feet are at ${z}, the tile at ${under}`);
  }
});

test("a draught blows out the last lamp once, then leaves some time", () => {
  const y = yard("0L 0. 0. 0L\n0P 0. 0. 0.\n0a 0. 0. 0a\n0. 0. 0. 0.");
  const e = begin(y);
  run(y, e, 0, 1);
  assert.deepEqual(e.lit, [0]);
  run(y, e, Walk.down, STEPS_PER_TILE); // into the draught's way
  let steps = 0;
  while (e.lost === 0 && steps++ < 2000) run(y, e, 0, 1);
  assert.equal(e.lost, 1);
  assert.deepEqual(e.lit, []);
  run(y, e, 0, 30);
  assert.equal(e.lost, 1);
});

test("a mistake in a courtyard is named", () => {
  assert.throws(() => yard("0P 0L\n0."), /row 2 has 1 tiles, not 2/);
  assert.throws(() => yard("0P 0L\n0. xx"), /row 2, tile 2: "xx"/);
  assert.throws(() => yard("0P 0.\n0. 0."), /at least one L/);
  assert.throws(() => yard("0P 0L\n0a 0."), /exactly two ends/);
  assert.throws(() => yard("0P 0L 0a\n0. 0. 0.\n0a 0. 0."), /not in one line/);
  assert.throws(() => yard("0a 1. 0a\n0P 0. 0.\n0. 0. 0L"), /not level/);
});
