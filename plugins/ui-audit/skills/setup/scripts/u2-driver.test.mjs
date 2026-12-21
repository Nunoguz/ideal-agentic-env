// U2 in the web driver and the shield, with a fake Playwright: sign-in sessions (git-ignored or refused), read-only
// POSTs, the replay route (answers from the fixture, missing requests aborted, never the network), record mode's HAR
// capture, safety.mask in screenshots and in the Snapshot, and aiExcludeScreens.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "./engine.mjs";

const { sessionPath, authOptions, login } = await load("core/auth.mjs");
const { requestVerdict, readOnlyPost, postBodyReads, installShield, SafetyError } = await load("core/safety.mjs");
const { resolveConfig, ConfigError } = await load("core/config.mjs");
const { createWebDriver } = await load("drivers/web.mjs");
const { ANONYMIZED_MARK } = await load("core/privacy.mjs");
const { runAudit } = await load("core/run.mjs");

const project = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-u2-"));
const base = (extra = {}) => ({ targets: { web: { baseUrl: "http://localhost:3000", ...extra.web } }, screens: [{ key: "home", route: "/" }, { key: "account", route: "/account" }], ...extra.top });

// ---------- sign-in sessions ----------

test("session files: a path git would commit is refused (fail closed)", () => {
  const root = project();
  assert.throws(() => sessionPath(root, "../elsewhere/state.json", { gitCheck: () => true }), (e) => e instanceof SafetyError && /outside the project/.test(e.message));
  assert.throws(() => sessionPath(root, "state.json", { gitCheck: () => true }), (e) => e instanceof SafetyError && /git-ignored/.test(e.message));
  assert.throws(() => sessionPath(root, "ui-audit/auth/state.json", { gitCheck: () => false }), (e) => e instanceof SafetyError && /git does not ignore/.test(e.message));
});

test("session files: an ignored path under ui-audit/auth/ or *.storage-state.json is accepted", () => {
  const root = project();
  assert.equal(sessionPath(root, "ui-audit/auth/state.json", { gitCheck: () => true }), join(root, "ui-audit/auth/state.json"));
  assert.ok(sessionPath(root, "e2e/admin.storage-state.json", { gitCheck: () => null }).endsWith("admin.storage-state.json"));
});

test("session files: the real git check with the shipped ui-audit/.gitignore", async () => {
  const { spawnSync } = await import("node:child_process");
  const root = project();
  if (spawnSync("git", ["init", "-q"], { cwd: root }).status !== 0) return;
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/.gitignore"), "out/\nauth/\n*.storage-state.json\n");
  assert.ok(sessionPath(root, "ui-audit/auth/state.storage-state.json"));
  writeFileSync(join(root, "ui-audit/.gitignore"), "out/\n");
  assert.throws(() => sessionPath(root, "ui-audit/auth/state.json"), /git does not ignore/);
});

test("auth: a missing storage state asks for login; none needs nothing", () => {
  const root = project();
  assert.throws(() => authOptions(root, { mode: "storage-state" }, { gitCheck: () => true }), (e) => e instanceof ConfigError && /cli.mjs login/.test(e.message));
  assert.deepEqual(authOptions(root, undefined), { mode: "none" });
  assert.equal(authOptions(root, { mode: "profile" }, { gitCheck: () => true }).mode, "profile");
});

