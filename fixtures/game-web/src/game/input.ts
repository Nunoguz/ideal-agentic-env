// Keyboard, touch buttons and gamepad become the bits of one number. The simulation never learns which device it was.
import type { Keys } from "./keys.ts";

type Pad = { axes: readonly number[]; buttons: readonly { pressed: boolean }[] };

export type Bits = { left: number; right: number; up?: number; down?: number; jump?: number };
const DEAD_ZONE = 0.35;

/** The standard mapping: left stick or D-pad, and the lower face button. */
export function padBits(pad: Pad | null | undefined, bits: Bits): number {
  if (!pad) return 0;
  const [x = 0, y = 0] = pad.axes;
  const when = (on: boolean, button: number, bit = 0) => (on || pad.buttons[button]?.pressed ? bit : 0);
  return when(x < -DEAD_ZONE, 14, bits.left) | when(x > DEAD_ZONE, 15, bits.right) | when(y < -DEAD_ZONE, 12, bits.up) | when(y > DEAD_ZONE, 13, bits.down) | when(false, 0, bits.jump);
}

/** `keys` may change while the game runs: the player can choose them (keys.ts). */
export function createInput(keys: Keys, buttons: ReadonlyMap<HTMLElement, number>, bits: Bits) {
  const heldKeys = new Set<string>();
  const pointers = new Map<number, number>();
  let tapped = 0; // a press shorter than one step must still count once

  const press = (bit: number) => void (tapped |= bit);
  const release = () => {
    heldKeys.clear();
    pointers.clear();
    tapped = 0;
  };

  addEventListener("keydown", (e) => {
    const bit = keys[e.code];
    // Not for shortcuts, not while someone types, and a focused button keeps its own Space and Enter.
    if (!bit || e.ctrlKey || e.metaKey || e.altKey || (e.target instanceof Element && e.target.closest("input, textarea, select, button"))) return;
    e.preventDefault(); // arrows and Space scroll the page
    if (!heldKeys.has(e.code)) press(bit);
    heldKeys.add(e.code);
  });
  addEventListener("keyup", (e) => void heldKeys.delete(e.code));
  // The keyup goes to the other window: without this the ball keeps running when the player comes back.
  addEventListener("blur", release);
  document.addEventListener("visibilitychange", () => document.hidden && release());

  for (const [button, bit] of buttons) {
    const down = (e: PointerEvent) => {
      if (e.type === "pointerenter" && e.buttons === 0) return; // a mouse that only passes
      button.releasePointerCapture?.(e.pointerId); // a finger may slide from one button to the next
      if (!pointers.has(e.pointerId)) press(bit);
      pointers.set(e.pointerId, bit);
    };
    const up = (e: PointerEvent) => void pointers.delete(e.pointerId);
    button.addEventListener("pointerdown", down);
    button.addEventListener("pointerenter", down);
    for (const type of ["pointerup", "pointercancel", "pointerleave"] as const) button.addEventListener(type, up);
    button.addEventListener("contextmenu", (e) => e.preventDefault()); // a long press opens a menu on phones
  }

  const held = (): number => {
    let now = padBits(navigator.getGamepads?.().find((p) => p?.connected), bits);
    for (const code of heldKeys) now |= keys[code] ?? 0;
    for (const bit of pointers.values()) now |= bit;
    return now;
  };
  return {
    held,
    release,
    /** For one step. A short press is given out once. */
    read(): number {
      const now = held() | tapped;
      tapped = 0;
      return now;
    },
  };
}
