// The service-feature code over HTTP, against a real PostgreSQL. DATABASE_URL names an empty throwaway database.
import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readdirSync, readFileSync } from "node:fs";
import { connect } from "node:net";
import { tmpdir } from "node:os";
import { join } from "node:path";
import type { FastifyInstance, RouteOptions } from "fastify";
import pg from "pg";
import { buildApp } from "../src/app.ts";
import { once } from "../src/once.ts";
import { hashPassword } from "../src/passwords.ts";
import { pgTransaction } from "../src/pg-transaction.ts";
import { createTokens } from "../src/sessions.ts";
import { tokenStore } from "../src/stores.ts";
import { signWebhook } from "../src/webhook-signature.ts";

const ORIGIN = "https://app.example";
const SECRET = `whsec_${Buffer.alloc(24, 7).toString("base64")}`;
const uploadDir = mkdtempSync(join(tmpdir(), "fixture-uploads-"));
const routes: RouteOptions[] = [];
let pool: pg.Pool;
let app: FastifyInstance;
let ada: string;
let bob: string;

const count = async (sql: string, params: unknown[] = []) => Number((await pool.query<{ n: string }>(`SELECT count(*) AS n FROM ${sql}`, params)).rows[0]!.n);
const same = { "sec-fetch-site": "same-origin" };
async function signIn(login: string, headers: Record<string, string> = same) {
  return app.inject({ method: "POST", url: "/auth/sign-in", headers, payload: { login, password: `${login}-password` } });
}
const cookieOf = (response: Awaited<ReturnType<typeof signIn>>) => {
  const c = response.cookies.find((x) => x.name === "__Host-session");
  return `${c!.name}=${c!.value}`;
};

before(async () => {
  assert.ok(process.env.DATABASE_URL, "DATABASE_URL is not set");
  // Ten connections, fewer than the parallel requests below.
  pool = new pg.Pool({ connectionString: process.env.DATABASE_URL, max: 10 });
  const folder = new URL("../migrations/", import.meta.url);
  for (const file of readdirSync(folder).sort()) await pool.query(readFileSync(new URL(file, folder), "utf8"));
  for (const login of ["ada", "bob"]) await pool.query("INSERT INTO users (login, password_hash) VALUES ($1, $2)", [login, await hashPassword(`${login}-password`)]);
  app = await buildApp(pool, { publicOrigin: ORIGIN, webhookSecrets: [SECRET], uploadDir }, (route) => routes.push(route));
  await app.listen({ port: 0, host: "127.0.0.1" });
  ada = cookieOf(await signIn("ada"));
  bob = cookieOf(await signIn("bob"));
});
after(async () => {
  await app?.close();
  await pool?.end();
});

test("every route is closed without a session, unless it says it is public", async () => {
  const open: string[] = [];
  for (const { method, url, config } of routes) {
    for (const m of [method].flat()) {
      if (m === "HEAD") continue;
      const response = await app.inject({ method: m as "GET", url: url.replace(":id", crypto.randomUUID()), headers: same });
      if ((config as { public?: boolean } | undefined)?.public) open.push(url);
      else assert.equal(response.statusCode, 401, `${m} ${url}`);
    }
  }
  assert.deepEqual(open.sort(), ["/auth/sign-in", "/health/live", "/webhooks/partner"]);
  assert.equal((await app.inject({ url: "/nowhere" })).statusCode, 401, "an unknown address");
});

test("sign-in sets a host cookie, replaces the old session, and sign-out ends it", async () => {
  const first = await signIn("ada");
  assert.equal(first.statusCode, 204);
  const header = String(first.headers["set-cookie"]);
  for (const part of ["__Host-session=", "Path=/", "HttpOnly", "Secure", "SameSite=Lax"]) assert.ok(header.includes(part), part);
  assert.ok(!/Domain/i.test(header));
  const old = cookieOf(first);
  assert.equal((await app.inject({ url: "/me", headers: { cookie: old } })).statusCode, 200);
  const second = cookieOf(await signIn("ada", { ...same, cookie: old }));
  assert.equal((await app.inject({ url: "/me", headers: { cookie: old } })).statusCode, 401, "the session from before sign-in");
  const out = await app.inject({ method: "POST", url: "/auth/sign-out", headers: { ...same, cookie: second } });
  assert.equal(out.statusCode, 204);
  assert.match(String(out.headers["set-cookie"]), /__Host-session=;.*Path=\/.*Secure/);
  assert.equal((await app.inject({ url: "/me", headers: { cookie: second } })).statusCode, 401);
  const wrong = await app.inject({ method: "POST", url: "/auth/sign-in", headers: same, payload: { login: "ada", password: "x" } });
  const nobody = await app.inject({ method: "POST", url: "/auth/sign-in", headers: same, payload: { login: "eve", password: "x" } });
  assert.deepEqual([wrong.statusCode, nobody.statusCode], [401, 401]);
});

