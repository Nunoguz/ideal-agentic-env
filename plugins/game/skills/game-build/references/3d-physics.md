# 3D: physics and a character that walks

The same split as in 2D: the rules run without a screen, one step is 1/60 second, a run is a seed and its inputs. Physics stands beside the state and is read back after each step. Rapier (Apache-2.0) gives the same end in Node, Chromium, WebKit and Firefox; the example's recording proves it in CI.

Ask before adding it: `@dimforge/rapier3d` is about 1.2 MB (gzip). Load it only on the page of the game. A game with a few boxes and no pushing or falling things may not need an engine at all.

**Two packages of the same version.** `@dimforge/rapier3d-compat` runs in Node, so tests use it and the code imports it. The browser gets `@dimforge/rapier3d` by an alias in `vite.config.ts`: a separate wasm file, a quarter less to download.

```ts file=game-web/vite.config.ts
import { defineConfig } from "vite";
import { oneFile, oneFileBuild } from "./tools/one-file.ts";

export default defineConfig(({ mode }) =>
  mode === "app"
    ? { plugins: [oneFile("app/assets")], build: oneFileBuild }
    : {
        // The same physics in two packages. "-compat" carries its WebAssembly as text: for Node, where the tests are, and for the one file
        // of the app. A website gets the other one: a quarter less to download, and nothing to decode before it can start.
        resolve: { alias: { "@dimforge/rapier3d-compat": "@dimforge/rapier3d" } },
      },
);
```

```ts file=game-web/src/game/load-physics.ts
import RAPIER from "@dimforge/rapier3d-compat";

/** Once, before the first run: a step of the simulation cannot wait. */
export async function loadPhysics(): Promise<void> {
  await (RAPIER as Partial<typeof RAPIER>).init?.(); // the package for the browser has none: importing it loads everything (vite.config.ts)
}
```

`game-sim-check` needs `"simImports": ["@dimforge/rapier3d-compat"]` in the `game` block. Rapier is the one package of a simulation that this plugin has tested. With another physics engine prove first that a recording ends the same in every browser.

## The physics

