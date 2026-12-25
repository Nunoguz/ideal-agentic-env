// Turns the time between two frames into whole steps. The game runs at the same speed on a 30, 60 and 120 Hz screen.

/** `advance` returns how far the next step has come (0 to 1), for drawing between two states. */
export function createClock(stepMs: number, onStep: () => void, maxSteps = 6) {
  let rest = 0;
  return {
    advance(ms: number): number {
      rest += Math.max(0, ms);
      for (let i = 0; i < maxSteps && rest >= stepMs; i++) {
        rest -= stepMs;
        onStep();
      }
      // A device that cannot keep up, or a tab that was away: the game gets slower, it does not race to catch up.
      if (rest >= stepMs) rest = 0;
      return rest / stepMs;
    },
    reset(): void {
      rest = 0;
    },
  };
}
