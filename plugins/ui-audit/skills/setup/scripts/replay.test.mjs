// Replay: fixture loading (fail closed), routeFromHAR-style matching, missing requests and edge-case injection.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "./engine.mjs";

const { globToRegExp, urlMatches, loadFixture, createReplayRouter, resolveEdge, loadEdgeCases, EDGE_CASES } = await load("core/replay.mjs");
const { anonymizeHar, ANONYMIZED_MARK } = await load("core/privacy.mjs");
const { ConfigError } = await load("core/config.mjs");
const { SafetyError } = await load("core/safety.mjs");

const answer = (v, status = 200) => ({ status, headers: [{ name: "content-type", value: "application/json" }], content: { mimeType: "application/json", text: JSON.stringify(v) } });
const e = (method, url, v, post = null, status = 200) => ({ request: { method, url, headers: [], ...(post ? { postData: { mimeType: "application/json", text: post } } : {}) }, response: answer(v, status) });
const FIXTURE = {
  log: {
    comment: ANONYMIZED_MARK,
    entries: [
      e("GET", "http://localhost:3000/api/orders", { items: [{ id: "ord_1001", title: "Blue shirt", total: 49.9, count: 2 }] }),
      e("GET", "http://localhost:3000/api/orders/ord_1001", { id: "ord_1001", title: "Blue shirt" }),
      e("POST", "http://localhost:3000/graphql", { data: { me: { name: "A" } } }, '{"query":"{ me { name } }","variables":{"a":1,"b":2}}'),
      e("POST", "http://localhost:3000/graphql", { data: { cart: [] } }, '{"query":"{ cart { id } }"}'),
    ],
  },
};
const dir = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-replay-"));
const write = (obj) => {
  const f = join(dir(), "app.har");
  writeFileSync(f, typeof obj === "string" ? obj : JSON.stringify(obj));
  return f;
};
const body = (d) => JSON.parse(d.answer.body.toString("utf8"));

test("globs: ** spans slashes, * does not, everything else is literal", () => {
  assert.ok(urlMatches("http://localhost:3000/api/orders?x=1", ["**/api/**"]));
  assert.ok(urlMatches("http://localhost:3000/graphql", ["**/graphql"]));
  assert.ok(!urlMatches("http://localhost:3000/graphql/x", ["**/graphql"]));
  assert.ok(!urlMatches("http://localhost:3000/apix/orders", ["**/api/**"]));
  assert.ok(globToRegExp("**/a.b").test("x/a.b") && !globToRegExp("**/a.b").test("x/aXb"));
});

test("fixture: only an anonymized, secret-free HAR written by record is replayed (fail closed)", () => {
  assert.throws(() => loadFixture(join(dir(), "none.har")), (err) => err instanceof ConfigError && /record one/.test(err.message));
  assert.throws(() => loadFixture(write("{nope")), (err) => err instanceof ConfigError && /refresh the fixture/.test(err.message));
  assert.throws(() => loadFixture(write({ log: { entries: [] } })), (err) => err instanceof ConfigError && /not written by cli.mjs record/.test(err.message));
  const leaky = structuredClone(FIXTURE);
  leaky.log.entries[0].response.content.text = JSON.stringify({ t: ["gh", "p_", "Z".repeat(36)].join("") });
  assert.throws(() => loadFixture(write(leaky)), SafetyError);
  assert.equal(loadFixture(write(FIXTURE)).log.entries.length, 4);
  assert.doesNotThrow(() => loadFixture(write(anonymizeHar({ log: { entries: [e("GET", "http://localhost:3000/api/x", { ok: 1 })] } }))));
});

