import { most, type Cost } from "../game/cost.ts";
import { app } from "../game/app.ts";
import { createFollowCamera } from "../game/follow-camera.ts";
import { createInput } from "../game/input.ts";
import { createKeys } from "../game/keys.ts";
import { loadPhysics } from "../game/load-physics.ts";
import { createShell } from "../game/shell.ts";
import { createStick } from "../game/stick.ts";
import { installVerifyHook } from "../game/verify-hook.ts";
import type { Best } from "../main.ts";
import type { Recording } from "../sim/recording.ts";
import { climber, physicsOf, walk, type Climb } from "../sim/ruin.ts";
import level from "../sim/ruin-level.json" with { type: "json" };
import { createView } from "../scenes/ruin-3d.ts";
import model from "../scenes/ruin.glb?url";
import { findGame } from "./all.ts";

const Keys = { left: 1, right: 2, up: 4, down: 8, jump: 16, turnLeft: 32, turnRight: 64 } as const;

export async function start(best: Best): Promise<void> {
  const at = (id: string) => document.getElementById(id)!;
  const parent = at("game");
  const button = at("start") as HTMLButtonElement;
  button.disabled = true;
  at("text").textContent = "Loading the ruin …";
  let view: Awaited<ReturnType<typeof createView>>;
  try {
    [view] = await Promise.all([createView(level, model), loadPhysics()]);
  } catch (e) {
    console.error(e);
    at("text").textContent = "The game could not be loaded. Look at the connection and reload the page. It also needs WebGL.";
    return;
  }
  button.disabled = false;
  document.body.classList.add("wide");
  parent.prepend(view.canvas);

  const keys = createKeys(
    level.name,
    { "Walk left": Keys.left, "Walk right": Keys.right, "Walk away": Keys.up, "Walk back": Keys.down, Jump: Keys.jump, "Turn the camera left": Keys.turnLeft, "Turn the camera right": Keys.turnRight },
    { ArrowLeft: Keys.left, KeyA: Keys.left, ArrowRight: Keys.right, KeyD: Keys.right, ArrowUp: Keys.up, KeyW: Keys.up, ArrowDown: Keys.down, KeyS: Keys.down, Space: Keys.jump, KeyQ: Keys.turnLeft, KeyE: Keys.turnRight },
  );
  const input = createInput(
    keys,
    new Map([[at("jump"), Keys.jump]]),
    { left: 0, right: 0, jump: Keys.jump }, // the stick of a gamepad is read with all its directions in stick.ts
  );
  const stick = createStick(input, Keys, view.canvas, at("stick"));
  const game = climber(level);
  const camera = createFollowCamera(view.camera, level.face, (from, to) => {
    const run = session();
    return run ? physicsOf(run.world).freeWay(from, to) : 1;
  });
  const step = (held: number) => {
    const { x, z } = camera.onMap(stick.move(held));
    return walk(x, z, (held & Keys.jump) !== 0);
  };

  const how = matchMedia("(pointer: coarse)").matches
    ? "Walk with the left thumb, turn the camera with the right one."
    : "Walk with the arrow keys or WASD, jump with Space, turn the camera with Q and E or by dragging.";
  const { session, show } = createShell(
    game,
    { read: () => step(input.read()), release: stick.release },
    best.intro(level.name, `Collect three embers and light the beacon on the tower. ${how}`),
    ({ world }) => best.ended(level.name, world.step, `The beacon burns, with ${world.falls} falls,`),
  );

  const head = () => ({ x: view.player.x, y: view.player.y + 0.6, z: view.player.z });
  let shown: unknown = null;
  let felt = { taken: 0, falls: 0 };
  let last = performance.now();
  new ResizeObserver(() => {
    view.size(parent.clientWidth, parent.clientHeight);
    view.draw(); // a new size empties the canvas
  }).observe(parent);
  view.put(null, null, 1, () => level.start.y);
  camera.follow(head(), 0);
  await view.prepare();
  view.loop(() => {
    const now = performance.now();
    const ms = now - last;
    last = now;
    const run = session();
    if (run) {
      const fresh = run !== shown;
      if (fresh) camera.reset();
      shown = run;
      if (!run.paused) {
        camera.turn(stick.look(ms));
        view.pace(ms); // before drawing: a change empties the canvas
      }
      const part = run.frame(ms);
      // An ember and a fall can be felt. The rules do not know about it: the drawing notices that a number changed.
      const { taken, falls } = run.world;
      const all = { taken: taken.filter(Boolean).length, falls };
      if (!fresh && all.falls > felt.falls) app?.say({ type: "buzz", kind: "heavy" });
      else if (!fresh && all.taken > felt.taken) app?.say({ type: "buzz", kind: "light" });
      felt = all;
      view.put(run.before, run.world, part, physicsOf(run.world).groundUnder);
      camera.follow(head(), ms);
    }
    view.draw();
  });

  /** Draws a recording again, once for every second of it and in four directions, and gives the most that a picture needed. */
  function cost(recording: Recording): Cost | null {
    if (recording.level !== level.name) return null;
    const climb: Climb = game.create(recording.seed);
    const physics = physicsOf(climb);
    const eye = createFollowCamera(view.camera, level.face, physics.freeWay);
    let found: Cost = { drawCalls: 0, triangles: 0, textureMb: 0 };
    let steps = 0;
    for (const [n, times] of recording.inputs)
      for (let i = 0; i < times; i++) {
        game.step(climb, n);
        if (steps++ % 60) continue;
        view.put(climb, climb, 1, physics.groundUnder);
        for (let side = 0; side < 4; side++) {
          eye.turn({ x: Math.PI / 2, y: 0 });
          eye.follow(head(), 0);
          found = most(found, view.draw());
        }
      }
    game.free?.(climb);
    return found;
  }
  installVerifyHook(findGame, session, () => step(input.held()), { cost, show });
}
