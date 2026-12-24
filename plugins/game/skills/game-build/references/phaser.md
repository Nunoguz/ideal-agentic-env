# Phaser 4: a scene that only draws

Checked with Phaser 4.3.0.

```ts file=game-web/src/scenes/play.ts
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
```

## Settings that matter

- **Time:** use `this.game.loop.rawDelta`. The `delta` of `update` is smoothed over several pictures.
- **Size:** `scale: { mode: Phaser.Scale.FIT }` and centring by CSS (`display: grid; place-items: center` on the parent). Phaser's `autoCenter` sets margins that make the page a little too high on a phone, and then it scrolls.
- **Input:** `input: { keyboard: false, mouse: false, touch: false, gamepad: false }` when `src/game/input.ts` reads it. Two readers get in each other's way.
- **Sound:** `audio: { noAudio: true }` in a game without sound. With sound, the browser keeps it silent until the first press, so the start button starts it too.
- **Texts and menus** are HTML above the canvas: they can be read aloud, translated, enlarged and selected.
- **What does not change is drawn once.** Hundreds of moving things: sprites from one atlas, taken from a pool, not a new object per shot.
- **Several scenes:** keep the run outside the scenes, so that a restart of a scene does not lose it.

## Phaser's own physics

Arcade and Matter physics change their bodies by themselves, and version 4.3 changed how both behave. A game whose rules hang on them cannot be replayed after an update. Write the collisions of a small game yourself (`references/platformer.md`). Use Arcade physics for effects that decide nothing: sparks, falling leaves.

When a game really needs a physics engine with stacks and joints, run it inside `step` with a fixed step and a pinned version, and treat every update of it as a change of the rules.
