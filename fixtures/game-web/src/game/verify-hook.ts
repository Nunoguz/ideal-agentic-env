// What game-check reads in the built game, only with ?verify in the address. It shows and replays, it cannot change a run.
import { hash, play, type Game, type Recording } from "../sim/recording.ts";
import { STEPS_PER_SECOND, type Session } from "./session.ts";

/** Only for a game with things to tap: where they are in the window now, and which one the game took the last tap for. */
export type Taps = { targets(): { name: string; x: number; y: number }[]; tapped(): string | null };

/** `games` are all levels of the game, also those of another page: every page replays every recording. */
export function installVerifyHook(games: readonly Game<unknown>[], session: () => Session<unknown> | null, held: () => number, taps?: Taps): void {
  if (!new URLSearchParams(location.search).has("verify")) return;
  const hook = {
    stepsPerSecond: STEPS_PER_SECOND,
    step: () => session()?.steps ?? 0,
    paused: () => session()?.paused ?? true,
    input: held,
    recording: () => session()?.recording() ?? null,
    play(recording: Recording): string {
      const game = games.find((g) => g.name === recording.level);
      if (!game) throw new Error(`no level "${recording.level}"`);
      if (recording.rules !== game.rules) throw new Error(`recorded with rules ${recording.rules}, the game has ${game.rules}: make it again`);
      return hash(play(game, recording));
    },
    ...taps,
  };
  Object.assign(globalThis, { __game: hook });
}
