// Draws a courtyard as an isometric picture with Phaser. It reads the state and never changes it.
import * as Phaser from "phaser";
import { createDrawOrder, LEVEL, project, TILE_H, TILE_W, type Box } from "../game/iso.ts";
import type { Picture } from "../game/picture.ts";
import type { Session } from "../game/session.ts";
import { placeOf, placeOfDraught, RADIUS, type Courtyard, type Evening, type Place } from "../sim/courtyard.ts";
import { DENSITY, paint } from "./figures.ts";

const TOP = [0x4e6b57, 0x5c7d63, 0x6d9170, 0x80a67f];
const EDGE = 1; // room for the line around a tile
type Thing = Box & { shape: { setDepth(depth: number): unknown } };

class CourtyardScene extends Phaser.Scene {
  private lamps: Phaser.GameObjects.Image[] = [];
  private player!: Phaser.GameObjects.Image;
  private draughts: Phaser.GameObjects.Image[] = [];
  private mark!: Phaser.GameObjects.Graphics;
  private order!: (moving: readonly Thing[]) => Thing[];

  private readonly picture: Picture;
  private readonly sharp: number;
  private readonly yard: Courtyard;
  private readonly session: () => Session<Evening> | null;

  constructor(picture: Picture, sharp: number, yard: Courtyard, session: () => Session<Evening> | null) {
    super("courtyard");
    this.picture = picture;
    this.sharp = sharp;
    this.yard = yard;
    this.session = session;
  }

  create(): void {
    const { yard, picture } = this;
    for (const figure of ["lamplighter", "draught", "lamp", "lit"] as const) this.textures.addCanvas(figure, paint(figure));
    this.cameras.main.setOrigin(0).setZoom(this.sharp).setScroll(-picture.origin.x, -picture.origin.y);
    const tiles = yard.heights.map((height, i) => this.tile(i % yard.size, Math.floor(i / yard.size), height));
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

  /** An image like the figures. As a Graphics object each tile would be cut into triangles again in every picture. */
  private tile(x: number, y: number, height: number): Thing {
    const key = `tile ${height}`;
    if (!this.textures.exists(key)) this.textures.addCanvas(key, paintTile(height, this.sharp));
    const place = project(x, y, height);
    const shape = this.add.image(place.x, place.y, key).setScale(1 / this.sharp);
    shape.setDisplayOrigin((TILE_W / 2 + EDGE) * this.sharp, EDGE * this.sharp);
    return { x, y, z: -1, w: 1, d: 1, h: height + 1, shape };
  }
}

/** A block with its upper face and the two walls that can be seen. The back corner of the face is in the middle, EDGE below the top. */
function paintTile(height: number, sharp: number): HTMLCanvasElement {
  const canvas = document.createElement("canvas");
  const deep = (height + 1) * LEVEL;
  canvas.width = (TILE_W + 2 * EDGE) * sharp;
  canvas.height = (TILE_H + deep + 2 * EDGE) * sharp;
  const c = canvas.getContext("2d")!;
  c.scale(sharp, sharp);
  c.translate(TILE_W / 2 + EDGE, EDGE);
  c.strokeStyle = "#2c4034";
  c.lineWidth = 0.5;
  const face = (points: { x: number; y: number }[], light: number) => {
    const { r, g, b } = Phaser.Display.Color.IntegerToRGB(TOP[height] ?? TOP.at(-1)!);
    c.fillStyle = `rgb(${r * light} ${g * light} ${b * light})`;
    c.beginPath();
    for (const p of points) c.lineTo(p.x, p.y);
    c.closePath();
    c.fill();
    if (light === 1) c.stroke();
  };
  const [back, right, front, left] = [project(0, 0), project(1, 0), project(1, 1), project(0, 1)];
  const below = (p: { x: number; y: number }) => ({ x: p.x, y: p.y + deep });
  face([left, front, below(front), below(left)], 0.55);
  face([front, right, below(right), below(front)], 0.75);
  face([back, right, front, left], 1);
  return canvas;
}

/** The upper face: back, right, front, left. */
function corners({ x, y, z, w, d, h }: Box): Phaser.Math.Vector2[] {
  return [[x, y], [x + w, y], [x + w, y + d], [x, y + d]].map(([a, b]) => {
    const p = project(a!, b!, z + h);
    return new Phaser.Math.Vector2(p.x, p.y);
  });
}

export function show(parent: HTMLElement, picture: Picture, yard: Courtyard, session: () => Session<Evening> | null): HTMLCanvasElement {
  // Pixels of the canvas for one of the picture: as many as the screen shows, so that it is sharp and nothing is drawn in vain.
  const shown = Math.min(parent.clientWidth / picture.width, parent.clientHeight / picture.height) * devicePixelRatio;
  const sharp = Math.min(4, Math.max(1, Math.ceil(shown)));
  const canvas = parent.appendChild(document.createElement("canvas"));
  new Phaser.Game({
    type: Phaser.WEBGL,
    canvas,
    parent,
    width: picture.width * sharp,
    height: picture.height * sharp,
    backgroundColor: "#10201a",
    banner: false,
    scale: { mode: Phaser.Scale.FIT },
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    audio: { noAudio: true },
    scene: new CourtyardScene(picture, sharp, yard, session),
  });
  return canvas;
}
