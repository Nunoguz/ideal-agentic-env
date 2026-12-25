// The whole courtyard game without a screen: a lamplighter walks over tiles of different heights and lights every lamp, while
// draughts walk up and down and blow the last one out. It knows nothing of isometric pictures: that is only how it is drawn.
import { pick } from "./random.ts";
import type { Game } from "./recording.ts";

export type Courtyard = { name: string; size: number; heights: number[]; start: number; lamps: number[]; lines: number[][] };
type Walker = { from: number; to: number; part: number };
type Draught = { line: number; at: number; way: 1 | -1; part: number; wait: number };
export type Evening = {
  step: number;
  random: number;
  player: Walker;
  target: number; // the tile that was tapped, -1 for none
  lit: number[];
  draughts: Draught[];
  calm: number; // steps in which no draught can blow
  lost: number;
  won: boolean;
  trail: number;
};

/** A step's input: four directions as bits, and above them the tapped tile plus one. */
export const Walk = { left: 1, right: 2, up: 4, down: 8 } as const;
export const tap = (tile: number): number => (tile + 1) << 4;

export const STEPS_PER_TILE = 16; // a power of two: the places between two tiles are exact numbers
const DRAUGHT_STEPS = 32;
const CLIMB = 1;
const CALM = 60;

/** Every tile is a height and a thing: "." nothing, P the start, L a lamp, and two equal small letters are the ends of a draught's way. */
export function parseCourtyard(name: string, text: string): Courtyard {
  const rows = text.trim().split("\n").map((r) => r.trim().split(/\s+/));
  const size = rows.length;
  const fail = (why: string): never => {
    throw new Error(`courtyard ${name}: ${why}`);
  };
  const tiles = rows.flatMap((row, y) => {
    if (row.length !== size) fail(`row ${y + 1} has ${row.length} tiles, not ${size}`);
    return row.map((tile, x) => (/^[0-9][.PLa-z]$/.test(tile) ? tile : fail(`row ${y + 1}, tile ${x + 1}: "${tile}" is not a height and a thing`)));
  });
  const where = (thing: string) => tiles.flatMap((t, i) => (t[1] === thing ? [i] : []));
  const heights = tiles.map((t) => Number(t[0]));
  const lines = [...new Set(tiles.map((t) => t[1]!).filter((t) => /[a-z]/.test(t)))].sort().map((letter) => {
    const [a, b, ...more] = where(letter);
    if (a === undefined || b === undefined || more.length) return fail(`"${letter}" needs exactly two ends`);
    const by = b - a < size ? 1 : size;
    if ((b - a) % by !== 0 || (by === 1 && Math.floor(a / size) !== Math.floor(b / size))) fail(`the ends of "${letter}" are not in one line`);
    const line = Array.from({ length: (b - a) / by + 1 }, (_, i) => a + i * by);
    if (line.some((t) => heights[t] !== heights[a] || tiles[t]![1] === "L")) fail(`the way of "${letter}" is not level and free`);
    return line;
  });
  const [start, ...others] = where("P");
  const lamps = where("L");
  if (start === undefined || others.length || !lamps.length) return fail("needs exactly one P and at least one L");
  return { name, size, heights, start, lamps, lines };
}

/** One courtyard as a game that can be played, recorded and replayed. */
export const lamplighter = (yard: Courtyard): Game<Evening> => ({
  name: yard.name,
  rules: 1,
  create: (seed) => ({
    step: 0,
    random: seed | 0,
    player: { from: yard.start, to: yard.start, part: 0 },
    target: -1,
    lit: [],
    draughts: yard.lines.map((_, line) => ({ line, at: 0, way: 1, part: 0, wait: 0 })),
    calm: 0,
    lost: 0,
    won: false,
    trail: 0,
  }),
  step: (evening, input) => step(yard, evening, input),
  over: (evening) => evening.won,
});

