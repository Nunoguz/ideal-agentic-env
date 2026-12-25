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
