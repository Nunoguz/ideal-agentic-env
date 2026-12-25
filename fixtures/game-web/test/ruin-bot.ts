// Plays the ruin by itself: it knows the way and looks where the lifts are. It shows that the level can be won, with every seed,
// and makes the recordings.
import { climber, physicsOf, placeOfLift, walk, type Climb, type Ruin } from "../src/sim/ruin.ts";
import { record, type Recording } from "../src/sim/recording.ts";

type Move = { x: number; z: number; jump?: boolean };
/** Goes on until `done`. `aim` is the place to walk to, undefined to stand still. */
type Part = { aim: { x: number; z: number } | undefined; jump?: (c: Climb) => boolean; done: (c: Climb) => boolean };

const near = (x: number, z: number, by = 0.25) => (c: Climb) => Math.abs(c.player.x - x) < by && Math.abs(c.player.z - z) < by;
const to = (x: number, z: number, jump?: Part["jump"]): Part => ({ aim: { x, z }, done: near(x, z), ...(jump ? { jump } : {}) });
const until = (done: Part["done"]): Part => ({ aim: undefined, done });

export function route(ruin: Ruin): Part[] {
  const lift = (c: Climb, i: number) => placeOfLift(ruin, i, c.lifts[i]!);
  const crate = (c: Climb) => c.crates[0]!;
  return [
    to(0, 8),
    to(-4.5, 6),
    to(-9.3, 6), // up the stairs, the first ember
    to(-4, 6),
    to(2, 5),
    { aim: { x: 9, z: 5 }, done: (c) => crate(c).x > 5.4 }, // push the crate to the ledge
    to(3.2, 5),
    { aim: { x: 5.5, z: 5 }, jump: (c) => c.player.x > 3.9, done: (c) => c.player.y > 1.5 && c.player.ground && c.player.x > 5.2 },
    { aim: { x: 8.4, z: 5 }, jump: (c) => c.player.x > 5.3 && c.player.x < 6.4, done: near(8.4, 5) }, // the second
    to(8.5, 1.5),
    to(0, 0.7),
    until((c) => lift(c, 0).z > -1.7 && c.lifts[0]!.wait > 45),
    to(0, -1.6),
    until((c) => lift(c, 0).z < -4.3),
    to(0, -7.5),
    to(-6, -9),
    to(-6, -12), // over the mound, the third
    to(-1, -14),
    to(0, -18.1),
    until((c) => c.lifts[1]!.part === 0 && c.lifts[1]!.wait > 45),
    to(0, -20),
    until((c) => lift(c, 1).y > 4.55),
    { aim: { x: 0, z: -24.2 }, done: (c) => c.won },
  ];
}

export function playRuin(ruin: Ruin, seed: number, steps = 60 * 120): { climb: Climb; recording: Omit<Recording, "hash">; stuckAt: number } {
  const game = climber(ruin);
  const climb = game.create(seed);
  const inputs: Recording["inputs"] = [];
  const parts = route(ruin);
  let part = 0;
  for (let i = 0; i < steps && !game.over(climb); i++) {
    while (part < parts.length - 1 && parts[part]!.done(climb)) part++;
    const { aim, jump } = parts[part]!;
    const go: Move = aim ? { x: (aim.x - climb.player.x) * 2, z: (aim.z - climb.player.z) * 2 } : { x: 0, z: 0 };
    // Held while it rises, let go on the ground: every jump is a new press.
    const input = walk(go.x, go.z, Boolean(jump?.(climb) && climb.player.held !== climb.player.ground));
    record(inputs, input);
    game.step(climb, input);
  }
  physicsOf(climb); // still there: the caller frees it
  return { climb, recording: { rules: game.rules, level: game.name, seed, inputs }, stuckAt: game.over(climb) ? -1 : part };
}
