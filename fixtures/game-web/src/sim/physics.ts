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