test("a change from another site is refused, with a cookie and at sign-in", async () => {
  const cross = { "sec-fetch-site": "cross-site", origin: "https://evil.example" };
  assert.equal((await app.inject({ method: "POST", url: "/orders", headers: { ...cross, cookie: ada, "idempotency-key": "x" }, payload: { item: "a" } })).statusCode, 403);
  assert.equal((await signIn("ada", cross)).statusCode, 403);
  assert.equal((await signIn("ada", {})).statusCode, 403, "neither header");
  assert.equal((await signIn("ada", { origin: ORIGIN })).statusCode, 204, "a browser without Sec-Fetch-Site");
});

test("one of many parallel requests uses a one-time token", async () => {
  const userId = (await pool.query<{ id: string }>("SELECT id FROM users WHERE login = 'ada'")).rows[0]!.id;
  const reused: string[] = [];
  const tokens = createTokens(tokenStore(pool), (t) => reused.push(t.userId));
  const link = await tokens.issue("reset", userId, 60_000);
  const results = await Promise.all(Array.from({ length: 30 }, () => tokens.redeem("reset", link)));
  assert.deepEqual(results.filter(Boolean), [userId]);
  const refresh = await tokens.issue("refresh", userId, 60_000);
  const rotated = (await Promise.all(Array.from({ length: 30 }, () => tokens.rotate(refresh, 60_000)))).filter(Boolean);
  assert.equal(rotated.length, 1);
  assert.ok(reused.length > 0, "the others are reported as reuse");
});

const order = (key: string | undefined, item: string, cookie = ada) =>
  app.inject({ method: "POST", url: "/orders", headers: { ...same, cookie, ...(key ? { "idempotency-key": key } : {}) }, payload: { item } });

test("parallel requests with one Idempotency-Key create one order and get one answer", async () => {
  const answers = await Promise.all(Array.from({ length: 30 }, () => order("k1", "lamp")));
  assert.deepEqual([...new Set(answers.map((a) => a.statusCode))], [201]);
  assert.equal(new Set(answers.map((a) => a.body)).size, 1);
  assert.match(String(answers[0]!.headers["content-type"]), /^application\/json/);
  assert.equal(await count("orders WHERE item = 'lamp'"), 1);
  assert.equal((await order("k1", "chair")).statusCode, 422, "another body");
  assert.equal((await order(undefined, "lamp")).statusCode, 400);
  assert.equal((await order("k1", "lamp", bob)).statusCode, 201, "another user");
  assert.equal(await count("orders WHERE item = 'lamp'"), 2);
});

test("when the first of parallel requests fails, exactly one of the waiting ones does the work", async () => {
  let calls = 0;
  const attempt = () =>
    once(pgTransaction(pool), { scope: "test", key: "fails-first", requestHash: "h" }, async (query) => {
      const call = ++calls;
      await query("INSERT INTO partner_events (event_type) VALUES ($1)", ["fails-first"]);
      await query("SELECT pg_sleep(0.1)", []); // the others are waiting at the insert now
      if (call === 1) throw new Error("crash");
      return { status: 200, body: "done" };
    });
  const results = await Promise.allSettled(Array.from({ length: 10 }, attempt));
  assert.equal(results.filter((r) => r.status === "rejected").length, 1);
  const kinds = results.flatMap((r) => (r.status === "fulfilled" ? [r.value.kind] : []));
  assert.deepEqual(kinds.sort(), ["first", ...Array.from({ length: 8 }, () => "repeat")]);
  assert.equal(calls, 2);
  assert.equal(await count("partner_events WHERE event_type = 'fails-first'"), 1);
});

const webhook = (id: string, body: string, change: Record<string, string> = {}) => {
  const at = Math.floor(Date.now() / 1000);
  return app.inject({
    method: "POST", url: "/webhooks/partner", payload: body,
    headers: { "content-type": "application/json", "webhook-id": id, "webhook-timestamp": String(at), "webhook-signature": signWebhook(SECRET, id, at, Buffer.from(body)), ...change },
  });
};

