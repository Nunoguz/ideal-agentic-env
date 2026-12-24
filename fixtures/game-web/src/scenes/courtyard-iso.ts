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
