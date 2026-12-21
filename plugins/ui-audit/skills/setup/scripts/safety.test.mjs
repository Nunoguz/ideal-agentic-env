// The mutation shield fails closed (ADR-0028 item 10): for each guard, the block path, the allow path, and that an
// error inside the guard blocks rather than allows.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./engine.mjs";

const { requestVerdict, assertHostAllowed, looksLikeTestHost, installShield, neverClickMatch, guardedClick, SafetyError, BLOCKED } = await load("core/safety.mjs");
const { resolveConfig } = await load("core/config.mjs");
const { createWebDriver } = await load("drivers/web.mjs");

const SAFETY = { allowHosts: ["localhost", "127.0.0.1", "staging.shop.example", "www.shop.example", "*.preview.test"], neverClick: ["İptal et"] };

// ---------- writes ----------

test("writes: every method other than GET and HEAD is aborted as blocked by the auditor", () => {
  for (const method of ["POST", "PUT", "PATCH", "DELETE", "OPTIONS", "post", "", undefined]) {
    const v = requestVerdict({ method, url: "http://localhost:3000/api" }, SAFETY);
    assert.equal(v.action, "abort", `${method} must be blocked`);
    assert.match(v.reason, new RegExp(BLOCKED));
  }
});

test("writes: GET and HEAD continue, also to other hosts (fonts, CDNs)", () => {
  for (const method of ["GET", "HEAD", "get"]) assert.equal(requestVerdict({ method, url: "http://localhost:3000/api" }, SAFETY).action, "continue");
  assert.equal(requestVerdict({ method: "GET", url: "https://fonts.example.com/a.woff2" }, SAFETY).action, "continue");
});

test("writes: the config cannot turn the write block off", () => {
  assert.throws(() => resolveConfig({ targets: { web: { baseUrl: "http://localhost" } }, screens: [{ key: "a", route: "/" }], safety: { blockWrites: false } }), /blockWrites: must be true/);
});

// ---------- hosts ----------

test("hosts: a listed local, staging or preview host is allowed", () => {
  for (const url of ["http://localhost:3000/", "http://127.0.0.1:8080/x", "https://staging.shop.example/", "https://pr-12.preview.test/"]) assert.doesNotThrow(() => assertHostAllowed(url, SAFETY), url);
  assert.equal(requestVerdict({ method: "GET", url: "http://localhost:3000/next", navigation: true }, SAFETY).action, "continue");
});

test("hosts: an unlisted host, a production-looking host (even when listed) and a non-http page are refused", () => {
  assert.throws(() => assertHostAllowed("http://staging.other.example/", SAFETY), (e) => e instanceof SafetyError && /not in safety.allowHosts/.test(e.message));
  assert.throws(() => assertHostAllowed("https://www.shop.example/", SAFETY), (e) => e instanceof SafetyError && /production/.test(e.message));
  assert.throws(() => assertHostAllowed("file:///etc/passwd", SAFETY), SafetyError);
  assert.throws(() => assertHostAllowed("not a url", SAFETY), SafetyError);
  const nav = requestVerdict({ method: "GET", url: "https://www.shop.example/", navigation: true }, SAFETY);
  assert.equal(nav.action, "abort");
  assert.equal(requestVerdict({ method: "GET", url: "https://unlisted.example/", navigation: true }, SAFETY).action, "abort");
});

test("hosts: what counts as a test host", () => {
  for (const h of ["localhost", "127.0.0.1", "10.0.2.2", "192.168.1.5", "[::1]", "app.localhost", "shop.test", "staging.example.com", "qa-eu.example.com", "dev.example.com"]) assert.ok(looksLikeTestHost(h), h);
  for (const h of ["example.com", "www.example.com", "shop.example.dev", "8.8.8.8", "staginger.example.com"]) assert.ok(!looksLikeTestHost(h), h);
});

// ---------- the shield on a browser context ----------

function fakeContext({ routeThrows = false } = {}) {
  const ctx = { handler: null, wsHandler: null };
  ctx.route = async (_pattern, handler) => {
    if (routeThrows) throw new Error("route failed");
    ctx.handler = handler;
  };
  ctx.routeWebSocket = async (_m, handler) => {
    ctx.wsHandler = handler;
  };
  return ctx;
}
function fakeRoute(request) {
  const r = { done: null, request: () => request };
  r.continue = async () => {
    r.done = "continue";
  };
  r.abort = async (code) => {
    r.done = `abort:${code}`;
  };
  return r;
}
const page = { mainFrame: () => "main" };
const req = (method, url, nav = false) => ({ method: () => method, url: () => url, isNavigationRequest: () => nav, frame: () => ({ page: () => ({ mainFrame: () => (nav ? "f" : "other") }), toString: () => "f" }) });

