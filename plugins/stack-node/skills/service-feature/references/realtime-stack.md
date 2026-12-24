# Live updates in Node

Read `realtime.md` first: it holds the decisions, the rules and the test list. The files are compiled in strict mode and tested over HTTP with two
instances on PostgreSQL.

```ts file=node-next/apps/api/src/changes.ts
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
```

```ts file=node-next/apps/api/src/changes-route.ts
import type { FastifyInstance } from "fastify";
import type { createChanges } from "./changes.ts";

/** Server-sent events. The session check of the application runs before it, as for every route. */
export function changesRoute(app: FastifyInstance, changes: ReturnType<typeof createChanges>, { heartbeatMs = 20_000, maxAgeMs = 15 * 60_000, perUser = 10 } = {}) {
  const open = new Set<() => void>();
  // Before the server waits for its connections: these would never end by themselves.
  app.addHook("preClose", async () => { for (const end of open) end(); });

  app.get("/changes", (request, reply) => {
    const { userId } = request.session!;
    if (changes.count(userId) >= perUser) return void reply.code(429).send();
    reply.hijack();
    const { raw } = reply;
    raw.writeHead(200, { "content-type": "text/event-stream", "cache-control": "no-store", "x-accel-buffering": "no" }); // nginx would hold the events back
    const pending = new Set<string>();
    const write = () => {
      // A slow client: remember the topics, not the messages. Memory stays small, and it gets each topic once.
      while (pending.size && !raw.writableNeedDrain) {
        const [topic] = pending;
        pending.delete(topic!);
        raw.write(`event: changed\ndata: ${JSON.stringify(topic)}\n\n`);
      }
    };
    const send = (topic: string) => { pending.add(topic); write(); };
    raw.on("drain", write);
    raw.write("retry: 2000\n\n");
    const unsubscribe = changes.subscribe(userId, send);
    send("all"); // after subscribing: whatever changed while the client was away is loaded now
    const heartbeat = setInterval(() => raw.writableNeedDrain || raw.write(": \n\n"), heartbeatMs); // proxies close silent connections
    // The client connects again by itself, and the session is checked again: a sign-out takes effect.
    const age = setTimeout(() => end(), maxAgeMs * (0.9 + Math.random() / 10));
    const end = () => { raw.end(); };
    open.add(end);
    raw.once("close", () => { clearInterval(heartbeat); clearTimeout(age); unsubscribe(); open.delete(end); });
  });
}
```

## Use

- In the transaction: `await notifyChange(query, { userId, topic: "orders" })`.
- `createChanges` gets a **direct** connection string. Through PgBouncer in transaction mode `LISTEN` seems to work and nothing ever arrives.
- `reply.hijack()` skips the hooks that run on the answer: headers that a plugin adds there (CORS, helmet) are missing. Set the ones you need in `writeHead`.
- At the end: `await app.close()`, then `await changes.close()`.
- A notification has at most 8000 bytes. A hint never comes near that.
- MySQL has no `NOTIFY`: use Redis `publish` after the commit, or let every instance read a table of changes once per second.
- WebSocket: `@fastify/websocket`, with the origin check in the `onRequest` hook of the route and `maxPayload` in its options.
