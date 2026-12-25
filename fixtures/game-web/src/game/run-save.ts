// The run that was interrupted. A phone ends an app in the background without a word, and the call was not the player's fault.
// A run is its seed and its inputs, so it is short to store, and played again it is exactly the state from before.
import type { Recording } from "../sim/recording.ts";
import type { Store } from "./app.ts";

export function createRunSave(store: () => Store, key: string) {
  const attempt = <T>(work: () => T, otherwise: T): T => {
    try {
      return work();
    } catch {
      return otherwise; // no storage, full, or not JSON: the game goes on without
    }
  };
  return {
    keep: (run: Recording) => attempt(() => store().setItem(key, JSON.stringify(run)), undefined),
    drop: () => attempt(() => store().removeItem(key), undefined),
    /** Only for the same level and the same rules. After an update that changed them the run cannot be continued. */
    find: (level: string, rules: number): Recording | null =>
      attempt(() => {
        const run = JSON.parse(store().getItem(key) ?? "null") as Recording | null;
        return run?.level === level && run.rules === rules && Array.isArray(run.inputs) ? run : null;
      }, null),
  };
}
