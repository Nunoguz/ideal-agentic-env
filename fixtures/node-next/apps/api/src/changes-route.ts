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
