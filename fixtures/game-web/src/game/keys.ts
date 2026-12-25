// The player chooses the keys. For someone who plays with one hand, or whose keyboard has the letters elsewhere, this decides
// whether the game can be played at all.
import { store } from "./app.ts";
import { createSave } from "./save.ts";

export type Keys = Record<string, number>; // KeyboardEvent.code → bit: the place of the key, the same on every keyboard layout

/** `code` now does `bit`, instead of the keys it had. An action that loses its only key gets one of those: none is ever without. */
export function choose(keys: Readonly<Keys>, bit: number, code: string): Keys {
  const old = Object.keys(keys).filter((c) => keys[c] === bit);
  const lost = keys[code];
  const next: Keys = Object.fromEntries(Object.entries(keys).filter(([c, b]) => c !== code && b !== bit));
  if (lost && lost !== bit && !Object.values(next).includes(lost)) next[old[0]!] = lost;
  next[code] = bit;
  return next;
}

/** "KeyA" → "A", "ArrowLeft" → "Arrow Left". */
export const nameOf = (code: string): string => code.replace(/^(Key|Digit)/, "").replace(/([a-z])([A-Z])/g, "$1 $2");

const NOT_THESE = new Set(["Escape", "Tab", "MetaLeft", "MetaRight", "ContextMenu"]); // pause, and the ways out of the page

/** Fills the panel in the menu and gives the keys to createInput. They change in place, so that a choice counts at once. */
export function createKeys(game: string, actions: Readonly<Record<string, number>>, usual: Readonly<Keys>): Keys {
  const bits = Object.values(actions);
  const valid = (d: unknown): d is Keys => typeof d === "object" && d !== null && Object.values(d).every((b) => bits.includes(b as number)) && bits.every((b) => Object.values(d).includes(b));
  const save = createSave<Keys>(store, `moss-lantern.keys.${game}`, { ...usual }, [], valid);
  const keys: Keys = { ...save.load().data };
  const panel = document.getElementById("keys")!;
  const list = panel.querySelector("div")!;
  const set = (next: Keys) => {
    for (const code of Object.keys(keys)) delete keys[code];
    Object.assign(keys, next);
    save.store(keys);
    name();
  };

  const buttons = Object.entries(actions).map(([action, bit]) => {
    const button = document.createElement("button");
    button.type = "button";
    let waits = false;
    const wait = (on: boolean) => {
      waits = on;
      name();
    };
    button.addEventListener("click", () => {
      button.focus(); // Safari does not focus a button that is clicked, and then the key goes to the page
      wait(true);
    });
    button.addEventListener("blur", () => wait(false));
    button.addEventListener("keydown", (e) => {
      if (!waits || e.code === "Tab") return;
      e.preventDefault(); // Space and Enter would press the button again
      e.stopPropagation();
      if (!NOT_THESE.has(e.code)) set(choose(keys, bit, e.code));
      wait(false);
    });
    list.append(button);
    return () => (button.textContent = `${action}: ${waits ? "press a key" : Object.keys(keys).filter((c) => keys[c] === bit).map(nameOf).join(" or ")}`);
  });
  const usually = document.createElement("button");
  usually.type = "button";
  usually.textContent = "The usual keys";
  usually.addEventListener("click", () => set({ ...usual }));
  list.append(usually);
  function name(): void {
    for (const write of buttons) write();
  }
  name();
  panel.hidden = false;
  return keys;
}
