# Isometric games: projection, picking, draw order

Checked with Phaser 4.3.0. The example is a courtyard with tiles of different heights, shown twice: here as a drawn picture, in `references/ortho-3d.md` as a 3D scene.

**Which one?** A drawn picture when the art is drawn and the map is still. The 3D scene when light, shadows, bridges, many heights or a turning camera matter. PixiJS and canvas can use `iso.ts` as well.

- **The simulation counts in tiles and levels.** Isometry is only how it is drawn: no screen coordinates in `src/sim`.
- **The keys:** the right arrow walks down to the right on the picture. Say so in the first text, or map the arrows to the diagonals. Tapping a tile and finding the way there needs no explanation.
- **A tap is an input** like a key: the number of the tile goes into the recording, not the place on the screen.

## The mathematics

```ts file=game-web/src/game/iso.ts
// Isometric drawing without an engine: where a place is on the screen, which tile is under a finger, and what is drawn first.
// Ground: x runs down to the right, y down to the left, z up. All in tiles and levels; the screen is in pixels.

export const TILE_W = 32;
export const TILE_H = 16; // half the width: the usual 2:1 picture
export const LEVEL = 10; // one level of height
export const RISE = LEVEL / TILE_H; // what one level hides, in tiles

export const project = (x: number, y: number, z = 0) => ({ x: ((x - y) * TILE_W) / 2, y: ((x + y) * TILE_H) / 2 - z * LEVEL });

/**
 * The tile under a point of the screen, also when a high tile covers the ones behind it. A wall counts as its tile.
 * `heightAt` gives undefined where there is no ground, `top` is the highest level of the map.
 */
export function pick(px: number, py: number, heightAt: (x: number, y: number) => number | undefined, top: number): { x: number; y: number } | null {
  // The line of sight starts in front, above everything, and sinks to the back: x and y shrink by RISE per level.
  const across = px / (TILE_W / 2);
  const down = py / (TILE_H / 2);
  const x0 = (down + across) / 2;
  const y0 = (down - across) / 2;
  let x = Math.floor(x0 + RISE * top);
  let y = Math.floor(y0 + RISE * top);
  for (let z = top; z >= 0; ) {
    const height = heightAt(x, y);
    const leavesX = (x - x0) / RISE; // the level at which the line leaves this tile
    const leavesY = (y - y0) / RISE;
    if (height !== undefined && height >= Math.max(leavesX, leavesY)) return { x, y };
    z = Math.max(leavesX, leavesY);
    if (leavesX >= leavesY) x--;
    else y--;
  }
  return null;
}

/** Something with a place and a size. x, y, z is the corner at the back and at the bottom. */
export type Box = { x: number; y: number; z: number; w: number; d: number; h: number };

/** Whether `a` has to be drawn before `b`: they meet on the screen, and `a` is farther back or below. */
export function isBehind(a: Box, b: Box): boolean {
  const meet = (a0: number, a1: number, b0: number, b1: number) => a0 < b1 && b0 < a1;
  if (
    !meet(a.x - a.y - a.d, a.x + a.w - a.y, b.x - b.y - b.d, b.x + b.w - b.y) ||
    !meet(a.x - RISE * (a.z + a.h), a.x + a.w - RISE * a.z, b.x - RISE * (b.z + b.h), b.x + b.w - RISE * b.z) ||
    !meet(a.y - RISE * (a.z + a.h), a.y + a.d - RISE * a.z, b.y - RISE * (b.z + b.h), b.y + b.d - RISE * b.z)
  )
    return false;
  return a.x + a.w <= b.x || a.y + a.d <= b.y || a.z + a.h <= b.z;
}

/**
 * Sorting by x + y alone is wrong as soon as something stands between two tiles or tiles have heights. This order follows
 * who hides whom. What never moves is compared once; only what moves is compared in every picture.
 */
export function createDrawOrder<T extends Box>(fixed: readonly T[]): (moving: readonly T[]) => T[] {
  const behindFixed = fixed.map((b) => fixed.flatMap((a, i) => (isBehind(a, b) ? [i] : [])));
  return (moving) => {
    const all = [...fixed, ...moving];
    const order: T[] = [];
    const seen = new Uint8Array(all.length);
    const visit = (i: number): void => {
      if (seen[i]) return;
      seen[i] = 1;
      const box = all[i]!;
      for (const j of behindFixed[i] ?? []) visit(j);
      for (let j = i < fixed.length ? fixed.length : 0; j < all.length; j++) if (j !== i && isBehind(all[j]!, box)) visit(j);
      order.push(box);
    };
    for (let i = 0; i < all.length; i++) visit(i);
    return order;
  };
}
```

- **Do not sort by `x + y`** or by the lower edge of the image, except on a flat map where nothing is larger than a tile and nothing stands between two.
- Things must not go through each other: a figure that climbs goes up before the edge and comes down after it (`placeOf` in the example: the feet are never inside a tile). Three long things that hide each other in a circle have no right order; cut one of them.
- The order compares each moving thing with everything. With some hundred things that is quick. On a large map pass only what is on the screen.

## From the window to a tile

