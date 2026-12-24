import pg from "pg";
import { setTimeout as sleep } from "node:timers/promises";
import type { Query } from "./once.ts";

const CHANNEL = "changes";
/** What changed, for whom. No content: the client loads it with a normal request that checks its rights. */
export interface Change { userId: string; topic: string }

/** In the transaction that changes the data. PostgreSQL sends it at the commit, and not after a rollback. */
export const notifyChange = (query: Query, change: Change) => query("SELECT pg_notify($1, $2)", [CHANNEL, JSON.stringify(change)]);

export type Listener = (topic: string) => void;

/** One database connection per process, however many clients are connected. */
export function createChanges(connectionString: string, onError: (error: unknown) => void, retryMs = 1000) {
  const listeners = new Map<string, Set<Listener>>();
  const stop = new AbortController();
  let client: pg.Client | undefined;

  const loop = (async () => {
    for (let first = true; !stop.signal.aborted; first = false) {
      try {
        client = new pg.Client({ connectionString, keepAlive: true });
        const lost = new Promise<unknown>((resolve) => client!.on("error", resolve).on("end", () => resolve(null)));
        await client.connect();
        client.on("notification", ({ payload }) => {
          const change = JSON.parse(payload ?? "{}") as Change;
          for (const listener of listeners.get(change.userId) ?? []) listener(change.topic);
        });
        await client.query(`LISTEN ${CHANNEL}`);
        // What happened while nobody listened is lost: everybody loads everything again.
        if (!first) for (const set of listeners.values()) for (const listener of set) listener("all");
        const reason = await lost;
        if (!stop.signal.aborted) onError(reason ?? new Error("the connection for changes ended"));
      } catch (error) {
        if (!stop.signal.aborted) onError(error);
      }
      await client?.end().catch(() => {});
      await sleep(retryMs, undefined, { signal: stop.signal }).catch(() => {});
    }
  })();

  return {
    count: (userId: string) => listeners.get(userId)?.size ?? 0,
    subscribe(userId: string, listener: Listener) {
      const set = listeners.get(userId) ?? new Set();
      listeners.set(userId, set.add(listener));
      return () => {
        set.delete(listener);
        if (!set.size && listeners.get(userId) === set) listeners.delete(userId);
      };
    },
    async close() {
      stop.abort();
      await client?.end().catch(() => {});
      await loop;
    },
  };
}
