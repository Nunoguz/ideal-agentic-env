// The 3D game without a screen: physics, rules, the level from the model, and the camera.
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { test } from "node:test";
import { Document } from "@gltf-transform/core";
import { PerspectiveCamera } from "three";
import { createFollowCamera } from "../src/game/follow-camera.ts";
import { loadPhysics } from "../src/game/load-physics.ts";
import { createSharpness } from "../src/game/sharpness.ts";
import { withDeadZone } from "../src/game/stick.ts";
import { FEET, type Block, type Space } from "../src/sim/physics.ts";
import { hash, play, type Recording } from "../src/sim/recording.ts";
import { climber, physicsOf, placeOfLift, walk, type Climb, type Ruin } from "../src/sim/ruin.ts";
// @ts-expect-error a tool in JavaScript, without types
import { bake, rulesOf } from "../tools/level.mjs";
import { playRuin } from "./ruin-bot.ts";

await loadPhysics();
const file = (path: string) => new URL(`../${path}`, import.meta.url);
const ruin: Ruin = JSON.parse(readFileSync(file("src/sim/ruin-level.json"), "utf8"));

const box = (x: number, y: number, z: number, half: [number, number, number], tilt = 0): Block => ({ at: { x, y, z }, turn: { x: 0, y: 0, z: Math.sin(tilt / 2), w: Math.cos(tilt / 2) }, half: { x: half[0], y: half[1], z: half[2] } });
const FLOOR = box(0, -0.5, 0, [30, 0.5, 30]);
/** A small level: a floor, and what the test is about. The ember is out of reach. */
const world = (space: Partial<Space> & { floor?: boolean } = {}): Ruin => ({
  name: "test", start: { x: 0, y: 0, z: 0 }, face: { x: 0, z: -1 }, beacon: { x: 99, y: 0, z: 0 }, embers: [{ x: 99, y: 0, z: 0 }], bottom: -5,
  meshes: [], crates: [], lifts: [], ...space, blocks: [...(space.floor === false ? [] : [FLOOR]), ...(space.blocks ?? [])],
});
function run(level: Ruin, inputs: [input: number, steps: number][], each?: (c: Climb) => void): Climb {
  const game = climber(level);
  const c = game.create(1);
  for (const [input, steps] of inputs) for (let i = 0; i < steps; i++) {
    game.step(c, input);
    each?.(c);
  }
  game.free!(c);
  return c;
}
const EAST = walk(1, 0, false);
const STAND = walk(0, 0, false);
const near = (a: number, b: number, by: number, what: string) => assert.ok(Math.abs(a - b) <= by, `${what}: ${a}, not ${b}`);

test("the input: every direction and nothing at all", () => {
  assert.equal(STAND, 0);
  const west = run(world(), [[walk(-1, 0, false), 60]]).player;
  const diagonal = run(world(), [[walk(1, 1, false), 60]]).player;
  assert.ok(west.x < -4 && Math.abs(west.z) < 0.01);
  near(Math.hypot(diagonal.x, diagonal.z), -west.x, 0.15, "a diagonal is not faster");
});

test("walking never stops for a step, on flat ground and on a lift that moves", () => {
  const smooth = (level: Ruin, wait: number) => {
    let last = 0;
    let still = 0;
    let steps = 0;
    run(level, [[STAND, wait], [walk(0, 1, false), 90]], ({ step, player }) => {
      if (step > wait + 20 && player.z - last < 0.03) still++;
      last = player.z;
      steps++;
    });
    assert.equal(steps, wait + 90);
    return still;
  };
  assert.equal(smooth(world(), 0), 0);
  const lift = { at: { x: 0, y: -0.2, z: 0 }, to: { x: 40, y: -0.2, z: 0 }, half: { x: 2, y: 0.2, z: 20 } };
  assert.equal(smooth(world({ floor: false, lifts: [lift] }), 61), 0);
});

test("a lift carries the player exactly, sideways, up and down", () => {
  for (const to of [{ x: 6, y: -0.2, z: 0 }, { x: 0, y: 4, z: 0 }]) {
    const level = world({ floor: false, lifts: [{ at: { x: 0, y: -0.2, z: 0 }, to, half: { x: 1.5, y: 0.2, z: 1.5 } }] });
    let moved = 0;
    run(level, [[STAND, 600]], (c) => {
      const lift = placeOfLift(level, 0, c.lifts[0]!);
      moved = Math.max(moved, Math.hypot(lift.x, lift.y + 0.2));
      near(c.player.x, lift.x, 0.02, `beside it in step ${c.step}`);
      near(c.player.y, lift.y + 0.2 + FEET, 0.03, `above it in step ${c.step}`);
    });
    assert.ok(moved > 4);
  }
});

