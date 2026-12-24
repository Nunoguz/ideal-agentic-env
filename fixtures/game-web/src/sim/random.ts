// Seeded randomness (mulberry32). Its state is one integer inside the game state, so a seed and the inputs repeat a whole run.

/** The next number in [0, 1). It changes `state.random`. */
export function random(state: { random: number }): number {
  state.random = (state.random + 0x6d2b79f5) | 0;
  let t = state.random;
  t = Math.imul(t ^ (t >>> 15), t | 1);
  t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
  return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
}

/** A whole number from 0 to `below` - 1. */
export const pick = (state: { random: number }, below: number): number => Math.floor(random(state) * below);
