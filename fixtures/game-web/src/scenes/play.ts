// Draws a session. It reads the world and never changes it: every rule is in src/sim.
import * as Phaser from "phaser";
import { type Session } from "../game/session.ts";
import { SIZE, TILE } from "../sim/world.ts";

const COLOUR = { stone: 0x31493c, moss: 0x9ccc65, seed: 0xffe082, thorn: 0xef9a9a, drop: 0x90caf9, glass: 0x78909c, light: 0xfff59d };

export class PlayScene extends Phaser.Scene {
  private readonly session: () => Session | null;
  private shown: Session | null = null;
  private still!: Phaser.GameObjects.Graphics;
  private moving!: Phaser.GameObjects.Graphics;

  constructor(session: () => Session | null) {
    super("play");
    this.session = session;
  }

  create(): void {
    this.still = this.add.graphics();
    this.moving = this.add.graphics();
  }

  override update(): void {
    const session = this.session();
    if (!session) return;
    if (session !== this.shown) this.drawLevel(session);
    // rawDelta: the engine's own delta is smoothed and would make the game run at a slightly other speed.
    const ball = session.frame(this.game.loop.rawDelta);
    this.drawMoving(session, ball);
  }

  /** The walls do not change, so they are drawn once. */
  private drawLevel(session: Session): void {
    this.shown = session;
    const g = this.still.clear();
    session.level.rows.forEach((row, ty) =>
      [...row].forEach((tile, tx) => {
        const [x, y] = [tx * TILE, ty * TILE];
        if (tile === "#") g.fillStyle(COLOUR.stone).fillRect(x, y, TILE, TILE);
        if (tile === "=") g.fillStyle(COLOUR.stone).fillRect(x, y, TILE, 5);
        if (tile === "^") g.fillStyle(COLOUR.thorn).fillTriangle(x, y + TILE, x + TILE / 2, y + 5, x + TILE, y + TILE);
      }),
    );
  }

  private drawMoving({ level, world }: Session, ball: { x: number; y: number }): void {
    const g = this.moving.clear();
    level.rows.forEach((row, ty) =>
      [...row].forEach((tile, tx) => {
        const [x, y] = [(tx + 0.5) * TILE, (ty + 0.5) * TILE];
        if (tile === "o" && !world.seeds.includes(ty * level.width + tx)) g.fillStyle(COLOUR.seed).fillCircle(x, y, 3);
        if (tile === "G") g.fillStyle(world.won ? COLOUR.light : COLOUR.glass).fillRoundedRect(x - 5, y - 6, 10, 14, 3);
      }),
    );
    g.fillStyle(COLOUR.drop);
    for (const d of world.drops) g.fillTriangle(d.x - 2, d.y, d.x + 2, d.y, d.x, d.y - 6);
    g.fillStyle(COLOUR.moss).fillCircle(ball.x + SIZE / 2, ball.y + SIZE / 2, SIZE / 2);
  }
}
