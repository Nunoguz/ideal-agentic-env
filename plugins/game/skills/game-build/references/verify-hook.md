# The hook for `game-check`

`game-check` reads and replays the game through `globalThis.__game`. It exists only with `?verify` in the address, so that players do not meet it by accident. It is not a secret and not a protection: a score from a browser can always be faked.

```ts file=game-web/src/game/verify-hook.ts
// What game-check reads in the built game, only with ?verify in the address. It shows and replays, it cannot change a run.
import { hash, play, type Game, type Recording } from "../sim/recording.ts";
import type { Cost } from "./cost.ts";
import { STEPS_PER_SECOND, type Session } from "./session.ts";

/** Only for a game with things to tap: where they are in the window now, and which one the game took the last tap for. */
export type Taps = { targets(): { name: string; x: number; y: number }[]; tapped(): string | null };
/** Only for a 3D game with a budget: the most that one picture of a recording needs, or null for a recording of another page. */
export type Costs = { cost(recording: Recording): Cost | null };

/** Puts a moment of a recording on the screen: standing still, or going on with its inputs. False for a recording of another page. */
export type Shows = { show(recording: Recording, step: number, goesOn?: boolean): boolean };

/** `find` knows all levels of the game, also those of another page: every page replays every recording. */
export function installVerifyHook(find: (level: string) => Promise<Game<unknown> | undefined>, session: () => Session<unknown> | null, held: () => number, more: Shows & Partial<Taps & Costs>): void {
  if (!new URLSearchParams(location.search).has("verify")) return;
  const hook = {
    stepsPerSecond: STEPS_PER_SECOND,
    step: () => session()?.steps ?? 0,
    paused: () => session()?.paused ?? true,
    input: held,
    recording: () => session()?.recording() ?? null,
    async play(recording: Recording): Promise<string> {
      const game = await find(recording.level);
      if (!game) throw new Error(`no level "${recording.level}"`);
      if (recording.rules !== game.rules) throw new Error(`recorded with rules ${recording.rules}, the game has ${game.rules}: make it again`);
      const world = play(game, recording);
      const end = hash(world);
      game.free?.(world);
      return end;
    },
    ...more,
  };
  Object.assign(globalThis, { __game: hook });
}
```

| Member | What the check does with it |
| --- | --- |
| `stepsPerSecond`, `step()` | measures the speed at 30 and 120 pictures a second, and that a hidden tab stands still |
| `paused()` | waits until a run has started |
| `input()` | the inputs that are held now, not used up by reading |
| `recording()`, `play(recording)` | compares the run on the screen with its own recording, and the stored recordings with their hash |
| `show(recording, step, goesOn)` | puts a moment of a recording on the screen, standing still or going on: for `frame time`, `memory` and `picture`. The shell has the code (`clock-and-input.md`) |
| `targets()`, `tapped()` | only when things on the picture are tapped: taps some of the targets on a phone screen and asks which one the game took. Work out the targets **without** the function that picks, or both make the same mistake and the check passes |
| `cost(recording)` | only for a 3D game with `game.check.budget`: the most draw calls, triangles and texture memory of any picture along the recording. `null` for a recording of another page |

A game with several pages names them in `path`, and every page can replay every recording.

**A new recording:** open the built game with `?verify`, play, and run `copy(JSON.stringify(__game.recording()))` in the browser's console. Save it under `test/replays/` with a name that says what it shows.
