import { lamplighter } from "../sim/courtyard.ts";
import { courtyards } from "../sim/courtyards.ts";
import { levels } from "../sim/levels.ts";
import type { Game } from "../sim/recording.ts";
import { platformer } from "../sim/world.ts";

const light: readonly Game<unknown>[] = [...levels.map(platformer), ...courtyards.map(lamplighter)];

/** Any level of the game, also of another page. The one with physics is loaded only when it is asked for: it is large. */
export async function findGame(name: string): Promise<Game<unknown> | undefined> {
  const found = light.find((g) => g.name === name);
  if (found || name !== "ruin") return found;
  const [{ climber }, { default: level }, { loadPhysics }] = await Promise.all([import("../sim/ruin.ts"), import("../sim/ruin-level.json", { with: { type: "json" } }), import("../game/load-physics.ts")]);
  await loadPhysics();
  return climber(level);
}
