import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { before, test } from "node:test";
import { setTimeout as sleep } from "node:timers/promises";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { memoryDeps } from "../src/memory-deps.js";
import { openApiDocument } from "../src/openapi.js";

const deps = memoryDeps();
let app: NestFastifyApplication;
let healthy = true;
let closed = false;
before(async () => {
  app = await createApp(loadConfig({ TRUSTED_PROXY: "127.0.0.1" }), { ...deps, ping: async () => { if (!healthy) throw new Error("db password=synthetic"); }, close: async () => void (closed = true) }, false);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});

/** Each user has an address of their own, so that the rate limit does not count them together. */
async function call(method: "GET" | "POST", url: string, user?: string, body?: unknown, headers: Record<string, string> = {}) {
  const response = await app.inject({
    method, url,
    headers: { "x-forwarded-for": `198.51.100.${user ? user.length : 1}`, ...(user ? { authorization: `synthetic ${user}` } : {}), ...headers },
    ...(body === undefined ? {} : { payload: body as object }),
  });
  if (response.statusCode >= 400) assert.match(String(response.headers["content-type"]), /^application\/problem\+json/);
  return { status: response.statusCode, body: response.body ? (JSON.parse(response.body) as Record<string, any>) : {}, headers: response.headers };
}

test("every documented route is closed without a session, except the health checks", async () => {
  const open: string[] = [];
  let checked = 0;
  for (const [path, operations] of Object.entries(openApiDocument(app).paths))
    for (const method of Object.keys(operations)) {
      const { status } = await call(method.toUpperCase() as "GET", path.replace("{id}", crypto.randomUUID()));
      checked++;
      if (status !== 401) open.push(path);
    }
  assert.deepEqual(open.sort(), ["/health/live", "/health/ready"]);
  assert.equal(checked, 5);
});

test("an item belongs to its owner", async () => {
  const created = await call("POST", "/items", "ada", { name: " lamp " });
  assert.equal(created.status, 201);
  assert.deepEqual(Object.keys(created.body).sort(), ["id", "name"], "the owner is not in the answer");
  assert.equal(created.body.name, "lamp");
  assert.equal((await call("GET", `/items/${created.body.id}`, "ada")).status, 200);
  const other = await call("GET", `/items/${created.body.id}`, "bobby");
  const unknown = await call("GET", `/items/${crypto.randomUUID()}`, "bobby");
  assert.deepEqual([other.status, other.body], [404, unknown.body]);
  assert.deepEqual((await call("POST", "/items", "ada", { name: "lamp" })).body, { type: "about:blank", status: 409, title: "Conflict", code: "item-exists" });
});

test("pages hold every item once", async () => {
  for (const name of ["a", "b", "c", "d", "e"]) await call("POST", "/items", "carola", { name });
  const names: string[] = [];
  let url = "/items?limit=2";
  for (let page = 1; ; page++) {
    const { body } = await call("GET", url, "carola");
    names.push(...body.items.map((i: { name: string }) => i.name));
    if (!body.next) { assert.equal(page, 3); break; }
    url = `/items?limit=2&after=${body.next}`;
  }
  assert.deepEqual(names, ["a", "b", "c", "d", "e"]);
});

test("invalid input is refused with a code per field", async () => {
  const errors = async (body: unknown) => {
    const r = await call("POST", "/items", "dorothea", body);
    assert.equal(r.status, 400);
    return r.body.errors;
  };
  assert.deepEqual(await errors({ name: "" }), { name: "too_small" });
  assert.deepEqual(await errors({}), { name: "invalid_type" });
  assert.deepEqual(await errors({ name: "a", ownerId: "ada" }), { input: "unrecognized_keys" });
  for (const url of ["/items?limit=0", "/items?limit=101", "/items?limit=x", "/items/not-an-id"]) assert.equal((await call("GET", url, "dorothea")).status, 400, url);
});

test("failures outside the controllers are problem details too", async () => {
  const json = { "content-type": "application/json" };
  assert.equal((await app.inject({ method: "POST", url: "/items", headers: json, payload: "{" })).statusCode, 400);
  assert.equal((await call("POST", "/items", "eleonora", { name: "x".repeat(1_100_000) })).status, 413);
  assert.equal((await call("GET", "/nowhere", "eleonora")).status, 404);
  healthy = false;
  const ready = await call("GET", "/health/ready");
  healthy = true;
  assert.deepEqual(ready.body, { type: "about:blank", status: 503, title: "Service Unavailable" });
});

test("an unknown error says nothing about itself", async () => {
  const original = deps.items.findOne;
  deps.items.findOne = async () => { throw new Error("relation \"items\" does not exist"); };
  const { status, body } = await call("GET", `/items/${crypto.randomUUID()}`, "fredericka");
  deps.items.findOne = original;
  assert.deepEqual([status, body], [500, { type: "about:blank", status: 500, title: "Internal Server Error" }]);
});

test("the rate limit counts per client address and answers 429", async () => {
  const from = (address: string) => call("GET", "/items", "gabriella-of-many", undefined, { "x-forwarded-for": address });
  const statuses = await Promise.all(Array.from({ length: 101 }, () => from("203.0.113.7").then((r) => r.status)));
  assert.equal(statuses.filter((s) => s === 200).length, 100);
  assert.equal(statuses.filter((s) => s === 429).length, 1);
  assert.equal((await from("203.0.113.8")).status, 200);
});

test("security headers are set", async () => {
  const { headers } = await call("GET", "/health/live");
  assert.equal(headers["x-content-type-options"], "nosniff");
  assert.ok(headers["content-security-policy"]);
});

test("the configuration fails early and names only the variables", () => {
  assert.throws(() => loadConfig({ PORT: "secret-value" }), (e: Error) => /PORT/.test(e.message) && !/secret-value/.test(e.message));
});

test("the process starts, answers, and ends by itself after SIGTERM", { skip: process.platform === "win32" }, async () => {
  const child = spawn(process.execPath, ["dist/src/main.js"], { env: { ...process.env, PORT: "38217" }, stdio: "inherit" });
  const ended = new Promise((resolve) => child.once("exit", (code, signal) => resolve(signal ?? code)));
  let status = 0;
  for (let i = 0; i < 100 && status !== 200; i++) {
    await sleep(100);
    status = await fetch("http://127.0.0.1:38217/health/live").then((r) => r.status, () => 0);
  }
  child.kill("SIGTERM");
  assert.equal(status, 200);
  assert.ok(["SIGTERM", 0].includes((await ended) as string | number));
});

test("closing the application closes its dependencies", async () => {
  await app.close();
  assert.equal(closed, true);
});