```ts file=game-web/src/sim/physics.ts
// The physics of a 3D level: what is solid, what can be pushed, what moves by itself, and a character that walks on it.
// Rapier gives the same numbers in every browser and in Node, as long as everything is created in the same order.
import RAPIER from "@dimforge/rapier3d-compat";

export type Vec = { x: number; y: number; z: number };
export type Turn = Vec & { w: number };
export type Block = { at: Vec; turn: Turn; half: Vec };
/** What tools/level.mjs takes out of the model. In metres, y is up. */
export type Space = {
  blocks: Block[];
  meshes: { points: number[]; triangles: number[] }[];
  crates: Block[];
  lifts: { at: Vec; to: Vec; half: Vec }[];
};
export type Pose = Vec & { turn: [number, number, number, number] };

export const STEP = 1 / 60;
export const GRAVITY = 22; // more than on earth: with 9.8 a jump of a game feels like one on the moon
const RADIUS = 0.35;
const HALF = 0.35; // of the straight part of the capsule
const SKIN = 0.02; // a small gap, or the character sticks to walls
/** From the middle of the character down to the ground. */
export const FEET = RADIUS + HALF + SKIN;
const CRATE_DENSITY = 60; // kilograms in a cubic metre
const STAIR = 0.35;
const NOT_TURNED = { x: 0, y: 0, z: 0, w: 1 };
// Who meets whom, as Rapier writes it: the group a thing is in, and the groups it meets. Everything else meets all.
const CRATES = 0x0001_0001;
const WALKER = 0x0002_0002;

/** Needs `await RAPIER.init()` before (src/game/load-physics.ts): a step cannot wait. */
export function createPhysics(space: Space, start: Vec) {
  const world = new RAPIER.World({ x: 0, y: -GRAVITY, z: 0 });
  world.timestep = STEP;
  const box = ({ x, y, z }: Vec) => RAPIER.ColliderDesc.cuboid(x, y, z);
  for (const { at, turn, half } of space.blocks) world.createCollider(box(half).setTranslation(at.x, at.y, at.z).setRotation(turn));
  // Without the flag things stumble over the edges between the triangles of a flat ground.
  for (const { points, triangles } of space.meshes) world.createCollider(RAPIER.ColliderDesc.trimesh(new Float32Array(points), new Uint32Array(triangles), RAPIER.TriMeshFlags.FIX_INTERNAL_EDGES));
  const crates = space.crates.map(({ at, turn, half }) => {
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.dynamic().setTranslation(at.x, at.y, at.z).setRotation(turn));
    world.createCollider(box(half).setDensity(CRATE_DENSITY).setFriction(0.6).setCollisionGroups(CRATES), body);
    return body;
  });
  const lifts = space.lifts.map(({ at, half }) => {
    // Two bodies in one place. The first carries crates. On such a moving body the character controller stops walking (measured
    // with 0.21: 0.2 of 1.5 metres a second are left), so the character gets one that counts as a wall and is put where the other is.
    const body = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(at.x, at.y, at.z));
    const floor = world.createRigidBody(RAPIER.RigidBodyDesc.fixed().setTranslation(at.x, at.y, at.z));
    const forCrates = world.createCollider(box(half).setCollisionGroups(CRATES), body).handle;
    const forWalker = world.createCollider(box(half).setCollisionGroups(WALKER), floor).handle;
    return { body, floor, forCrates, forWalker };
  });

  const player = world.createRigidBody(RAPIER.RigidBodyDesc.kinematicPositionBased().setTranslation(start.x, start.y, start.z));
  const capsule = world.createCollider(RAPIER.ColliderDesc.capsule(HALF, RADIUS), player);
  const character = world.createCharacterController(SKIN);
  character.enableAutostep(STAIR, 0.2, true); // true: or a jump that just misses the top of a crate hangs on its edge
  character.enableSnapToGround(0.3); // or it hops down stairs and slopes
  character.setMaxSlopeClimbAngle(0.87); // 50 degrees
  character.setMinSlopeSlideAngle(0.87);
  character.setApplyImpulsesToDynamicBodies(true);
  character.setCharacterMass(60);

  const forWalker = (c: RAPIER.Collider) => c.handle !== capsule.handle && !lifts.some((l) => l.forCrates === c.handle);

  // Before the first step nothing is found: the character would fall through the ground.
  world.step();

  return {
    /**
     * Moves the character by `way` as far as it can go, and by `carry` with the lift it stands on. `stops` are the directions in
     * which walls, ceilings and the ground push back. A stair that was climbed and a crate that is pushed are not among them.
     */
    walk(way: Vec, carry: Vec): { ground: boolean; stops: Vec[] } {
      character.computeColliderMovement(capsule, way, undefined, undefined, forWalker);
      const moved = character.computedMovement();
      const from = player.translation();
      // The lift has not moved yet, so the way is found beside it and the carrying added. A lift must not run into a wall.
      player.setNextKinematicTranslation({ x: from.x + moved.x + carry.x, y: from.y + moved.y + carry.y, z: from.z + moved.z + carry.z });
      const climbed = moved.y - way.y > 0.01;
      const blocked = !climbed && Math.abs(moved.x - way.x) + Math.abs(moved.z - way.z) > 0.5 * (Math.abs(way.x) + Math.abs(way.z));
      const stops: Vec[] = [];
      for (let i = 0; i < character.numComputedCollisions(); i++) {
        const { collider, normal1: n } = character.computedCollision(i)!;
        if (collider?.parent()?.isDynamic() || (!blocked && n.y >= 0)) continue;
        stops.push({ x: n.x, y: n.y, z: n.z });
      }
      return { ground: character.computedGrounded(), stops };
    },
    /** The lift under the feet, or -1. Asked with a ball and not with a line, or it ends when the middle is past the edge. */
    liftUnder(): number {
      const under = world.castShape(player.translation(), NOT_TURNED, { x: 0, y: -1, z: 0 }, new RAPIER.Ball(RADIUS * 0.9), 0, FEET, true, undefined, undefined, undefined, undefined, forWalker);
      return lifts.findIndex((l) => l.forWalker === under?.collider.handle);
    },
    moveLift(i: number, to: Vec): void {
      lifts[i]!.body.setNextKinematicTranslation(to);
      lifts[i]!.floor.setTranslation(to, false);
    },
    step: () => world.step(),
    place: () => player.translation(),
    crates: (): Pose[] =>
      crates.map((body) => {
        const { x, y, z } = body.translation();
        const t = body.rotation();
        return { x, y, z, turn: [t.x, t.y, t.z, t.w] };
      }),
    /** Everything back to where it was at the start. */
    reset(): void {
      player.setTranslation(start, true);
      player.setNextKinematicTranslation(start);
      crates.forEach((body, i) => {
        body.setTranslation(space.crates[i]!.at, true);
        body.setRotation(space.crates[i]!.turn, true);
        body.setLinvel({ x: 0, y: 0, z: 0 }, true);
        body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      });
    },
    // Two questions for the drawing. They change nothing.
    /** How much of the way from `from` to `to` is free of walls, 0 to 1. For the camera. */
    freeWay(from: Vec, to: Vec): number {
      const way = { x: to.x - from.x, y: to.y - from.y, z: to.z - from.z };
      return world.castShape(from, NOT_TURNED, way, new RAPIER.Ball(0.25), 0, 1, true, RAPIER.QueryFilterFlags.ONLY_FIXED)?.time_of_impact ?? 1;
    },
    /** The height of whatever is under a point. For the shadow that shows where a jump ends. */
    groundUnder(at: Vec): number | null {
      const hit = world.castRay(new RAPIER.Ray(at, { x: 0, y: -1, z: 0 }), 30, true, undefined, undefined, capsule);
      return hit ? at.y - hit.timeOfImpact : null;
    },
    /** The garbage collector sees a tiny object here and not the memory of WebAssembly behind it: without this it comes too late. */
    free: () => world.free(),
  };
}
export type Physics = ReturnType<typeof createPhysics>;
```

