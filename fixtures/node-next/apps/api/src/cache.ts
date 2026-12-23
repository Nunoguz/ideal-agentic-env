/** A shared store such as Redis, or a Map in a test. */
export interface CacheStore {
  get(key: string): Promise<string | null>;
  set(key: string, value: string, ttlMs: number): Promise<void>;
  delete(key: string): Promise<void>;
}
export interface CacheOptions {
  ttlMs: number;
  /** Counts and logs. The request itself does not fail. */
  onError: (error: unknown) => void;
  random?: () => number;
}

/**
 * Cache-aside. The cache may be empty, slow or away: the answer then comes from `load`.
 * `parts` name everything the value depends on. A value that only one user may see has the user's id in them.
 */
export function createCache(store: CacheStore, options: CacheOptions) {
  const running = new Map<string, Promise<unknown>>();
  // Encoded, so that ["a:b", "c"] and ["a", "b:c"] are two keys. Raise the version when the shape of the value changes.
  const keyOf = (name: string, version: number, parts: (string | number)[]) => [name, `v${version}`, ...parts.map((p) => encodeURIComponent(p))].join(":");
  const quietly = <T>(work: Promise<T>) => work.catch((error: unknown) => (options.onError(error), null));
  const random = options.random ?? Math.random;

  return function cached<T>(name: string, version: number, load: (...parts: (string | number)[]) => Promise<T>) {
    return {
      get(...parts: (string | number)[]): Promise<T> {
        const key = keyOf(name, version, parts);
        // One load per key and process: a hundred requests at the moment a value expires are one query.
        const known = running.get(key);
        if (known) return known as Promise<T>;
        const isCurrent = (): boolean => running.get(key) === work;
        const work = (async () => {
          const hit = await quietly(store.get(key));
          if (hit !== null) return JSON.parse(hit) as T;
          const value = await load(...parts); // an error is not stored
          // Up to a fifth shorter, so that values stored together do not expire together.
          // Not when `forget` ran in between: this value may be the old one.
          if (isCurrent()) await quietly(store.set(key, JSON.stringify(value), Math.round(options.ttlMs * (1 - random() / 5))));
          return value;
        })().finally(() => isCurrent() && running.delete(key));
        running.set(key, work);
        return work;
      },
      /** After the commit, never inside the transaction: another request would store the old value again. */
      async forget(...parts: (string | number)[]) {
        const key = keyOf(name, version, parts);
        running.delete(key); // a load that began before the change
        await quietly(store.delete(key));
      },
    };
  };
}