test("a signed webhook has one effect, however often and however parallel it comes", async () => {
  // Spaces that a parser would drop: the signature covers the raw bytes.
  const body = '{ "type":  "order.paid" }';
  const answers = await Promise.all(Array.from({ length: 30 }, () => webhook("msg_1", body)));
  assert.deepEqual([...new Set(answers.map((a) => a.statusCode))], [204]);
  assert.equal(await count("partner_events WHERE event_type = 'order.paid'"), 1);
  assert.equal((await webhook("msg_2", body, { "webhook-signature": "v1,AAAA" })).statusCode, 401);
  assert.equal((await webhook("msg_2", body, { "webhook-timestamp": "1" })).statusCode, 401);
  assert.equal(await count("once_keys WHERE key = 'msg_2'"), 0);
  assert.equal((await webhook("msg_3", '{"type":""}')).statusCode, 500, "an event we cannot read is sent again");
  assert.equal(await count("once_keys WHERE key = 'msg_3'"), 0);
  assert.equal((await webhook("msg_4", "x".repeat(1_000_001))).statusCode, 413);
  assert.equal((await order("json", "still parsed")).statusCode, 201, "other routes keep the JSON parser");
});

const PNG = Buffer.from("\x89PNG\r\n\x1a\n", "latin1");
const address = () => `http://127.0.0.1:${(app.server.address() as { port: number }).port}`;
/** Over a real connection, so that the body arrives in pieces. */
async function upload(bytes: Buffer, name = "receipt.png", cookie = ada) {
  const form = new FormData();
  form.append("file", new Blob([new Uint8Array(bytes)], { type: "image/png" }), name);
  const response = await fetch(`${address()}/receipts`, { method: "POST", headers: { cookie, origin: ORIGIN }, body: form, signal: AbortSignal.timeout(20_000) });
  return { status: response.status, body: (await response.json()) as { id: string; title: string } };
}

test("an upload is stored for its owner only and handed out as a download", async () => {
  const bytes = Buffer.concat([PNG, Buffer.alloc(300_000, 1)]);
  const { status, body } = await upload(bytes, "fiş şubat.png");
  assert.equal(status, 201);
  assert.deepEqual(readdirSync(uploadDir), [body.id]);
  const get = (cookie: string) => app.inject({ url: `/receipts/${body.id}`, headers: { cookie } });
  const mine = await get(ada);
  assert.equal(mine.statusCode, 200);
  assert.ok(mine.rawPayload.equals(bytes));
  assert.equal(mine.headers["content-type"], "image/png");
  assert.equal(mine.headers["x-content-type-options"], "nosniff");
  assert.match(String(mine.headers["content-disposition"]), /^attachment; .*fi%C5%9F%20%C5%9Fubat\.png$/);
  assert.equal((await get(bob)).statusCode, 404);
  assert.equal((await app.inject({ url: "/receipts/..%2F..%2Fetc%2Fpasswd", headers: { cookie: ada } })).statusCode, 400);
});

test("the size limit holds to the byte, and a refused or broken upload leaves nothing", async () => {
  const before = readdirSync(uploadDir).length;
  const limit = 10_000_000;
  assert.equal((await upload(Buffer.concat([PNG, Buffer.alloc(limit - PNG.length)]))).status, 201);
  // The last one is still being sent when the answer comes.
  for (const extra of [1, 2, 20_000_000]) assert.equal((await upload(Buffer.concat([PNG, Buffer.alloc(limit - PNG.length + extra)]))).status, 413, `${extra} too many`);
  const html = await upload(Buffer.from("<html><script>1</script></html>"));
  assert.deepEqual([html.status, html.body.title], [415, "This type of file is not accepted."]);
  const none = await fetch(`${address()}/receipts`, { method: "POST", headers: { cookie: ada, origin: ORIGIN }, body: (() => { const f = new FormData(); f.append("note", "no file"); return f; })() });
  assert.equal(none.status, 400);
  assert.equal((await app.inject({ method: "POST", url: "/receipts", headers: { ...same, cookie: ada }, payload: { a: 1 } })).statusCode, 406, "not a form");

  // The browser goes away in the middle.
  const { hostname, port } = new URL(address());
  await new Promise<void>((resolve, reject) => {
    const socket = connect(Number(port), hostname, () => {
      const head = '--b\r\ncontent-disposition: form-data; name="file"; filename="a.png"\r\ncontent-type: image/png\r\n\r\n';
      socket.write(`POST /receipts HTTP/1.1\r\nhost: x\r\norigin: ${ORIGIN}\r\ncookie: ${ada}\r\ncontent-type: multipart/form-data; boundary=b\r\ncontent-length: 500000\r\n\r\n${head}`);
      socket.write(Buffer.concat([PNG, Buffer.alloc(100_000)]), () => setTimeout(() => socket.destroy(), 200));
    });
    socket.on("close", () => resolve());
    socket.on("error", reject);
  });
  for (let i = 0; i < 50 && readdirSync(uploadDir).length !== before + 1; i++) await new Promise((r) => setTimeout(r, 50));
  assert.equal(readdirSync(uploadDir).length, before + 1, "only the file that was accepted");
  assert.equal(await count("receipts"), before + 1);
});
