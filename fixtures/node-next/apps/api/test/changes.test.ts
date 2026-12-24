// Live updates over HTTP, with PostgreSQL's NOTIFY between the processes.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import type { AddressInfo } from "node:net";
import { setTimeout as sleep } from "node:timers/promises";
import Fastify from "fastify";
import type pg from "pg";
import { createChanges, notifyChange } from "../src/changes.ts";
import { changesRoute } from "../src/changes-route.ts";
import type { Query } from "../src/once.ts";
import { pgTransaction } from "../src/pg-transaction.ts";
import { testDatabase } from "./database.ts";

let pool: pg.Pool;
before(async () => { pool = await testDatabase("changes"); });
after(() => pool?.end());

async function until(check: () => boolean) {
  for (let i = 0; i < 200 && !check(); i++) await sleep(20);
  assert.ok(check(), check.toString());
}

/** One process of the service. */
async function startProcess(options: Parameters<typeof changesRoute>[2] = {}) {
  const errors: unknown[] = [];
  const changes = createChanges(process.env.DATABASE_URL!, (e) => errors.push(e), 20);
  const app = Fastify();
  app.decorateRequest("session", null);
  app.addHook("onRequest", async (request, reply) => {
    const userId = request.headers.authorization;
    if (!userId) return reply.code(401).send();
    request.session = { userId } as typeof request.session;
  });
  changesRoute(app, changes, options);
  await app.listen({ port: 0, host: "127.0.0.1" });
  const url = `http://127.0.0.1:${(app.server.address() as AddressInfo).port}/changes`;
  return { app, changes, errors, url, stop: async () => { await app.close(); await changes.close(); } };
}

async function client(url: string, userId: string) {
  const stop = new AbortController();
  const response = await fetch(url, { headers: { authorization: userId }, signal: stop.signal });
  const state = { response, topics: [] as string[], comments: 0, ended: false, stop: () => stop.abort() };
  if (response.ok) void (async () => {
    let text = "";
    for await (const chunk of response.body!.pipeThrough(new TextDecoderStream())) {
      text += chunk;
      state.topics = [...text.matchAll(/^data: (.*)$/gm)].map((m) => JSON.parse(m[1]!) as string);
      state.comments = [...text.matchAll(/^: $/gm)].length;
    }
  })().catch(() => {}).finally(() => (state.ended = true));
  return state;
}

test("a change reaches its user in every process, after the commit, and nobody else", async () => {
  const [one, two] = await Promise.all([startProcess(), startProcess()]);
  const [ada1, ada2, bob] = await Promise.all([client(one.url, "ada"), client(two.url, "ada"), client(two.url, "bob")]);
  await until(() => [ada1, ada2, bob].every((c) => c.topics.length === 1)); // "all", for what was missed before
  const query: Query = (sql, params) => pool.query(sql, params).then((r) => r.rows);
  // Both processes listen when this one arrives.
  for (let i = 0; i < 100 && !(ada1.topics.includes("ready") && ada2.topics.includes("ready")); i++) { await notifyChange(query, { userId: "ada", topic: "ready" }); await sleep(20); }

  const transaction = pgTransaction(pool);
  await assert.rejects(transaction(async (q) => { await notifyChange(q, { userId: "ada", topic: "refused" }); throw new Error("rolled back"); }));
  await transaction((q) => notifyChange(q, { userId: "ada", topic: "orders" }));
  await until(() => ada1.topics.includes("orders") && ada2.topics.includes("orders"));
  assert.ok(![...ada1.topics, ...ada2.topics].includes("refused"));
  assert.deepEqual(bob.topics, ["all"]);
  assert.equal(ada1.response.headers.get("content-type"), "text/event-stream");
  assert.equal(ada1.response.headers.get("cache-control"), "no-store");

  await Promise.race([Promise.all([one.stop(), two.stop()]), sleep(3000).then(() => assert.fail("open streams stop the shutdown"))]);
  await until(() => ada1.ended && bob.ended);
});

test("after a lost database connection every client loads everything again", async () => {
  const process1 = await startProcess();
  const ada = await client(process1.url, "ada");
  await until(() => ada.topics.length === 1);
  for (let i = 0; i < 200 && process1.errors.length === 0; i++) {
    await pool.query("SELECT pg_terminate_backend(pid) FROM pg_stat_activity WHERE query LIKE 'LISTEN%' AND pid <> pg_backend_pid()");
    await sleep(20);
  }
  await until(() => ada.topics.filter((t) => t === "all").length >= 2);
  await process1.stop();
});

test("a stream is closed to strangers, has a limit per user, stays alive, and ends after its age", async () => {
  const process1 = await startProcess({ heartbeatMs: 20, maxAgeMs: 300, perUser: 2 });
  assert.equal((await fetch(process1.url)).status, 401);
  const [a, b] = [await client(process1.url, "ada"), await client(process1.url, "ada")];
  assert.equal((await client(process1.url, "ada")).response.status, 429);
  await until(() => a.comments > 2);
  b.stop();
  await until(() => process1.changes.count("ada") === 1);
  await until(() => a.ended);
  assert.equal(process1.changes.count("ada"), 0);
  await process1.stop();
});