## The rules on top

```ts file=game-web/src/sim/ruin.ts
// The whole ruin game without a screen: collect every ember, then light the beacon on the tower. The state is plain data, as in
// every other game here. The physics stands beside it and is read back after each step.
import { createPhysics, FEET, GRAVITY, STEP, type Physics, type Pose, type Space, type Vec } from "./physics.ts";
import { pick } from "./random.ts";
import type { Game } from "./recording.ts";

export type Ruin = Space & { name: string; start: Vec; face: { x: number; z: number }; beacon: Vec; embers: Vec[]; bottom: number };
type Lift = { part: number; way: 1 | -1; wait: number };
export type Climb = {
  step: number;
  random: number;
  player: Vec & { vx: number; vy: number; vz: number; ground: boolean; lift: number; late: number; early: number; held: boolean };
  crates: Pose[];
  lifts: Lift[];
  taken: boolean[];
  falls: number;
  won: boolean;
  trail: number;
};

const SPEED = 4.5; // metres a second
const JUMP = 7.4; // reaches about 1.2 metres
const LATE = 6; // steps after an edge in which a jump still counts
const EARLY = 7; // steps before landing in which it already counts
const LIFT_SPEED = 2;

/** One step's input is one number: a direction on the map (not on the screen: the camera is none of the rules) and jump. */
const FULL = 31;
export function walk(x: number, z: number, jump: boolean): number {
  const long = Math.max(1, Math.sqrt(x * x + z * z));
  const whole = (n: number) => Math.round((n / long) * FULL) & 63;
  return whole(x) | (whole(z) << 6) | (jump ? 1 << 12 : 0);
}
const signed = (n: number) => (n & 32 ? n - 64 : n);

const distance = (a: Vec, b: Vec) => Math.sqrt((a.x - b.x) * (a.x - b.x) + (a.y - b.y) * (a.y - b.y) + (a.z - b.z) * (a.z - b.z));
const steps = ({ at, to }: Space["lifts"][number]) => Math.max(1, Math.ceil(distance(at, to) / (LIFT_SPEED * STEP)));
export function placeOfLift(ruin: Ruin, i: number, { part }: Lift): Vec {
  const lift = ruin.lifts[i]!;
  const f = part / steps(lift);
  return { x: lift.at.x + (lift.to.x - lift.at.x) * f, y: lift.at.y + (lift.to.y - lift.at.y) * f, z: lift.at.z + (lift.to.z - lift.at.z) * f };
}

/** The mark in the model lies on the ground. The middle of the character is higher: inside the ground it would stay stuck. */
const startOf = ({ start }: Ruin): Vec => ({ ...start, y: start.y + FEET });

// Which physics belongs to which state. A copy of a state (the one before, for drawing) has none.
const running = new WeakMap<Climb, Physics>();
export function physicsOf(climb: Readonly<Climb>): Physics {
  const physics = running.get(climb);
  if (!physics) throw new Error("this state is a copy, or it was freed: only the one from create() has physics");
  return physics;
}

export const climber = (ruin: Ruin): Game<Climb> => ({
  name: ruin.name,
  rules: 1,
  create(seed) {
    const start = startOf(ruin);
    const physics = createPhysics(ruin, start);
    const climb: Climb = {
      step: 0,
      random: seed | 0,
      player: { ...start, vx: 0, vy: 0, vz: 0, ground: false, lift: -1, late: 0, early: 0, held: false },
      crates: physics.crates(),
      lifts: ruin.lifts.map(() => ({ part: 0, way: 1, wait: 60 })),
      taken: ruin.embers.map(() => false),
      falls: 0,
      won: false,
      trail: 0,
    };
    running.set(climb, physics);
    return climb;
  },
  step: (climb, input) => step(ruin, climb, input),
  over: (climb) => climb.won,
  free(climb) {
    running.get(climb)?.free();
    running.delete(climb);
  },
});

function step(ruin: Ruin, c: Climb, input: number): void {
  if (c.won) return;
  const physics = physicsOf(c);
  c.step++;
  const p = c.player;

  // The lift carries whoever stands on it. The character controller does not do that by itself.
  let carry: Vec = { x: 0, y: 0, z: 0 };
  c.lifts.forEach((lift, i) => {
    const before = placeOfLift(ruin, i, lift);
    moveLift(ruin, c, lift, i);
    const now = placeOfLift(ruin, i, lift);
    physics.moveLift(i, now);
    if (p.lift === i) carry = { x: now.x - before.x, y: now.y - before.y, z: now.z - before.z };
  });

  const jump = (input & (1 << 12)) !== 0;
  p.early = jump && !p.held ? EARLY : Math.max(0, p.early - 1);
  p.held = jump;
  p.late = p.ground ? LATE : Math.max(0, p.late - 1);
  if (p.ground) p.vy = 0;
  if (p.early && p.late) {
    p.vy = JUMP;
    p.early = p.late = 0;
  } else if (!jump && p.vy > JUMP / 2) p.vy = JUMP / 2; // let go early: a small jump
  p.vy -= GRAVITY * STEP;
  const grip = p.ground ? 0.25 : 0.08;
  p.vx += ((signed(input & 63) / FULL) * SPEED - p.vx) * grip;
  p.vz += ((signed((input >> 6) & 63) / FULL) * SPEED - p.vz) * grip;

  // On the ground nothing pulls down: with gravity in the wish the character stops for a step now and then. Snapping holds it.
  const { ground, stops } = physics.walk({ x: p.vx * STEP, y: p.ground && p.vy < 0 ? 0 : p.vy * STEP, z: p.vz * STEP }, carry);
  // What runs into a wall or a ceiling is gone. Otherwise the player hangs under the ceiling until gravity has caught up.
  for (const n of stops) {
    const into = p.vx * n.x + p.vz * n.z;
    if (Math.abs(n.y) < 0.3 && into < 0) {
      p.vx -= into * n.x;
      p.vz -= into * n.z;
    }
    if (n.y < -0.5 && p.vy > 0) p.vy = 0;
  }
  p.ground = ground && p.vy <= 0;

  physics.step();
  Object.assign(p, xyz(physics.place()));
  p.lift = p.ground ? physics.liftUnder() : -1;
  c.crates = physics.crates();

  ruin.embers.forEach((ember, i) => {
    if (distance(ember, p) < 1) c.taken[i] = true;
  });
  c.won = c.taken.every(Boolean) && distance(ruin.beacon, p) < 1.2;
  // The crates go back as well: a crate pushed into a corner must not be the end of the game.
  if (p.y < ruin.bottom) {
    physics.reset();
    Object.assign(p, startOf(ruin), { vx: 0, vy: 0, vz: 0, ground: false, lift: -1, late: 0, early: 0 });
    c.crates = physics.crates();
    c.falls++;
  }
  c.trail = (Math.imul(c.trail, 31) + Math.round(p.x * 1000) + Math.round(p.y * 1000) * 7 + Math.round(p.z * 1000) * 13) | 0;
}
const xyz = ({ x, y, z }: Vec): Vec => ({ x, y, z });

function moveLift(ruin: Ruin, c: Climb, lift: Lift, i: number): void {
  if (lift.wait > 0) return void lift.wait--;
  lift.part += lift.way;
  if (lift.part > 0 && lift.part < steps(ruin.lifts[i]!)) return;
  lift.way = lift.part === 0 ? 1 : -1;
  lift.wait = 60 + pick(c, 60);
}
```