test("matching: URL and method strictly; a POST body strictly or as the same JSON; nothing else is answered", () => {
  const r = createReplayRouter(FIXTURE);
  assert.equal(body(r.decide({ method: "GET", url: "http://localhost:3000/api/orders" })).items.length, 1);
  assert.equal(body(r.decide({ method: "GET", url: "http://localhost:3000/api/orders#top" })).items.length, 1);
  assert.equal(r.decide({ method: "GET", url: "http://localhost:3000/api/orders?page=2" }).action, "missing");
  assert.equal(r.decide({ method: "DELETE", url: "http://localhost:3000/api/orders" }).action, "missing");
  // Read-only POSTs: a GraphQL query is answered by its body; key order does not matter.
  assert.deepEqual(body(r.decide({ method: "POST", url: "http://localhost:3000/graphql", postData: '{"variables":{"b":2,"a":1},"query":"{ me { name } }"}' })), { data: { me: { name: "A" } } });
  assert.deepEqual(body(r.decide({ method: "POST", url: "http://localhost:3000/graphql", postData: '{"query":"{ cart { id } }"}' })), { data: { cart: [] } });
  assert.equal(r.decide({ method: "POST", url: "http://localhost:3000/graphql", postData: '{"query":"mutation { pay }"}' }).action, "missing");
  assert.equal(r.decide({ method: "POST", url: "http://localhost:3000/graphql" }).action, "missing");
});

test("edge cases: long text, long ids, empty and long lists, big numbers, API error, slow", () => {
  const get = (edge, url = "http://localhost:3000/api/orders") => createReplayRouter(FIXTURE, { edge: resolveEdge(edge) }).decide({ method: "GET", url });
  const longText = body(get("long-text")).items[0];
  assert.ok(longText.title.length >= 200 && longText.title.startsWith("Blue shirt"));
  assert.equal(longText.id, "ord_1001", "ids are not text");
  const longId = body(get("long-id")).items[0];
  assert.ok(longId.id.length >= 64 && !/\s/.test(longId.id));
  assert.deepEqual(body(get("empty-list")).items, []);
  const longList = body(get("long-list")).items;
  assert.equal(longList.length, 120);
  assert.equal(new Set(longList.map((i) => i.id)).size, 120, "repeated items get unique ids");
  const big = body(get("big-numbers")).items[0];
  assert.ok(big.total > 1e7 && big.count > 1e12);
  const err = get("api-error");
  assert.equal(err.answer.status, 500);
  assert.equal(get("slow").answer.delayMs, 4000);
  assert.deepEqual(EDGE_CASES, ["long-text", "long-id", "empty-list", "long-list", "big-numbers", "api-error", "slow"]);
});

test("edge cases: a detail request built from a mutated id still finds its recorded answer", () => {
  for (const edge of ["long-id", "long-list"]) {
    const r = createReplayRouter(FIXTURE, { edge: resolveEdge(edge) });
    const items = body(r.decide({ method: "GET", url: "http://localhost:3000/api/orders" })).items;
    const id = items[items.length - 1].id;
    assert.notEqual(id, "ord_1001");
    const d = r.decide({ method: "GET", url: `http://localhost:3000/api/orders/${encodeURIComponent(id)}` });
    assert.equal(d.action, "fulfill", edge);
  }
});

test("edge cases: a scoped case changes only its URLs; unknown names and bad files are config errors", () => {
  const f = join(dir(), "edge.json");
  writeFileSync(f, JSON.stringify({ cases: [{ name: "orders-empty", use: "empty-list", urls: ["**/api/orders"] }, { name: "very-slow", use: "slow", delayMs: 9000 }] }));
  const cases = loadEdgeCases(f);
  const r = createReplayRouter(FIXTURE, { edge: resolveEdge("orders-empty", cases) });
  assert.deepEqual(body(r.decide({ method: "GET", url: "http://localhost:3000/api/orders" })).items, []);
  assert.equal(body(r.decide({ method: "GET", url: "http://localhost:3000/api/orders/ord_1001" })).id, "ord_1001");
  assert.equal(resolveEdge("very-slow", cases).delayMs, 9000);
  assert.throws(() => resolveEdge("nope", cases), ConfigError);
  writeFileSync(f, JSON.stringify({ cases: [{ name: "x", use: "explode" }] }));
  assert.throws(() => loadEdgeCases(f), /use must be one of/);
  assert.throws(() => loadEdgeCases(join(dir(), "missing.json")), /not found/);
  assert.deepEqual(loadEdgeCases(null), []);
});