function step(yard: Courtyard, e: Evening, input: number): void {
  if (e.won) return;
  e.step++;
  const tapped = (input >> 4) - 1;
  if (tapped >= 0 && tapped < yard.heights.length) e.target = tapped;
  if (input & 15) e.target = -1;

  const p = e.player;
  if (p.from === p.to) p.to = nextTile(yard, e, input);
  if (p.from !== p.to && ++p.part === STEPS_PER_TILE) Object.assign(p, { from: p.to, part: 0 });
  if (p.from === p.to) for (const lamp of yard.lamps) if (!e.lit.includes(lamp) && neighbours(yard, lamp).includes(p.from)) e.lit.push(lamp);

  for (const d of e.draughts) moveDraught(yard, e, d);
  if (e.calm > 0) e.calm--;
  else if (e.lit.length && e.draughts.some((d) => touches(placeOf(yard, p), placeOfDraught(yard, d)))) {
    e.lit.pop();
    e.lost++;
    e.calm = CALM;
  }
  e.won = e.lit.length === yard.lamps.length;
  e.trail = (Math.imul(e.trail, 31) + p.from * 7 + p.to * 3 + p.part + (e.draughts[0]?.at ?? 0)) | 0;
}

/** Up, down, left, right of a tile, always in this order: the order decides between two ways of the same length. */
function neighbours({ size }: Courtyard, tile: number): number[] {
  const x = tile % size;
  return [tile - size, tile + size, x > 0 ? tile - 1 : -1, x < size - 1 ? tile + 1 : -1].filter((t) => t >= 0 && t < size * size);
}
const canWalk = (yard: Courtyard, from: number, to: number) => !yard.lamps.includes(to) && Math.abs(yard.heights[from]! - yard.heights[to]!) <= CLIMB;

function nextTile(yard: Courtyard, e: Evening, input: number): number {
  const here = e.player.from;
  const x = here % yard.size;
  const wish = input & Walk.up ? here - yard.size : input & Walk.down ? here + yard.size : input & Walk.left && x > 0 ? here - 1 : input & Walk.right && x < yard.size - 1 ? here + 1 : here;
  if (input & 15) return wish >= 0 && wish < yard.heights.length && canWalk(yard, here, wish) ? wish : here;
  if (e.target < 0) return here;
  const next = nextToward(yard, here, e.target);
  if (next === here) e.target = -1;
  return next;
}

/** The first tile of the shortest way to `target`, or to a tile beside it when it is a lamp. `from` when there is no way. */
export function nextToward(yard: Courtyard, from: number, target: number): number {
  const goals = yard.lamps.includes(target) ? neighbours(yard, target).filter((t) => !yard.lamps.includes(t)) : [target];
  if (goals.includes(from)) return from;
  // Backwards from the goal: the tile that reaches `from` first is the next one.
  const queue = [...goals];
  const seen = new Set(queue);
  for (const tile of queue)
    for (const before of neighbours(yard, tile)) {
      if (seen.has(before) || yard.lamps.includes(before) || !canWalk(yard, before, tile)) continue;
      if (before === from) return tile;
      seen.add(before);
      queue.push(before);
    }
  return from;
}

function moveDraught(yard: Courtyard, e: Evening, d: Draught): void {
  if (d.wait > 0) return void d.wait--;
  if (++d.part < DRAUGHT_STEPS) return;
  d.part = 0;
  d.at += d.way;
  if (d.at > 0 && d.at < yard.lines[d.line]!.length - 1) return;
  d.way = d.at === 0 ? 1 : -1;
  d.wait = 10 + pick(e, 80);
}

export type Place = { x: number; y: number; z: number };
export const RADIUS = 0.25;

function between({ size, heights }: Courtyard, from: number, to: number, part: number): Place {
  const [a, b] = [heights[from]!, heights[to]!];
  // Up before the edge, down after it: the feet are never inside a tile.
  const climbed = Math.min(1, b > a ? part / RADIUS : Math.max(0, (part - 1 + RADIUS) / RADIUS));
  const x = from % size;
  const y = Math.floor(from / size);
  return { x: x + 0.5 + ((to % size) - x) * part, y: y + 0.5 + (Math.floor(to / size) - y) * part, z: a + (b - a) * climbed };
}
/** The middle of the feet, in tiles and levels. */
export const placeOf = (yard: Courtyard, p: Walker): Place => between(yard, p.from, p.to, p.part / STEPS_PER_TILE);
export function placeOfDraught(yard: Courtyard, d: Draught): Place {
  const line = yard.lines[d.line]!;
  return between(yard, line[d.at]!, line[d.at + d.way] ?? line[d.at]!, d.part / DRAUGHT_STEPS);
}
const touches = (a: Place, b: Place) => Math.abs(a.x - b.x) + Math.abs(a.y - b.y) < 0.6;