test("login: a person signs in in a visible browser; the session is saved to the ignored path", async () => {
  const root = project();
  const calls = [];
  const context = { newPage: async () => ({ goto: async (u) => calls.push(`goto ${u}`) }), storageState: async ({ path }) => calls.push(`save ${path}`) };
  const playwright = { chromium: { launch: async (o) => (calls.push(`launch headless=${o.headless}`), { newContext: async () => context, close: async () => calls.push("close") }) } };
  const { config } = resolveConfig(base({ web: { auth: { mode: "storage-state", storageState: "ui-audit/auth/admin.storage-state.json", loginRoute: "/login" } } }), {});
  const { spawnSync } = await import("node:child_process");
  spawnSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/.gitignore"), "auth/\n");
  const r = await login({ root, config, playwright, waitForPerson: async () => calls.push("person done"), assertHost: () => {} });
  assert.deepEqual(calls, ["launch headless=false", "goto http://localhost:3000/login", "person done", `save ${join(root, "ui-audit/auth/admin.storage-state.json")}`, "close"]);
  assert.equal(r.path, "ui-audit/auth/admin.storage-state.json");
  await assert.rejects(login({ root, config, playwright, waitForPerson: async () => {}, assertHost: () => { throw new SafetyError("production"); } }), SafetyError);
});

// ---------- read-only POSTs ----------

const RO = { allowHosts: ["localhost"], readOnlyPosts: ["**/graphql", "**/api/search"] };

test("read-only POSTs: a listed endpoint with a query or a search body continues", () => {
  assert.equal(requestVerdict({ method: "POST", url: "http://localhost:3000/graphql", postData: '{"query":"query Me { me { name } }"}' }, RO).action, "continue");
  assert.equal(requestVerdict({ method: "POST", url: "http://localhost:3000/graphql", postData: '[{"query":"{ a }"},{"query":"{ b }"}]' }, RO).action, "continue");
  assert.equal(requestVerdict({ method: "POST", url: "http://localhost:3000/api/search", postData: '{"q":"shoes"}' }, RO).action, "continue");
  assert.ok(postBodyReads('{"query":"{ items(filter: \\"mutation\\") { id } }"}'), "a string that says mutation is not an operation");
});

test("read-only POSTs: mutations, persisted queries, unlisted URLs, navigations and catch-all globs are blocked", () => {
  for (const body of ['{"query":"mutation Pay { pay }"}', '{"query":"subscription { s }"}', '[{"query":"{ a }"},{"query":"mutation { b }"}]', '{"operationName":"Me","extensions":{"persistedQuery":{}}}', "mutation { x }"]) {
    assert.equal(requestVerdict({ method: "POST", url: "http://localhost:3000/graphql", postData: body }, RO).action, "abort", body);
  }
  assert.equal(requestVerdict({ method: "POST", url: "http://localhost:3000/api/orders", postData: "{}" }, RO).action, "abort");
  assert.equal(requestVerdict({ method: "PUT", url: "http://localhost:3000/graphql", postData: '{"query":"{ a }"}' }, RO).action, "abort");
  assert.equal(requestVerdict({ method: "POST", url: "http://localhost:3000/graphql", postData: '{"query":"{ a }"}', navigation: true }, RO).action, "abort");
  assert.equal(readOnlyPost("http://localhost:3000/anything", "{}", { readOnlyPosts: ["**", "**/*"] }), false);
  assert.throws(() => resolveConfig(base({ top: { safety: { readOnlyPosts: ["**/*"] } } }), {}), /too broad/);
});

test("read-only POSTs: the shield reads the body from the request", async () => {
  const ctx = { route: async (_p, h) => (ctx.handler = h) };
  await installShield(ctx, RO, () => {});
  const r = { done: null, request: () => ({ method: () => "POST", url: () => "http://localhost:3000/graphql", postData: () => '{"query":"{ me { id } }"}', isNavigationRequest: () => false, frame: () => null }), continue: async () => (r.done = "continue"), abort: async () => (r.done = "abort") };
  await ctx.handler(r);
  assert.equal(r.done, "continue");
});

// ---------- the driver ----------

