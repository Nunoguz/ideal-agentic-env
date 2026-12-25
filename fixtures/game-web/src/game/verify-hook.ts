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