test("stairs and gentle slopes are walked up, steep ones and walls are not", () => {
  const stairs = Array.from({ length: 6 }, (_, i) => box(2 + i * 0.5, 0.15 * (i + 1), 0, [0.25, 0.15 * (i + 1), 2]));
  assert.ok(run(world({ blocks: [...stairs, box(6.5, 0.9, 0, [1.75, 0.9, 2])] }), [[EAST, 90]]).player.y > 1.8 + FEET - 0.05);
  const slope = (angle: number) => run(world({ blocks: [box(2 + 5 * Math.cos(angle), 5 * Math.sin(angle) - 0.1, 0, [5, 0.1, 2], angle)] }), [[EAST, 120]]).player.y;
  assert.ok(slope(0.6) > 2);
  near(slope(1.05), FEET, 0.05, "60 degrees");
  const p = run(world({ blocks: [box(3, 2, 0, [0.5, 2, 5])] }), [[EAST, 90]]).player;
  near(p.x, 2.13, 0.03, "stands at the wall");
  near(p.vx, 0, 0.4, "and has no speed left");
});

test("jumping: the height, a late press, an early press, and under a ceiling", () => {
  const jump = walk(0, 0, true);
  let top = 0;
  const highest = (c: Climb) => (top = Math.max(top, c.player.y - FEET));
  run(world(), [[STAND, 5], [jump, 40]], highest);
  assert.ok(top > 1.1 && top < 1.3, `${top}`);
  top = 0;
  run(world(), [[STAND, 5], [jump, 1], [STAND, 40]], highest);
  assert.ok(top < 0.7, "let go early: a small jump");
  // Held for ever it is one jump; pressed shortly before landing it is a second one.
  let jumps = 0;
  const count = (c: Climb) => void (c.player.vy > 6.9 && jumps++);
  run(world(), [[STAND, 5], [jump, 200]], count);
  assert.equal(jumps, 1);
  jumps = 0;
  run(world(), [[STAND, 5], [jump, 30], [STAND, 6], [jump, 30]], count);
  assert.equal(jumps, 2);
  let under = 0;
  run(world({ blocks: [box(0, 1.8, 0, [3, 0.1, 3])] }), [[STAND, 5], [jump, 30]], (c) => void (!c.player.ground && under++));
  assert.ok(under < 15, `hangs under the ceiling for ${under} steps`);
});

test("a crate is pushed and not climbed, and a fall puts it back", () => {
  const level = world({ crates: [box(2, 0.5, 0, [0.5, 0.5, 0.5])] });
  const pushed = run(level, [[EAST, 90]]);
  assert.ok(pushed.crates[0]!.x > 3 && pushed.player.y < FEET + 0.1);
  // The floor ends at 30 metres.
  let falls = 0;
  run(level, [[EAST, 1200]], (c) => {
    if (c.falls === falls) return;
    falls = c.falls;
    near(c.crates[0]!.x, 2, 1e-6, "the crate after a fall");
    near(c.player.x, 0, 1e-6, "the player after a fall");
  });
  assert.ok(falls >= 1);
});

test("the level can be won with every seed, without a fall", () => {
  const ends = new Set<string>();
  for (let seed = 0; seed < 12; seed++) {
    const { climb, stuckAt } = playRuin(ruin, seed * 7919);
    assert.equal(stuckAt, -1, `seed ${seed * 7919} is stuck in part ${stuckAt}`);
    assert.equal(climb.falls, 0);
    ends.add(hash(climb));
    climber(ruin).free!(climb);
  }
  assert.equal(ends.size, 12, "another seed is another run");
});

test("the recording ends as it did, twice; questions of the drawing change nothing", () => {
  const recording: Recording = JSON.parse(readFileSync(file("test/replays/beacon-ruin.json"), "utf8"));
  const game = climber(ruin);
  const first = play(game, recording);
  assert.equal(hash(first), recording.hash);
  assert.ok(first.won);
  game.free!(first);
  const c = game.create(recording.seed);
  for (const [input, steps] of recording.inputs) for (let i = 0; i < steps; i++) {
    game.step(c, input);
    physicsOf(c).freeWay(c.player, { x: c.player.x + 4, y: c.player.y + 2, z: c.player.z + 4 });
    physicsOf(c).groundUnder(c.player);
  }
  assert.equal(hash(c), recording.hash);
  assert.throws(() => physicsOf(structuredClone(c)), /only the one from create/);
  game.free!(c);
  assert.throws(() => physicsOf(c), /only the one from create/);
});