The canvas has three sizes: the picture's, its pixels, and the one it is shown with. Only `getBoundingClientRect()` knows the last one.

```ts file=game-web/src/game/picture.ts
// The picture of a courtyard: how large it is, where the ground starts in it, and which tile is under a finger. The same for
// the drawn and for the 3D view, because both show the same projection.
import type { Courtyard } from "../sim/courtyard.ts";
import { LEVEL, pick, project, RISE, TILE_H, TILE_W } from "./iso.ts";

const MARGIN = 8;
const HEAD = 20; // what stands on the farthest tile
type Rect = { left: number; top: number; width: number; height: number };

export function createPicture({ size, heights }: Courtyard) {
  const top = Math.max(...heights);
  const width = size * TILE_W + 2 * MARGIN;
  const above = MARGIN + HEAD + top * LEVEL;
  const height = above + size * TILE_H + LEVEL + MARGIN;
  /** Where project(0, 0) lands in the picture. */
  const origin = { x: width / 2, y: above };
  const heightAt = (x: number, y: number) => (x >= 0 && y >= 0 && x < size && y < size ? heights[y * size + x] : undefined);
  const tileUnder = (px: number, py: number) => {
    const found = pick(px, py, heightAt, top);
    return found ? found.y * size + found.x : -1;
  };
  const middle = (tile: number) => project((tile % size) + 0.5, Math.floor(tile / size) + 0.5, heights[tile]);
  /**
   * Whether the middle of a tile can be seen and tapped. Not asked from `pick` on purpose: game-check taps these tiles to
   * find out whether `pick` is right.
   */
  const isVisible = (tile: number) =>
    [-0.1, 0, 0.1].every((aside) => {
      for (let up = 0.05; heights[tile]! + up < top; up += 0.05) {
        const x = Math.floor((tile % size) + 0.5 + aside + RISE * up);
        const y = Math.floor(Math.floor(tile / size) + 0.5 - aside + RISE * up);
        if ((heightAt(x, y) ?? -1) > heights[tile]! + up) return false;
      }
      return true;
    });
  return {
    width,
    height,
    origin,
    visible: heights.flatMap((_, tile) => (isVisible(tile) ? [tile] : [])),
    /** `rect` is the canvas in the window. Its own width and height are other numbers: it is scaled and has denser pixels. */
    tileAt: (rect: Rect, clientX: number, clientY: number) => tileUnder(((clientX - rect.left) / rect.width) * width - origin.x, ((clientY - rect.top) / rect.height) * height - origin.y),
    windowPoint(rect: Rect, tile: number) {
      const { x, y } = middle(tile);
      return { x: rect.left + ((x + origin.x) / width) * rect.width, y: rect.top + ((y + origin.y) / height) * rect.height };
    },
  };
}
export type Picture = ReturnType<typeof createPicture>;
```

`visible` and `windowPoint` are for `game-check`, which taps those tiles (`references/verify-hook.md`).

## Phaser's own tile maps

A flat map from Tiled can be a Phaser tile map: it draws only what is on the screen. For the tile under the pointer use `layer.getIsoTileAtWorldXY(x, y)`. `worldToTileXY` gives the tile one row and one column before it on every isometric map. No method knows about heights.

## The scene

