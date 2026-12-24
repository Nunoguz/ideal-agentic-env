import assert from "node:assert/strict";
import { test } from "node:test";
import { createDrawOrder, isBehind, pick, project, RISE, LEVEL, TILE_H, TILE_W, type Box } from "../src/game/iso.ts";
import { random } from "../src/sim/random.ts";

const state = { random: 42 };
const between = (a: number, b: number) => a + random(state) * (b - a);
const whole = (below: number) => Math.floor(random(state) * below);

/** What is really in front at a point of the screen: the box that the line of sight meets first. The slow truth. */
function seen<T extends Box>(boxes: readonly T[], px: number, py: number): T | null {
  const x0 = (py / (TILE_H / 2) + px / (TILE_W / 2)) / 2;
  const y0 = (py / (TILE_H / 2) - px / (TILE_W / 2)) / 2;
  let best: { box: T; z: number } | null = null;
  for (const box of boxes) {
    const top = Math.min(box.z + box.h, (box.x + box.w - x0) / RISE, (box.y + box.d - y0) / RISE);
    const bottom = Math.max(box.z, (box.x - x0) / RISE, (box.y - y0) / RISE);
    if (top - bottom > 1e-6 && (!best || top > best.z)) best = { box, z: top };
  }
  return best?.box ?? null;
}
const covers = (box: Box, px: number, py: number) => seen([box], px, py) !== null;

test("project: the corners of a tile, and height goes up", () => {
  assert.deepEqual(project(0, 0), { x: 0, y: 0 });
  assert.deepEqual(project(1, 0), { x: TILE_W / 2, y: TILE_H / 2 });
  assert.deepEqual(project(0, 1), { x: -TILE_W / 2, y: TILE_H / 2 });
  assert.deepEqual(project(1, 1, 2), { x: 0, y: TILE_H - 2 * LEVEL });
});

test("pick: the middle and all corners of every flat tile lead back to it", () => {
  const flat = (x: number, y: number) => (x >= 0 && y >= 0 && x < 12 && y < 12 ? 0 : undefined);
  for (let x = 0; x < 12; x++)
    for (let y = 0; y < 12; y++)
      for (const [dx, dy] of [[0.5, 0.5], [0.02, 0.02], [0.98, 0.02], [0.02, 0.98], [0.98, 0.98]] as const) {
        const p = project(x + dx, y + dy);
        assert.deepEqual(pick(p.x, p.y, flat, 3), { x, y });
      }
  assert.equal(pick(0, -5, flat, 3), null);
  assert.equal(pick(0, 12 * TILE_H + 5, flat, 3), null);
});

test("pick with heights finds what is seen: compared with the line of sight on 60 random maps", () => {
  let hits = 0;
  for (let map = 0; map < 60; map++) {
    const size = 6;
    const heights = Array.from({ length: size * size }, () => (whole(8) === 0 ? undefined : whole(4)));
    const heightAt = (x: number, y: number) => (x >= 0 && y >= 0 && x < size && y < size ? heights[y * size + x] : undefined);
    // Without the walls below level 0: there is nothing to tap.
    const columns = heights.flatMap((h, i) => (h === undefined ? [] : [{ x: i % size, y: Math.floor(i / size), z: -0.0001, w: 1, d: 1, h: h + 0.0001 }]));
    for (let i = 0; i < 200; i++) {
      const [px, py] = [between(-100, 100), between(-35, 100)];
      const truth = seen(columns, px, py);
      const picked = pick(px, py, heightAt, 3);
      assert.deepEqual(picked, truth && { x: truth.x, y: truth.y }, `map ${map}, point ${px}, ${py}`);
      if (picked) hits++;
    }
  }
  assert.ok(hits > 4000);
});

type Thing = Box & { name: string };
/** A map with heights and some things that stand on it, also between two tiles. */
function scene(): { fixed: Thing[]; moving: Thing[] } {
  const size = 5;
  const heights = Array.from({ length: size * size }, () => whole(4));
  const fixed = heights.map((h, i) => ({ name: `tile ${i}`, x: i % size, y: Math.floor(i / size), z: -1, w: 1, d: 1, h: h + 1 }));
  const moving: Thing[] = [];
  for (let tries = 0; tries < 12; tries++) {
    const w = between(0.2, 0.7);
    const [x, y] = [between(0, size - w), between(0, size - w)];
    const under = [[x, y], [x + w, y], [x, y + w], [x + w, y + w]].map(([a, b]) => heights[Math.floor(b!) * size + Math.floor(a!)]!);
    const box = { name: `thing ${tries}`, x, y, z: Math.max(...under), w, d: w, h: between(0.5, 2) };
    const inside = (o: Box) => o.x < x + w && x < o.x + o.w && o.y < y + w && y < o.y + o.d && o.z < box.z + box.h && box.z < o.z + o.h;
    if (!moving.some(inside)) moving.push(box);
  }
  return { fixed, moving };
}
/** Points where the picture would be wrong: the last thing drawn there is not the one that is in front. */
function wrongPoints(order: readonly Thing[], points: number): number {
  let wrong = 0;
  for (let i = 0; i < points; i++) {
    const [px, py] = [between(-80, 80), between(-45, 90)];
    if ((order.findLast((b) => covers(b, px, py)) ?? null) !== seen(order, px, py)) wrong++;
  }
  return wrong;
}

test("draw order: nothing in front is painted over, on 80 random scenes", () => {
  for (let i = 0; i < 80; i++) {
    const { fixed, moving } = scene();
    const order = createDrawOrder(fixed)(moving);
    assert.equal(order.length, fixed.length + moving.length);
    assert.equal(wrongPoints(order, 150), 0, `scene ${i}`);
  }
});

test("the usual shortcut, sorting by x + y, does paint over: this is why the order above exists", () => {
  let wrong = 0;
  for (let i = 0; i < 80; i++) {
    const { fixed, moving } = scene();
    const middle = (b: Box) => b.x + b.w / 2 + b.y + b.d / 2;
    wrong += wrongPoints([...fixed, ...moving].sort((a, b) => middle(a) - middle(b)), 150);
  }
  assert.ok(wrong > 50, `${wrong}`);
});

test("isBehind says nothing about things that do not meet on the screen", () => {
  const box = (x: number, y: number, z = 0): Box => ({ x, y, z, w: 1, d: 1, h: 1 });
  assert.deepEqual([isBehind(box(0, 0), box(1, 0)), isBehind(box(1, 0), box(0, 0))], [true, false]);
  assert.deepEqual([isBehind(box(0, 0), box(0, 0, 1)), isBehind(box(0, 0, 1), box(0, 0))], [true, false]);
  assert.deepEqual([isBehind(box(0, 5), box(5, 0)), isBehind(box(5, 0), box(0, 5))], [false, false]);
});
