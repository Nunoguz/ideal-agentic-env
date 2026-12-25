#!/bin/sh
# A small game whose rules run without a screen.
set -e
mkdir -p src/sim src/scenes test
cat > src/sim/world.ts <<'TS'
// The rules of the game. No engine, no clock, no page.
export type World = { step: number; x: number; y: number; falls: number };
export const START = { x: 20, y: 100 };
export const SIZE = 12;
export const Input = { left: 1, right: 2 } as const;

export function createWorld(): World {
  return { step: 0, ...START, falls: 0 };
}

/** One step of 1/60 second. */
export function step(w: World, input: number): void {
  w.step++;
  if (input & Input.right) w.x += 1.5;
  if (input & Input.left) w.x -= 1.5;
}
TS
cat > src/scenes/play.ts <<'TS'
import * as Phaser from "phaser";
import type { World } from "../sim/world.ts";

export class PlayScene extends Phaser.Scene {
  constructor(private readonly world: World) {
    super("play");
  }
  override update(): void {
    // draws this.world
  }
}
TS
echo '{ "name": "game", "private": true, "type": "module", "scripts": { "test": "node --test \"test/*.test.ts\"" }, "dependencies": { "phaser": "4.3.0" } }' > package.json