```ts file=game-web/src/scenes/courtyard-iso.ts
// Draws a courtyard as an isometric picture with Phaser. It reads the state and never changes it.
import * as Phaser from "phaser";
import { createDrawOrder, project, type Box } from "../game/iso.ts";
import type { Picture } from "../game/picture.ts";
import type { Session } from "../game/session.ts";
import { placeOf, placeOfDraught, RADIUS, type Courtyard, type Evening, type Place } from "../sim/courtyard.ts";
import { DENSITY, paint } from "./figures.ts";

const TOP = [0x4e6b57, 0x5c7d63, 0x6d9170, 0x80a67f];
const SHARP = 4; // pixels of the canvas for one of the picture, so that it is not blurred when it is shown larger
type Thing = Box & { shape: { setDepth(depth: number): unknown } };

class CourtyardScene extends Phaser.Scene {
  private lamps: Phaser.GameObjects.Image[] = [];
  private player!: Phaser.GameObjects.Image;
  private draughts: Phaser.GameObjects.Image[] = [];
  private mark!: Phaser.GameObjects.Graphics;
  private order!: (moving: readonly Thing[]) => Thing[];

  private readonly picture: Picture;
  private readonly yard: Courtyard;
  private readonly session: () => Session<Evening> | null;

  constructor(picture: Picture, yard: Courtyard, session: () => Session<Evening> | null) {
    super("courtyard");
    this.picture = picture;
    this.yard = yard;
    this.session = session;
  }

  create(): void {
    const { yard, picture } = this;
    for (const figure of ["lamplighter", "draught", "lamp", "lit"] as const) this.textures.addCanvas(figure, paint(figure));
    this.cameras.main.setOrigin(0).setZoom(SHARP).setScroll(-picture.origin.x, -picture.origin.y);
    const tiles = yard.heights.map((height, i) => this.tile({ x: i % yard.size, y: Math.floor(i / yard.size), z: -1, w: 1, d: 1, h: height + 1 }, TOP[height] ?? TOP.at(-1)!));
    const lamps = yard.lamps.map((tile) => {
      const place = placeOf(yard, { from: tile, to: tile, part: 0 });
      return this.standing(place, this.figure("lamp", place));
    });
    this.lamps = lamps.map((l) => l.shape);
    this.order = createDrawOrder<Thing>([...tiles, ...lamps]);
    const start = placeOf(yard, { from: yard.start, to: yard.start, part: 0 });
    this.player = this.figure("lamplighter", start);
    this.draughts = yard.lines.map(() => this.figure("draught", start));
    this.mark = this.add.graphics();
    this.arrange([start, ...yard.lines.map((line) => placeOf(yard, { from: line[0]!, to: line[0]!, part: 0 }))], -1);
  }

  override update(): void {
    const session = this.session();
    if (!session) return;
    const part = session.frame(this.game.loop.rawDelta);
    const { before, world } = session;
    const blend = (a: Place, b: Place): Place => ({ x: a.x + (b.x - a.x) * part, y: a.y + (b.y - a.y) * part, z: a.z + (b.z - a.z) * part });
    this.yard.lamps.forEach((tile, i) => this.lamps[i]!.setTexture(world.lit.includes(tile) ? "lit" : "lamp"));
    this.arrange(
      [blend(placeOf(this.yard, before.player), placeOf(this.yard, world.player)), ...world.draughts.map((d, i) => blend(placeOfDraught(this.yard, before.draughts[i]!), placeOfDraught(this.yard, d)))],
      world.target,
    );
  }

  /** Puts what moves in its place and everything in its order. */
  private arrange(places: Place[], target: number): void {
    const { size, heights } = this.yard;
    const moving: Thing[] = [this.player, ...this.draughts].map((shape, i) => {
      const place = places[i]!;
      const { x, y } = project(place.x, place.y, place.z);
      return this.standing(place, shape.setPosition(x, y));
    });
    this.mark.clear();
    if (target >= 0) {
      const ring = { x: target % size, y: Math.floor(target / size), z: heights[target]!, w: 1, d: 1, h: 0 };
      this.mark.lineStyle(1, 0xfff59d).strokePoints(corners(ring), true);
      moving.push({ ...ring, shape: this.mark });
    }
    this.order(moving).forEach((thing, i) => thing.shape.setDepth(i));
  }

  /** The box that decides the order. A figure may be wider on the picture than the ground it stands on. */
  private standing<S extends Thing["shape"]>(p: Place, shape: S) {
    return { x: p.x - RADIUS, y: p.y - RADIUS, z: p.z, w: 2 * RADIUS, d: 2 * RADIUS, h: 2, shape };
  }

  private figure(name: string, p: Place): Phaser.GameObjects.Image {
    const { x, y } = project(p.x, p.y, p.z);
    return this.add.image(x, y, name).setOrigin(0.5, 1).setScale(1 / DENSITY);
  }

  private tile(box: Box, colour: number): Thing {
    const g = this.add.graphics();
    const [, right, front, left] = corners(box);
    const wall = (a: Phaser.Math.Vector2, b: Phaser.Math.Vector2, shade: number) => {
      const { r, g: green, b: blue } = Phaser.Display.Color.IntegerToRGB(colour);
      const deep = project(0, 0, -box.h).y;
      g.fillStyle(Phaser.Display.Color.GetColor(r * shade, green * shade, blue * shade)).fillPoints([a, b, new Phaser.Math.Vector2(b.x, b.y + deep), new Phaser.Math.Vector2(a.x, a.y + deep)], true);
    };
    wall(left!, front!, 0.55);
    wall(front!, right!, 0.75);
    g.fillStyle(colour).fillPoints(corners(box), true).lineStyle(0.5, 0x2c4034).strokePoints(corners(box), true);
    return { ...box, shape: g };
  }
}

/** The upper face: back, right, front, left. */
function corners({ x, y, z, w, d, h }: Box): Phaser.Math.Vector2[] {
  return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(([a, b]) => {
    const p = project(a!, b!, z + h);
    return new Phaser.Math.Vector2(p.x, p.y);
  });
}

export function show(parent: HTMLElement, picture: Picture, yard: Courtyard, session: () => Session<Evening> | null): HTMLCanvasElement {
  const canvas = parent.appendChild(document.createElement("canvas"));
  new Phaser.Game({
    type: Phaser.WEBGL,
    canvas,
    parent,
    width: picture.width * SHARP,
    height: picture.height * SHARP,
    backgroundColor: "#10201a",
    banner: false,
    scale: { mode: Phaser.Scale.FIT },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    audio: { noAudio: true },
    scene: new CourtyardScene(picture, yard, session),
  });
  return canvas;
}
```

## Tests

- Every tile there and back: the middle and the corners of each, also with heights.
- `pick` and the order against a slow calculation that walks along the line of sight, on random maps. A test that uses `isBehind` to check `isBehind` proves nothing.
- One recording per courtyard that wins it.