The input holds a direction **on the map**. The camera turns the stick into it before the step (`3d-camera.md`), so a recording does not depend on where somebody looked.

## What goes wrong

| Seen | Reason |
| --- | --- |
| The player falls through the ground at the start | No question finds anything before the first `world.step()`. Do one while creating |
| The player cannot move from the start | The mark lies on the ground and the capsule stands half inside it. Add the height of the feet |
| The player stops for a step now and then | Gravity is in the wish while standing. Ask for no way down on the ground; snapping holds the player there |
| The player crawls on a moving platform | The character controller on a kinematic body. Give the platform a second, fixed body for the character and add the platform's own way afterwards |
| The player slides off a platform | Nothing carries a character by itself. `carry` above |
| Every stair or crate takes the speed away | The speed was read back from the movement. Take away only what runs into a wall that really stopped it |
| The player hangs under a ceiling | The upward speed stays. Remove it when a normal points down |
| Things stumble on flat ground made of triangles | `FIX_INTERNAL_EDGES` is missing |
| Something fast passes a thin wall | Make the wall thicker, or turn on `setCcdEnabled` for that body |
| Memory grows with every restart | `world.free()`. The garbage collector does not see how much WebAssembly holds, and comes too late: 300 worlds took 400 MB. `game-check`'s `memory` finds a world that something still holds |
| A recording ends differently | Bodies were created in another order, the time step is not fixed, the version of Rapier changed, or the drawing called a method that changes something |

`game-check` sees only what its keys touch: an extra physics step by the drawing changes nothing as long as every crate stands still. Record a run in which things are pushed and play it in a test, too.

An update of Rapier can change every recording. Update it alone, play the level, raise the number of the rules, record again.

## Tests

Small levels made of boxes, some steps, one assertion: a stair, a slope that is just walkable and one that is not, a wall, a ceiling, a crate, a ride on a platform in each direction, a fall. Count the steps in which the player did not move although it should: stalls of a single step are invisible in the end position and feel bad. A bot that walks from mark to mark proves with many seeds that the level can be won, and makes its recording.
