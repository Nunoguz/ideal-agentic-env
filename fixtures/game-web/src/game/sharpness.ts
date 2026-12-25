// Fewer pixels when a device cannot keep up: a weak phone, or a good one that got hot. The rules never notice.
const SLOW = 24; // milliseconds for a picture. 60 a second are 17, 30 are 33
const LEAST = 0.5; // pixels of the picture for one of the page
const WATCH = 700; // milliseconds

/** `use` gets the pixel ratio, at once and at every change. Call `picture` with the time between two pictures of a running game. */
export function createSharpness(best: number, use: (ratio: number) => void) {
  let ratio = best;
  let before: { ratio: number; ms: number } | null = null;
  let done = false;
  let times: number[] = [];
  use(ratio);
  const change = (to: number) => use((ratio = to));
  return {
    picture(ms: number): void {
      if (done || ms > 1000) return; // a pause, not a picture
      times.push(ms);
      if (times.length < 5 || times.reduce((a, b) => a + b, 0) < WATCH) return;
      // The mean without the longest, so that a single stumble does not count. Not the middle one: a device that is too slow often shows
      // a short and a long picture in turn, and then the middle one looks fine.
      const mean = (times.reduce((a, b) => a + b, 0) - Math.max(...times)) / (times.length - 1);
      times = [];
      if (before && mean > before.ms * 0.9) {
        // Fewer pixels did not help: the screen shows only 30 pictures (a phone that saves power), or something else is slow.
        done = true;
        change(before.ratio);
      } else if (mean > SLOW && ratio > LEAST) {
        before = { ratio, ms: mean };
        change(Math.max(LEAST, ratio * 0.7));
      } else before = null;
    },
  };
}