test("the numbers of the level come from the model as it is now", async () => {
  const dir = mkdtempSync(join(tmpdir(), "ruin-"));
  try {
    await bake(file("art/ruin.glb").pathname, join(dir, "ruin.json"));
    assert.equal(readFileSync(join(dir, "ruin.json"), "utf8"), readFileSync(file("src/sim/ruin-level.json"), "utf8"), "run npm run level");
  } finally {
    rmSync(dir, { recursive: true });
  }
});

test("a mistake in the model stops the build and is named", () => {
  const doc = new Document();
  const scene = doc.createScene();
  for (const name of ["start", "start.001", "ember", "lift-a", "emebr"]) scene.addChild(doc.createNode(name));
  assert.throws(() => rulesOf(doc, "broken"), (e: Error) => ['needs exactly one "start", has 2', 'needs exactly one "beacon", has 0', '"emebr" has no mesh and no known name', "nothing is solid"].every((part) => e.message.includes(part)));
});

test("a direction on the screen becomes one on the map, however the camera stands", () => {
  const eye = new PerspectiveCamera();
  const camera = createFollowCamera(eye, { x: 0, z: -1 }, () => 1);
  const head = { x: 3, y: 1, z: 7 };
  for (let i = 0; i < 8; i++) {
    camera.turn({ x: 0.7, y: 0 });
    camera.follow(head, 16);
    const away = { x: head.x - eye.position.x, z: head.z - eye.position.z };
    const long = Math.hypot(away.x, away.z);
    const up = camera.onMap({ x: 0, y: 1 });
    const right = camera.onMap({ x: 1, y: 0 });
    near(up.x, away.x / long, 1e-9, "up is away from the camera");
    near(up.z, away.z / long, 1e-9, "up is away from the camera");
    near(right.x, -up.z, 1e-9, "right is to the right of it");
    near(right.z, up.x, 1e-9, "right is to the right of it");
  }
});

test("the camera comes in front of a wall at once and goes back slowly, equally fast on every screen", () => {
  const eye = new PerspectiveCamera();
  let free = 1;
  const camera = createFollowCamera(eye, { x: 0, z: -1 }, () => free);
  const distance = () => eye.position.length();
  const at = { x: 0, y: 0, z: 0 };
  camera.follow(at, 16);
  const far = distance();
  free = 0.3;
  camera.follow(at, 16);
  near(distance(), far * 0.3, 0.01, "in front of the wall");
  const back = (pictures: number) => {
    free = 0.3;
    camera.follow(at, 16);
    free = 1;
    for (let i = 0; i < pictures; i++) camera.follow(at, 500 / pictures);
    return distance();
  };
  const slow = back(15);
  assert.ok(slow < far && slow > far * 0.5);
  near(back(60), slow, 0.01, "30 and 120 pictures a second");
});

test("a stick that does not come back to the middle gives nothing", () => {
  assert.deepEqual(withDeadZone(0.15, -0.1), { x: 0, y: 0 });
  near(withDeadZone(0.21, 0).x, 0.0125, 1e-9, "starts at 0");
  near(withDeadZone(0, 1).y, 1, 1e-9, "ends at 1");
});

test("a device that cannot keep up gets fewer pixels, and only as long as that helps", () => {
  /** What a device makes of it: the time of a picture for a pixel ratio, for ten seconds. */
  const settle = (best: number, time: (ratio: number, at: number) => number) => {
    const used: number[] = [];
    const sharp = createSharpness(best, (ratio) => used.push(ratio));
    for (let at = 0; at < 10_000; ) {
      const ms = time(used.at(-1)!, at);
      sharp.picture(ms);
      at += ms;
    }
    return used;
  };
  assert.deepEqual(settle(2, () => 16.7), [2], "fast enough");
  assert.deepEqual(settle(2, (_, at) => (at % 400 < 60 ? 60 : 16.7)), [2], "stumbles");
  assert.deepEqual(settle(2, () => 33.3), [2, 1.4, 2], "a screen with 30 pictures: back to the best");
  assert.deepEqual(settle(2, (ratio) => Math.max(16.7, 10 * ratio * ratio)), [2, 1.4], "enough after one step");
  assert.equal(settle(2, (ratio) => 200 * ratio * ratio).at(-1), 0.5, "never less than half");
  let turn = 0;
  assert.equal(settle(1, (ratio) => (turn++ % 2 ? 8 : 150 * ratio * ratio)).at(-1), 0.5, "short and long in turn");
  assert.deepEqual(settle(2, (ratio, at) => (at < 5000 ? 16.7 : 8 * ratio * ratio)), [2, 1.4], "a phone that gets hot");
});