test("shield: a GET continues and a POST is aborted and recorded", async () => {
  const ctx = fakeContext();
  const blocked = [];
  await installShield(ctx, SAFETY, (b) => blocked.push(b));
  const get = fakeRoute(req("GET", "http://localhost:3000/api"));
  await ctx.handler(get);
  assert.equal(get.done, "continue");
  const post = fakeRoute(req("POST", "http://localhost:3000/api/orders"));
  await ctx.handler(post);
  assert.equal(post.done, "abort:blockedbyclient");
  assert.equal(blocked.length, 1);
  assert.equal(blocked[0].method, "POST");
  assert.match(blocked[0].blocked, /blocked by the auditor/);
  void page;
});

test("shield: when deciding throws, the request is aborted (fail closed)", async () => {
  const ctx = fakeContext();
  const blocked = [];
  await installShield(ctx, SAFETY, (b) => blocked.push(b));
  const broken = fakeRoute({ method: () => { throw new Error("detached"); }, url: () => "http://localhost/x", isNavigationRequest: () => false, frame: () => null });
  await ctx.handler(broken);
  assert.equal(broken.done, "abort:blockedbyclient");
  assert.match(blocked[0].blocked, /could not decide/);
});

test("shield: WebSockets are closed and recorded", async () => {
  const ctx = fakeContext();
  const blocked = [];
  await installShield(ctx, SAFETY, (b) => blocked.push(b));
  let closed = false;
  await ctx.wsHandler({ url: () => "ws://localhost:3000/live", close: () => { closed = true; } });
  assert.ok(closed);
  assert.equal(blocked[0].method, "WEBSOCKET");
});

test("shield: when it cannot be installed, the driver opens no page (fail closed)", async () => {
  let pages = 0;
  const ctx = { ...fakeContext({ routeThrows: true }), newPage: async () => { pages++; }, close: async () => {} };
  const playwright = { name: "fake", version: "0", chromium: { launch: async () => ({ newContext: async () => ctx, close: async () => {} }) } };
  const { config } = resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "a", route: "/" }] });
  const driver = createWebDriver({ root: ".", config, playwright, axe: null });
  await assert.rejects(driver.open(config.targets.web, { w: 800, h: 600, dpr: 1, theme: "light", locale: "en-US" }), /@axe-core|route failed/);
  const driverNoAxe = createWebDriver({ root: ".", config: { ...config, rules: { override: { axe: "off" } } }, playwright, axe: null });
  await assert.rejects(driverNoAxe.open(config.targets.web, { w: 800, h: 600, dpr: 1, theme: "light", locale: "en-US" }), /route failed/);
  assert.equal(pages, 0);
});

// ---------- neverClick ----------

test("neverClick: listed and built-in labels match as whole words, Turkish case included", () => {
  assert.equal(neverClickMatch("Delete account", []), "Delete");
  assert.equal(neverClickMatch("SİL", []), "Sil");
  assert.equal(neverClickMatch("  Gönder  ", []), "Gönder");
  assert.equal(neverClickMatch("Siparişi İPTAL ET", SAFETY.neverClick), "İptal et");
  assert.equal(neverClickMatch("Pay now", ["Pay"]), "Pay");
});

test("neverClick: other labels do not match", () => {
  for (const label of ["Open filters", "Deleted items", "Payment history", "Silver plan", "Next"]) assert.equal(neverClickMatch(label, SAFETY.neverClick), null, label);
});

const locator = () => {
  const l = { clicked: 0 };
  l.click = async () => {
    l.clicked++;
  };
  return l;
};

test("guardedClick: a matching control is not clicked", async () => {
  const l = locator();
  await assert.rejects(guardedClick(l, SAFETY, async () => "Delete account"), (e) => e instanceof SafetyError && /neverClick/.test(e.message));
  assert.equal(l.clicked, 0);
});

test("guardedClick: an unreadable label is not clicked (fail closed)", async () => {
  const l = locator();
  await assert.rejects(guardedClick(l, SAFETY, async () => { throw new Error("detached"); }), (e) => e instanceof SafetyError && /could not read/.test(e.message));
  await assert.rejects(guardedClick(l, SAFETY, async () => undefined), SafetyError);
  assert.equal(l.clicked, 0);
});

test("guardedClick: an allowed control is clicked", async () => {
  const l = locator();
  await guardedClick(l, SAFETY, async () => "Open filters");
  assert.equal(l.clicked, 1);
});
