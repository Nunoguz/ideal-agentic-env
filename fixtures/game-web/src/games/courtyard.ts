import { createInput } from "../game/input.ts";
import { createKeys } from "../game/keys.ts";
import { createPicture } from "../game/picture.ts";
import { createShell } from "../game/shell.ts";
import { installVerifyHook } from "../game/verify-hook.ts";
import type { Best } from "../main.ts";
import { lamplighter, tap, Walk } from "../sim/courtyard.ts";
import { courtyards } from "../sim/courtyards.ts";
import { findGame } from "./all.ts";

export async function start(best: Best, view: "iso" | "3d"): Promise<void> {
  const yard = courtyards[0]!;
  const picture = createPicture(yard);
  const parent = document.getElementById("game")!;
  if (!document.createElement("canvas").getContext("webgl2")) {
    document.getElementById("text")!.textContent = "This game needs WebGL, and your browser has it switched off or does not know it.";
    document.getElementById("start")!.hidden = true;
    return;
  }
  document.getElementById("pad")!.hidden = true; // the tiles themselves are tapped
  parent.classList.add("taps");

  const keys = createKeys(yard.name, { Left: Walk.left, Right: Walk.right, Up: Walk.up, Down: Walk.down }, { ArrowLeft: Walk.left, KeyA: Walk.left, ArrowRight: Walk.right, KeyD: Walk.right, ArrowUp: Walk.up, KeyW: Walk.up, ArrowDown: Walk.down, KeyS: Walk.down });
  const input = createInput(keys, new Map(), Walk);
  let waiting = -1; // a tapped tile, until the next step takes it
  let taken = -1;
  const read = () => {
    const tile = waiting;
    waiting = -1;
    if (tile >= 0) taken = tile;
    return input.read() | (tile >= 0 ? tap(tile) : 0);
  };
  const release = () => {
    waiting = -1;
    input.release();
  };

  const how = matchMedia("(pointer: coarse)").matches ? "Tap a tile to walk there, or a lamp to light it." : "Click a tile or use the arrow keys. The right arrow walks down to the right.";
  const { session, show } = createShell(lamplighter(yard), { read, release }, best.intro(yard.name, `Light every lamp. A draught that touches you blows the last one out. ${how}`), ({ world }) =>
    best.ended(yard.name, world.step, `Every lamp is lit, with ${world.lost} blown out on the way,`),
  );

  const scene = view === "3d" ? await import("../scenes/courtyard-3d.ts") : await import("../scenes/courtyard-iso.ts");
  const canvas = scene.show(parent, picture, yard, session);
  canvas.addEventListener("pointerdown", (e) => {
    if (e.isPrimary && e.button === 0) waiting = picture.tileAt(canvas.getBoundingClientRect(), e.clientX, e.clientY);
  });
  installVerifyHook(findGame, session, input.held, {
    show,
    targets: () => picture.visible.map((tile) => ({ name: String(tile), ...picture.windowPoint(canvas.getBoundingClientRect(), tile) })),
    tapped: () => (taken < 0 ? null : String(taken)),
  });
}
