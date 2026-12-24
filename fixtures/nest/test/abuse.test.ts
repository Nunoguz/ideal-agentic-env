import assert from "node:assert/strict";
import { randomUUID } from "node:crypto";
import { after, before, test } from "node:test";
import type { NestFastifyApplication } from "@nestjs/platform-fastify";
import fastify from "fastify";
import { createApp } from "../src/app.js";
import { loadConfig } from "../src/config.js";
import { memoryDeps } from "../src/memory-deps.js";
import { openApiDocument } from "../src/openapi.js";
import { findAbuse, findExtraFields, type Matrix, type Send, uncovered } from "./abuse-matrix.js";

const deps = memoryDeps();
let app: NestFastifyApplication;
before(async () => {
  app = await createApp(loadConfig({ TRUSTED_PROXY: "127.0.0.1" }), deps, false);
  await app.init();
  await app.getHttpAdapter().getInstance().ready();
});
after(() => app.close());

// Another address for every request: here the permissions are tested, not the rate limit.
let address = 0;
const send: Send = async (method, url, user, body) => {
  const r = await app.inject({
    method: method as "GET", url,
    headers: { "x-forwarded-for": `198.51.100.${(address++ % 250) + 1}`, ...(user ? { authorization: `synthetic ${user}` } : {}) },
    ...(body === undefined ? {} : { payload: body as object }),
  });
  return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
};
const newItem = () => ({ name: `item ${randomUUID()}` });

const matrix: Matrix = {
  owner: "ada",
  create: async (owner) => (await send("POST", "/items", owner, newItem())).body.id,
  read: (id) => deps.items.findOne("ada", id),
  rules: [
    { action: "GET /items", expect: [["ada", 200], ["bob", 200], [null, 401]] },
    { action: "POST /items", expect: [["ada", 201, 409], [null, 401]], body: { name: "from the matrix" } },
    { action: "GET /items/{id}", expect: [["ada", 200], ["bob", 404], [null, 401]] },
  ],
};

test("nobody gets more than the access matrix allows", async () => {
  assert.deepEqual(await findAbuse(send, matrix), []);
});

test("every endpoint is in the matrix or public on purpose", () => {
  assert.deepEqual(uncovered(openApiDocument(app).paths, matrix.rules, ["GET /health/live", "GET /health/ready"]), []);
});

test("a list holds only the caller's records, and not more than the limit", async () => {
  const mine = await matrix.create("ada");
  const theirs = (await send("GET", "/items", "bob")).body.items.map((i: { id: string }) => i.id);
  assert.ok(!theirs.includes(mine));
  assert.equal((await send("GET", "/items?limit=1000000", "ada")).status, 400);
});

test("a client cannot set the fields that belong to the server", async () => {
  const extra = { id: randomUUID(), ownerId: "bob", role: "admin" };
  assert.deepEqual(await findExtraFields(send, "POST /items", "ada", newItem, extra, async (r) => r.body), []);
});

// The proof that these tests notice something: a small service with one hole at a time.
type Hole = "none" | "read" | "change" | "admin" | "anonymous" | "changes-then-refuses" | "extra-field";
function orders(hole: Hole) {
  const service = fastify();
  const rows = new Map<string, Record<string, unknown>>();
  const user = (r: { headers: Record<string, unknown> }) => (r.headers.user as string | undefined) ?? null;
  const add = (ownerId: string, body: object) => {
    const id = randomUUID();
    rows.set(id, { ...body, id, ownerId, ...(hole === "extra-field" ? body : {}) });
    return rows.get(id)!;
  };
  service.addHook("onRequest", async (request, reply) => {
    if (!user(request) && hole !== "anonymous") return reply.code(401).send();
  });
  service.post("/orders", (request, reply) => {
    const { note } = request.body as { note: string };
    return reply.code(201).send(add(user(request)!, hole === "extra-field" ? (request.body as object) : { note }));
  });
  service.get<{ Params: { id: string } }>("/orders/:id", (request, reply) => {
    const row = rows.get(request.params.id);
    return row && (row.ownerId === user(request) || hole === "read" || (hole === "anonymous" && !user(request))) ? row : reply.code(404).send();
  });
  service.patch<{ Params: { id: string } }>("/orders/:id", (request, reply) => {
    const row = rows.get(request.params.id);
    const own = row?.ownerId === user(request);
    if (row && (own || hole === "change" || hole === "changes-then-refuses")) row.note = (request.body as { note: string }).note;
    return row && (own || hole === "change") ? row : reply.code(404).send();
  });
  service.get("/admin/orders", (request, reply) => (user(request) === "root" || hole === "admin" ? { count: rows.size } : reply.code(403).send()));
  const call: Send = async (method, url, who, body) => {
    const r = await service.inject({ method: method as "GET", url, headers: who ? { user: who } : {}, ...(body === undefined ? {} : { payload: body as object }) });
    return { status: r.statusCode, body: r.body ? JSON.parse(r.body) : null };
  };
  const plan: Matrix = {
    owner: "ada",
    create: async (owner) => String(add(owner, { note: "own" }).id),
    read: async (id) => rows.get(id),
    rules: [
      { action: "GET /orders/{id}", expect: [["ada", 200], ["bob", 404], [null, 401]] },
      { action: "PATCH /orders/{id}", expect: [["ada", 200], ["bob", 404], [null, 401]], body: { note: "changed" } },
      { action: "GET /admin/orders", expect: [["root", 200], ["ada", 403], [null, 401]] },
    ],
  };
  return { call, plan };
}

const HOLES: [Hole, string[]][] = [
  ["none", []],
  ["read", ["GET /orders/{id} as bob: 200 instead of 404"]],
  ["change", ["PATCH /orders/{id} as bob: 200 instead of 404", "PATCH /orders/{id} as bob: the record changed"]],
  ["changes-then-refuses", ["PATCH /orders/{id} as bob: the record changed"]],
  ["admin", ["GET /admin/orders as ada: 200 instead of 403"]],
  ["anonymous", ["GET /orders/{id} as nobody: 200 instead of 401", "PATCH /orders/{id} as nobody: 404 instead of 401", "GET /admin/orders as nobody: 403 instead of 401"]],
];
for (const [hole, expected] of HOLES)
  test(`the matrix finds a planted hole: ${hole}`, async () => {
    const { call, plan } = orders(hole);
    assert.deepEqual(await findAbuse(call, plan), expected);
  });

test("a planted mass assignment and a forgotten endpoint are found", async () => {
  const extra = { ownerId: "bob", paid: true };
  const run = (hole: Hole) => findExtraFields(orders(hole).call, "POST /orders", "ada", () => ({ note: "n" }), extra, async (r) => r.body);
  assert.deepEqual(await run("none"), []);
  assert.deepEqual(await run("extra-field"), ['POST /orders: a client can set "ownerId"', 'POST /orders: a client can set "paid"']);
  assert.deepEqual(uncovered({ "/orders/{id}": { get: {}, delete: {}, parameters: [] } }, orders("none").plan.rules), ["DELETE /orders/{id}"]);
});