/** A fake Playwright whose context records routes, options and screenshots. */
function fakePlaywright() {
  const seen = { routes: [], contexts: [], screenshots: [], evaluate: [], persistent: [] };
  const makeContext = (options) => {
    const page = {
      on: () => {},
      goto: async () => ({ status: () => 200 }),
      url: () => "http://localhost:3000/",
      waitForLoadState: async () => {},
      evaluate: async (_fn, arg) => {
        seen.evaluate.push(arg);
        return arg?.maxNodes ? { viewport: { w: 800, h: 600, dpr: 1 }, nodes: [], scroll: { pageHeight: 600, scrollWidth: 800, overflowX: false }, modalOpen: false, primary: null } : {};
      },
      screenshot: async (o) => seen.screenshots.push(o),
      locator: (sel) => ({ sel }),
      clock: { setFixedTime: async () => {} },
    };
    const ctx = { options, route: async (pattern, handler) => seen.routes.push({ pattern, handler }), routeWebSocket: async () => {}, newPage: async () => page, pages: () => [], close: async () => {} };
    seen.contexts.push(ctx);
    return ctx;
  };
  const chromium = {
    launch: async () => ({ newContext: async (o) => makeContext(o), close: async () => {} }),
    launchPersistentContext: async (dir, o) => (seen.persistent.push(dir), makeContext(o)),
  };
  return { seen, playwright: { name: "fake", version: "0", chromium } };
}
const COMBO = { id: "web-800x600-light", w: 800, h: 600, dpr: 1, theme: "light", locale: "en-US" };
const FIXTURE = { log: { comment: ANONYMIZED_MARK, entries: [{ request: { method: "GET", url: "http://localhost:3000/api/me", headers: [] }, response: { status: 200, headers: [], content: { mimeType: "application/json", text: '{"name":"Abc"}' } } }] } };
const route = (method, url, postData = null) => {
  const r = { done: null, fulfilled: null, request: () => ({ method: () => method, url: () => url, postData: () => postData }) };
  r.fulfill = async (o) => ((r.done = "fulfill"), (r.fulfilled = o));
  r.abort = async () => (r.done = "abort");
  r.continue = async () => (r.done = "continue");
  return r;
};

test("replay: the route registered after the shield answers from the fixture and aborts what is missing", async () => {
  const { seen, playwright } = fakePlaywright();
  const { config } = resolveConfig(base({ top: { rules: { override: { axe: "off" } } } }), {});
  const driver = createWebDriver({ root: project(), config, playwright, axe: null, mode: "replay", fixture: FIXTURE });
  await driver.open(config.targets.web, COMBO);
  assert.equal(seen.routes.length, 2, "shield, then replay");
  const replay = seen.routes[1];
  assert.equal(typeof replay.pattern, "function");
  assert.ok(replay.pattern(new URL("http://localhost:3000/api/me")));
  assert.ok(!replay.pattern(new URL("http://localhost:3000/main.js")), "the app itself is not replayed");
  const hit = route("GET", "http://localhost:3000/api/me");
  await replay.handler(hit);
  assert.equal(hit.done, "fulfill");
  assert.equal(hit.fulfilled.body.toString(), '{"name":"Abc"}');
  const miss = route("GET", "http://localhost:3000/api/orders");
  await replay.handler(miss);
  assert.equal(miss.done, "abort", "a missing request never goes to the network");
  const write = route("POST", "http://localhost:3000/api/orders", "{}");
  await replay.handler(write);
  assert.equal(write.done, "abort");
  assert.deepEqual(driver.takeMissing().map((m) => `${m.method} ${new URL(m.url).pathname}`), ["GET /api/orders"], "a write is not missing");
  assert.match(driver.blocked().at(-1).blocked, /blocked by the auditor: POST/, "a write is blocked as it is live");
  assert.deepEqual(driver.takeMissing(), []);
  const broken = { done: null, request: () => ({ method: () => { throw new Error("gone"); }, url: () => "?", postData: () => null }), abort: async () => (broken.done = "abort"), fulfill: async () => (broken.done = "fulfill") };
  await replay.handler(broken);
  assert.equal(broken.done, "abort", "an error aborts (fail closed)");
});

