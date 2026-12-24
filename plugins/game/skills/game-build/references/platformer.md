# The complete rules of a small platformer

What makes a jump feel fair is in here: a jump still counts a few steps after the edge (`COYOTE`) and a few steps before the floor (`BUFFER`), and letting go early makes a small one (`CUT`).

- Movement goes one axis after the other. Both at once makes the ball stick to walls.
- Nothing moves a whole tile in one step (`FALL` is 4.5 of 16), so nothing falls through a floor. Something faster has to be checked in smaller parts.
- The jump height follows from the numbers: `JUMP² / (2 × GRAVITY)`, here 44 pixels or 2.8 tiles. Build levels with a reserve.
- What hits the player is removed in the same step, or it hits again at the start.

```ts file=game-web/src/sim/world.ts
// The whole platformer without a screen: a ball of moss collects seeds and lights the lantern, while drops fall from the ceiling.
// Rules of this folder (sim-check enforces them): no engine, no clock, no Math.random, no Math.sin and the like, no page.
import { type Level } from "./level.ts";
import { pick, random } from "./random.ts";
import { type Game } from "./recording.ts";

export const TILE = 16;
export const SIZE = 12; // the ball's box

/** The inputs of one step are bits of one number, so a recording is a list of small numbers. */
export const Input = { left: 1, right: 2, jump: 4 } as const;

// Units: pixels and steps.
const RUN = 1.6;
const ACCELERATE = 0.2;
const GRAVITY = 0.28;
const FALL = 4.5; // less than a tile a step, so that nothing falls through a floor
const JUMP = -5;
const CUT = -2; // letting go of jump early makes a small jump
const COYOTE = 6; // steps in which a jump still counts after the edge
const BUFFER = 6; // steps in which a jump that came too early is remembered
const DROP_EVERY = 90;

export type Drop = { x: number; y: number };
export type World = {
  step: number;
  random: number;
  x: number;
  y: number;
  vx: number;
  vy: number;
  onGround: boolean;
  coyote: number;
  buffer: number;
  jumpHeld: boolean;
  seeds: number[]; // tile numbers that were collected
  drops: Drop[];
  falls: number;
  won: boolean;
  trail: number; // a checksum of the whole way: the end alone can be the same after a rule changed
};

/** One level as a game that can be played, recorded and replayed. */
export const platformer = (level: Level): Game<World> => ({
  name: level.name,
  rules: 1,
  create: (seed) => createWorld(level, seed),
  step: (world, input) => step(level, world, input),
  over: (world) => world.won,
});

export function createWorld(level: Level, seed: number): World {
  return { step: 0, random: seed | 0, ...startAt(level), vx: 0, vy: 0, onGround: false, coyote: 0, buffer: 0, jumpHeld: false, seeds: [], drops: [], falls: 0, won: false, trail: 0 };
}

const startAt = (level: Level) => ({ x: level.start.x * TILE + (TILE - SIZE) / 2, y: level.start.y * TILE + TILE - SIZE });
const tileAt = (level: Level, tx: number, ty: number): string => level.rows[ty]?.[tx] ?? "#"; // outside is solid
const toTile = (v: number) => Math.floor(v / TILE);
const approach = (from: number, to: number, by: number) => (from < to ? Math.min(from + by, to) : Math.max(from - by, to));

/** One step of 1/60 second. It changes `w`. */
export function step(level: Level, w: World, input: number): void {
  if (w.won) return;
  w.step++;

  const direction = (input & Input.right ? 1 : 0) - (input & Input.left ? 1 : 0);
  w.vx = approach(w.vx, direction * RUN, ACCELERATE);

  const jump = (input & Input.jump) !== 0;
  if (jump && !w.jumpHeld) w.buffer = BUFFER;
  if (!jump && w.jumpHeld && w.vy < CUT) w.vy = CUT;
  w.jumpHeld = jump;
  if (w.buffer > 0 && w.coyote > 0) {
    w.vy = JUMP;
    w.buffer = 0;
    w.coyote = 0;
  }
  if (w.buffer > 0) w.buffer--;
  if (w.coyote > 0) w.coyote--;
  w.vy = Math.min(w.vy + GRAVITY, FALL);

  // One axis after the other: the ball slides along a wall instead of sticking to it.
  moveX(level, w);
  moveY(level, w);
  if (w.onGround) w.coyote = COYOTE;

  touchTiles(level, w);
  moveDrops(level, w);
  w.trail = (Math.imul(w.trail, 31) + Math.floor(w.x * 256) * 7 + Math.floor(w.y * 256)) | 0;
}

function moveX(level: Level, w: World): void {
  w.x += w.vx;
  const side = toTile(w.vx > 0 ? w.x + SIZE - 0.01 : w.x);
  for (let ty = toTile(w.y); ty <= toTile(w.y + SIZE - 0.01); ty++) {
    if (tileAt(level, side, ty) !== "#") continue;
    w.x = w.vx > 0 ? side * TILE - SIZE : (side + 1) * TILE;
    w.vx = 0;
    return;
  }
}

function moveY(level: Level, w: World): void {
  const feetBefore = w.y + SIZE;
  w.y += w.vy;
  w.onGround = false;
  const edge = toTile(w.vy > 0 ? w.y + SIZE - 0.01 : w.y);
  for (let tx = toTile(w.x); tx <= toTile(w.x + SIZE - 0.01); tx++) {
    const tile = tileAt(level, tx, edge);
    const oneWay = tile === "=" && w.vy > 0 && feetBefore <= edge * TILE;
    if (tile !== "#" && !oneWay) continue;
    w.onGround = w.vy > 0;
    w.y = w.vy > 0 ? edge * TILE - SIZE : (edge + 1) * TILE;
    w.vy = 0;
    return;
  }
}

function touchTiles(level: Level, w: World): void {
  const tx = toTile(w.x + SIZE / 2);
  const ty = toTile(w.y + SIZE / 2);
  const tile = tileAt(level, tx, ty);
  const id = ty * level.width + tx;
  if (tile === "o" && !w.seeds.includes(id)) w.seeds.push(id);
  if (tile === "^") fall(level, w);
  if (tile === "G" && w.seeds.length === level.seeds) w.won = true;
}

function moveDrops(level: Level, w: World): void {
  if (w.step % DROP_EVERY === 0) w.drops.push({ x: (1 + pick(w, level.width - 2)) * TILE + 4 + random(w) * 8, y: TILE });
  for (const d of w.drops) d.y += 2;
  const hits = (d: Drop) => d.x > w.x && d.x < w.x + SIZE && d.y > w.y && d.y < w.y + SIZE;
  const hit = w.drops.some(hits);
  // A drop that hit is gone, or it would hit again at the start.
  w.drops = w.drops.filter((d) => !hits(d) && tileAt(level, toTile(d.x), toTile(d.y)) !== "#");
  if (hit) fall(level, w);
}

/** Back to the start. The seeds stay: losing them would only punish. */
function fall(level: Level, w: World): void {
  Object.assign(w, startAt(level), { vx: 0, vy: 0, coyote: 0, buffer: 0 });
  w.falls++;
}
```
