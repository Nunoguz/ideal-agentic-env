# A game that more people can play

Decide this with the controls and the first picture. Added at the end it is expensive, and then it is left out.

## What every game needs

| For | The rule | Who checks |
| --- | --- | --- |
| One hand, another keyboard, a switch | Every key can be chosen. Two actions never share one, and none is left without | `game-check` `access` with `remap` |
| No mouse | Start, pause and the menu work with Tab, Enter and Escape, and the focus is seen | `game-check` `access`; look at the focus |
| Holding is hard | What must be held (run, aim) can be switched on and off instead. No action needs fast repeated presses | by hand |
| Dizziness | `prefers-reduced-motion`: layers stand still, no shake, no zoom, no camera that swings by itself. The game stays the same | `access` with `motion` sees only that the game asks; look at it |
| Photosensitive epilepsy | Nothing flashes more than three times a second, and no full red flashes | by hand: no script here measures it |
| Colour blindness | Friend, enemy, door and key differ in shape or brightness, not only in colour | `game-check --look`: the picture without colour |
| Deaf, or without sound | Every sound that matters is also seen: a word with its direction ("← steps"), a mark, a flash of the edge. Speech has subtitles | by hand: play it once without sound |
| Slow reading | Texts wait for a press. They never disappear by time | by hand |

**Subtitles:** HTML over the picture, at least 1.25 rem, on a dark plate, at most two lines, with the speaker's name. Sounds stand in brackets. They are on from the start, or offered before the first one is needed.

**Difficulty is access, too.** A slower game, more time or no falls are options in the rules, so they belong into the simulation and its recordings: another number of the rules, or a field of the state. Do not call them "easy" and do not lock anything behind them.

## The player chooses the keys

```ts file=game-web/src/game/keys.ts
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
```

```html
<details id="keys" hidden><summary>Choose the keys</summary><div></div></details>
```

A game names its actions and the usual keys, and gives the result to `createInput`:

```ts
const keys = createKeys(level.name, { "Roll left": Input.left, "Roll right": Input.right, Jump: Input.jump }, { ArrowLeft: Input.left, KeyA: Input.left, /* … */ });
```

- Without `button.focus()` it works everywhere but in Safari, which does not focus a button that is clicked. `game-check` found that in the example.
- The choice is kept under a key of its own, not in the save of the game: a damaged choice then costs no progress.
- The first instructions name the usual keys. When the player chose others, name those (`nameOf`).

## Settings of the check

`"access": { "remap": ["#keys summary", "#keys button"], "motion": true }`. `remap` is what has to be clicked until the game waits for a key. The check then chooses a key, reloads the page, starts with the keyboard alone and presses the key. `motion` may be a list of the paths that have motion.