test("replay: an unknown edge case and a replay without a fixture are refused", async () => {
  const { playwright } = fakePlaywright();
  const { config } = resolveConfig(base({ top: { rules: { override: { axe: "off" } } } }), {});
  assert.throws(() => createWebDriver({ root: project(), config, playwright, axe: null, mode: "replay" }), /needs a fixture/);
  const driver = createWebDriver({ root: project(), config, playwright, axe: null, mode: "replay", fixture: FIXTURE });
  await assert.rejects(driver.open(config.targets.web, { ...COMBO, edge: "explode" }), /unknown edge case/);
});

test("record mode captures a HAR per combination; live mode does not; a profile uses a persistent context", async () => {
  const { seen, playwright } = fakePlaywright();
  const { config } = resolveConfig(base({ top: { rules: { override: { axe: "off" } } } }), {});
  const rec = createWebDriver({ root: project(), config, playwright, axe: null, mode: "record", recordHarDir: "/tmp/raw" });
  await rec.open(config.targets.web, COMBO);
  assert.deepEqual(seen.contexts[0].options.recordHar, { path: join("/tmp/raw", "web-800x600-light.har"), content: "embed", mode: "minimal" });
  const live = createWebDriver({ root: project(), config, playwright, axe: null });
  await live.open(config.targets.web, COMBO);
  assert.equal(seen.contexts[1].options.recordHar, undefined);
  const { config: prof } = resolveConfig(base({ web: { auth: { mode: "profile" } }, top: { rules: { override: { axe: "off" } } } }), {});
  const root = project();
  const p = createWebDriver({ root, config: prof, playwright, axe: null, authCheck: () => true });
  await p.open(prof.targets.web, COMBO);
  assert.deepEqual(seen.persistent, [join(root, "ui-audit/auth/profile")]);
  const unignored = createWebDriver({ root, config: prof, playwright, axe: null, authCheck: () => false });
  await assert.rejects(unignored.open(prof.targets.web, COMBO), SafetyError);
});

test("safety.mask: masked in both screenshots and passed to the in-page collector", async () => {
  const { seen, playwright } = fakePlaywright();
  const { config } = resolveConfig(base({ top: { rules: { override: { axe: "off" } }, safety: { mask: ["[data-pii]", ".card-number"] } } }), {});
  const driver = createWebDriver({ root: project(), config, playwright, axe: null });
  await driver.open(config.targets.web, COMBO);
  await driver.navigate({ key: "home", route: "/" });
  await driver.snapshot();
  assert.equal(seen.screenshots.length, 2);
  for (const s of seen.screenshots) assert.deepEqual(s.mask.map((l) => l.sel), ["[data-pii]", ".card-number"]);
  assert.deepEqual(seen.evaluate.find((a) => a?.maxNodes).mask, ["[data-pii]", ".card-number"]);
});

test("aiExcludeScreens: listed screens are flagged in their Snapshot and results; an unknown key is a config error", async () => {
  assert.throws(() => resolveConfig(base({ top: { safety: { aiExcludeScreens: ["acount"] } } }), {}), (e) => e instanceof ConfigError && /aiExcludeScreens/.test(e.message));
  const { config } = resolveConfig(base({ top: { safety: { aiExcludeScreens: ["account"] } } }), {});
  const snaps = [];
  let screen;
  const driver = {
    open: async () => {},
    navigate: async (s) => (screen = s),
    settle: async () => {},
    snapshot: async () => ({ nodes: [], screenshot: { full: "a.png", firstScreen: "" } }),
    runA11yEngine: async () => [],
    close: async () => {},
  };
  const root = project();
  const { results } = await runAudit({ root, config, driver: { ...driver, snapshot: async () => (snaps.push(screen.key), driver.snapshot()) }, now: "2026-12-16" });
  assert.deepEqual(results.aiExcludedScreens, ["account"]);
  const { readFileSync } = await import("node:fs");
  const snap = (k) => JSON.parse(readFileSync(join(root, "ui-audit/out/snapshots", `${k}--web-1440x900-light.json`), "utf8"));
  assert.equal(snap("account").aiExcluded, true);
  assert.equal(snap("home").aiExcluded, false);
});
