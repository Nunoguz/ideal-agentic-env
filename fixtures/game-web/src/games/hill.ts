import * as Phaser from "phaser";
import { createInput } from "../game/input.ts";
import { createShell } from "../game/shell.ts";
import { installVerifyHook } from "../game/verify-hook.ts";
import type { Best } from "../main.ts";
import { PlayScene } from "../scenes/play.ts";
import { levels } from "../sim/levels.ts";
import { Input, platformer, TILE } from "../sim/world.ts";
import { findGame } from "./all.ts";

export function start(best: Best): void {
  const at = (id: string) => document.getElementById(id)!;
  const input = createInput(
    { ArrowLeft: Input.left, KeyA: Input.left, ArrowRight: Input.right, KeyD: Input.right, ArrowUp: Input.jump, KeyW: Input.jump, Space: Input.jump },
    new Map([[at("left"), Input.left], [at("right"), Input.right], [at("jump"), Input.jump]]),
    Input,
  );
  const level = levels[0]!;
  const how = matchMedia("(pointer: coarse)").matches ? "Roll and jump with the buttons." : "Arrow keys or A and D to roll, Space to jump.";
  const { session } = createShell(platformer(level), input, best.intro(level.name, `Collect every seed, then light the lantern. ${how}`), ({ world }) =>
    best.ended(level.name, world.step, `The lantern is lit, with ${world.falls} falls,`),
  );
  new Phaser.Game({
    type: Phaser.AUTO,
    parent: "game",
    width: level.width * TILE,
    height: level.height * TILE,
    backgroundColor: "#10201a",
    banner: false,
    scale: { mode: Phaser.Scale.FIT },
    // Input is ours (src/game/input.ts), and this game has no sound.
    input: { keyboard: false, mouse: false, touch: false, gamepad: false },
    audio: { noAudio: true },
    scene: new PlayScene(level, session),
  });
  installVerifyHook(findGame, session, input.held);
}
