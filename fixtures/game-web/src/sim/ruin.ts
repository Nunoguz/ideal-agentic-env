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
