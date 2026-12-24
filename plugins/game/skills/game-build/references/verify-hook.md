# The hook for `game-check`

`game-check` reads and replays the game through `globalThis.__game`. It exists only with `?verify` in the address, so that players do not meet it by accident. It is not a secret and not a protection: a score from a browser can always be faked.

```ts file=game-web/src/game/verify-hook.ts
// What game-check reads in the built game, only with ?verify in the address. It shows and replays, it cannot change a run.
import { type Level } from "../sim/level.ts";
import { hash, play, RULES, type Recording } from "../sim/recording.ts";
import { STEPS_PER_SECOND } from "../sim/world.ts";
import { type Session } from "./session.ts";

export function installVerifyHook(levels: readonly Level[], session: () => Session | null, held: () => number): void {
  if (!new URLSearchParams(location.search).has("verify")) return;
  const hook = {
    stepsPerSecond: STEPS_PER_SECOND,
    step: () => session()?.world.step ?? 0,
    paused: () => session()?.paused ?? true,
    input: held,
    recording: () => session()?.recording() ?? null,
    play(recording: Recording): string {
      const level = levels.find((l) => l.name === recording.level);
      if (!level) throw new Error(`no level "${recording.level}"`);
      if (recording.rules !== RULES) throw new Error(`recorded with rules ${recording.rules}, the game has ${RULES}: make it again`);
      return hash(play(level, recording));
    },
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

**A new recording:** open the built game with `?verify`, play, and run `copy(JSON.stringify(__game.recording()))` in the browser's console. Save it under `test/replays/` with a name that says what it shows.
