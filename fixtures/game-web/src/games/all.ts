import { lamplighter } from "../sim/courtyard.ts";
import { courtyards } from "../sim/courtyards.ts";
import { levels } from "../sim/levels.ts";
import type { Game } from "../sim/recording.ts";
import { platformer } from "../sim/world.ts";

export const games: readonly Game<unknown>[] = [...levels.map(platformer), ...courtyards.map(lamplighter)];
