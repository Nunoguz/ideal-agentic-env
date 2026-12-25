import assert from "node:assert/strict";
import { test } from "node:test";
import { createClock } from "../src/game/clock.ts";
import { padBits } from "../src/game/input.ts";
import { choose, nameOf } from "../src/game/keys.ts";
import { createSave } from "../src/game/save.ts";
import { createSession } from "../src/game/session.ts";
import { levels } from "../src/sim/levels.ts";
import { hash, play } from "../src/sim/recording.ts";
import { Input, platformer } from "../src/sim/world.ts";

test("a second is sixty steps at 30, 60, 120 and 144 pictures a second", () => {
  for (const fps of [30, 60, 120, 144]) {
    let steps = 0;
    const clock = createClock(1000 / 60, () => steps++);
    for (let i = 0; i < fps * 10; i++) clock.advance(1000 / fps);
    assert.ok(Math.abs(steps - 600) <= 1, `${fps}: ${steps}`);
  }
});

test("a long pause is not made up for, and the clock never goes back", () => {
  let steps = 0;
  const clock = createClock(10, () => steps++, 5);
  assert.equal(clock.advance(5000), 0);
  assert.equal(steps, 5);
  assert.equal(clock.advance(-50), 0);
  assert.equal(clock.advance(4), 0.4);
});

test("gamepad: stick with a dead zone, D-pad, lower button, and none at all", () => {
  const pad = (x: number, ...pressed: number[]) => ({ axes: [x], buttons: Array.from({ length: 17 }, (_, i) => ({ pressed: pressed.includes(i) })) });
  assert.equal(padBits(null, Input), 0);
  assert.equal(padBits(pad(0.2), Input), 0);
  assert.equal(padBits(pad(-0.9, 0), Input), Input.left | Input.jump);
  assert.equal(padBits(pad(0, 15), Input), Input.right);
  assert.equal(padBits({ axes: [], buttons: [] }, Input), 0);
});

type Save = { best: Record<string, number> };
const isSave = (d: unknown): d is Save => typeof d === "object" && d !== null && typeof (d as Save).best === "object";
function memory(start: Record<string, string> = {}) {
  const data = new Map(Object.entries(start));
  return { data, getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) };
}
const saveIn = (store: () => ReturnType<typeof memory>) => createSave<Save>(store, "s", { best: {} }, [(old: { best: number }) => ({ best: { one: old.best } })], isSave);

test("saves: new, stored, and an old version carried over", () => {
  const store = memory();
  const save = saveIn(() => store);
  assert.deepEqual(save.load(), { data: { best: {} }, status: "new" });
  assert.equal(save.store({ best: { one: 5 } }), true);
  assert.deepEqual(save.load(), { data: { best: { one: 5 } }, status: "ok" });
  assert.deepEqual(saveIn(() => memory({ s: '{"version":1,"data":{"best":9}}' })).load(), { data: { best: { one: 9 } }, status: "ok" });
});

test("saves: what cannot be read is kept aside", () => {
  for (const text of ['{"version":1,"da', "null", '{"version":2,"data":7}', '{"version":0,"data":{"best":{}}}', '{"data":{"best":{}}}']) {
    const store = memory({ s: text });
    const save = saveIn(() => store);
    assert.equal(save.load().status, "broken", text);
    assert.equal(store.data.get("s.broken"), text);
    assert.equal(save.store({ best: {} }), true);
  }
});

test("saves: a newer version is not overwritten, and blocked storage does not stop the game", () => {
  const newer = memory({ s: '{"version":3,"data":{}}' });
  const save = saveIn(() => newer);
  assert.equal(save.load().status, "newer");
  assert.equal(save.store({ best: {} }), false);
  assert.equal(newer.data.get("s"), '{"version":3,"data":{}}');
  const blocked = saveIn(() => {
    throw new Error("SecurityError");
  });
  assert.equal(blocked.load().status, "unavailable");
  assert.equal(blocked.store({ best: {} }), false);
});

test("a session records what it was given, stands still in a pause, and draws between two states", () => {
  let bits: number = Input.right;
  let won = 0;
  const game = platformer(levels[0]!);
  const session = createSession(game, 3, () => bits, () => won++);
  for (let i = 0; i < 100; i++) session.frame(7);
  bits = Input.right | Input.jump;
  for (let i = 0; i < 100; i++) session.frame(21);
  const recording = session.recording();
  assert.equal(recording.inputs.length, 2);
  assert.equal(hash(play(game, recording)), recording.hash);

  const { steps } = session;
  assert.equal(session.world.step, steps);
  assert.equal(session.before.step, steps - 1);
  session.pause(true);
  session.frame(1000);
  assert.equal(session.steps, steps);
  session.pause(false);
  session.frame(1000 / 60);
  assert.ok(Math.abs(session.frame(1000 / 120) - 0.5) < 0.01);
  assert.equal(won, 0);
});

test("keys: a choice replaces the old keys, and no action is left without one", () => {
  const usual = { ArrowLeft: 1, KeyA: 1, ArrowRight: 2, Space: 4 };
  assert.deepEqual(choose(usual, 1, "KeyJ"), { ArrowRight: 2, Space: 4, KeyJ: 1 });
  assert.deepEqual(choose(usual, 1, "Space"), { ArrowRight: 2, ArrowLeft: 4, Space: 1 }, "the two change places");
  assert.deepEqual(choose(usual, 4, "KeyA"), { ArrowLeft: 1, ArrowRight: 2, KeyA: 4 }, "the other still has a key");
  assert.deepEqual(choose(usual, 4, "Space"), usual);
  assert.deepEqual(["KeyA", "Digit1", "ArrowLeft", "Space"].map(nameOf), ["A", "1", "Arrow Left", "Space"]);
});
