// Steps of web screens (coverage plan X5) without a browser: what a configuration may say, the order of actions, the
// neverClick check on every control, the proof that a screen was reached, the auditor's own answers to writes, and the
// driver's fresh session around a screen with steps. browser-fixtures.mjs runs the same in real browsers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, join } from "node:path";
import { load } from "./engine.mjs";

const { resolveConfig, ConfigError, webScreens, androidScreens, iosScreens } = await load("core/config.mjs");
const { answerFor, runWebSteps, StepError, labelOf } = await load("core/steps.mjs");
const { installShield, SafetyError } = await load("core/safety.mjs");
const { createWebDriver } = await load("drivers/web.mjs");
const { createDeviceBrowserDriver } = await load("drivers/device-browser.mjs");
const { runAudit, EXIT } = await load("core/run.mjs");

const project = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-steps-"));
const cfg = (screen, extra = {}) => resolveConfig(JSON.parse(JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" }, ...extra.targets }, screens: [{ key: "pay", route: "/checkout", ...screen }], rules: { override: { axe: "off" } }, ...extra.top })), extra.env ?? {});
const refused = (screen, re, extra) => assert.throws(() => cfg(screen, extra), (e) => e instanceof ConfigError && re.test(e.message), JSON.stringify(screen));
const NEXT = [{ fill: "#name", value: "Ada" }, { click: "text=Next" }, { waitFor: "text=Payment" }];

// ---------- configuration ----------

test("config: a wizard's step is a web screen, and only a web screen", () => {
  const { config } = cfg({ steps: NEXT, answers: [{ url: "**/api/checkout/address", status: 201, body: { id: 1 } }] }, { targets: { android: { package: "com.x" }, ios: { bundleId: "com.x" } } });
  assert.equal(webScreens(config).length, 1);
  assert.equal(androidScreens(config).length, 0, "web steps do not make it a native screen");
  assert.equal(iosScreens(config).length, 0);
});

test("config: native steps next to a route keep working, and need a native target", () => {
  const { config } = cfg({ steps: [{ tap: "text:Next" }] }, { targets: { android: { package: "com.x" } } });
  assert.equal(androidScreens(config).length, 1);
  refused({ steps: [{ tap: "text:Next" }] }, /tap or back are for native apps/);
});

test("config: steps that could audit the wrong screen, or do nothing, are refused", () => {
  refused({ steps: [{ click: "text=Next" }] }, /must end with .*waitFor/);
  refused({ steps: [{ waitFor: "h1" }, { click: "text=Next" }] }, /must end with .*waitFor/);
  refused({ steps: [{ click: "text=Next" }, { tap: "text:Next" }, { waitFor: "h1" }] }, /mix web actions/);
  refused({ route: undefined, deepLink: "x://y", steps: NEXT }, /web steps start from a page/);
  refused({ steps: [{ click: "a", fill: "b", value: "c" }, { waitFor: "h1" }] }, /one action per step/);
  refused({ steps: [{ fill: "#name" }, { waitFor: "h1" }] }, /fill needs a value/);
  refused({ steps: [{ click: "a", value: "c" }, { waitFor: "h1" }] }, /value belongs to fill or select/);
  refused({ steps: [{}, { waitFor: "h1" }] }, /give an action/);
  refused({ steps: [{ press: "Enter" }, { waitFor: "h1" }] }, /unknown key press/);
  refused({ steps: NEXT, answers: [{ url: "**/*" }] }, /too broad/);
  refused({ steps: NEXT, answers: [{ url: "**/api/a", method: "GET" }] }, /must be one of "POST"/);
});

test("a variable that a selected screen's steps need must be set", async () => {
  const { config, missing } = cfg({ steps: [{ fill: "#name", value: "${WIZARD_NAME}" }, { waitFor: "h1" }] });
  const driver = { open: () => assert.fail("nothing is opened"), close: async () => {} };
  await assert.rejects(runAudit({ root: project(), config, missing, driver }), (e) => e instanceof ConfigError && /WIZARD_NAME/.test(e.message));
});

// ---------- running the steps ----------

/** A fake page: `see` is the set of selectors on it, `labels` the control labels, `on` what a click does. */
function fakePage({ see = [], labels = {}, on = {} } = {}) {
  const log = [];
  const shown = new Set(see);
  const page = {
    log,
    shown,
    locator: (sel) => ({
      first: () => ({
        isVisible: async () => shown.has(sel),
        waitFor: async () => {
          if (!shown.has(sel)) throw new Error("timeout");
          log.push(`see ${sel}`);
        },
        evaluate: async () => labels[sel] ?? sel,
        click: async () => (log.push(`click ${sel}`), on[sel]?.(shown)),
        check: async () => log.push(`check ${sel}`),
        fill: async (v) => log.push(`fill ${sel}=${v}`),
        selectOption: async (v) => log.push(`select ${sel}=${v}`),
      }),
    }),
    waitForTimeout: async (ms) => log.push(`wait ${ms}`),
  };
  return page;
}

test("steps run in order; the page settles after a click and the host is checked after every step", async () => {
  const page = fakePage({ see: ["#name", "#country", "#terms", "text=Next"], on: { "text=Next": (s) => s.add("text=Payment") } });
  let hosts = 0;
  let settled = 0;
  let last = 0;
  const steps = [{ fill: "#name", value: "Ada" }, { select: "#country", value: "nl" }, { check: "#terms" }, { click: "text=Next", waitMs: 50 }, { waitFor: "text=Payment" }];
  await runWebSteps(page, steps, { safety: {}, settle: async () => settled++, afterStep: () => hosts++, onLastClick: () => last++ });
  assert.deepEqual(page.log.filter((l) => !l.startsWith("see")), ["fill #name=Ada", "select #country=nl", "check #terms", "click text=Next", "wait 50"]);
  assert.deepEqual([settled, hosts, last], [1, 5, 1]);
});

test("a step that leaves the allowed hosts stops the run", async () => {
  const page = fakePage({ see: ["a"], on: { a: (s) => s.add("h1") } });
  await assert.rejects(runWebSteps(page, [{ click: "a" }, { waitFor: "h1" }], { safety: {}, afterStep: () => { throw new SafetyError("not in allowHosts"); } }), SafetyError);
});

test("neverClick holds for a click and for a box to tick; a control without any label is not touched", async () => {
  const see = ["#a", "#b", "#c"];
  const labels = { "#a": "Pay now", "#b": "Delete my account", "#c": "  " };
  for (const step of [{ click: "#a" }, { check: "#b" }, { click: "#c" }]) {
    const page = fakePage({ see, labels });
    await assert.rejects(runWebSteps(page, [step, { waitFor: "h1" }], { safety: {} }), SafetyError, JSON.stringify(step));
    assert.ok(!page.log.some((l) => /^(click|check)/.test(l)), "nothing was clicked");
  }
  await assert.rejects(labelOf({ evaluate: async () => "" }), /no text, accessible name or title/);
});

test("a screen that was not reached is an error that names the step and the blocked write", async () => {
  const see = ["text=Next"];
  const writes = [];
  const page = fakePage({ see, on: { "text=Next": () => writes.push({ method: "POST", url: "http://localhost:3000/api/checkout/address" }) } });
  await assert.rejects(runWebSteps(page, [{ click: "text=Next" }, { waitFor: "text=Payment" }], { safety: {}, writes: () => writes }), (e) => e instanceof StepError && e.step === 2 && /steps\[1\].*did not appear.*blocked POST .*checkout\/address.*answers/.test(e.message));
  await assert.rejects(runWebSteps(fakePage({}), [{ click: "text=Gone" }, { waitFor: "h1" }], { safety: {} }), (e) => e instanceof StepError && /matched nothing/.test(e.message));
});

test("a proof that was already on the page before the click proves nothing", async () => {
  const page = fakePage({ see: ["text=Next", "h1"] });
  await assert.rejects(runWebSteps(page, [{ click: "text=Next" }, { waitFor: "h1" }], { safety: {} }), (e) => e instanceof StepError && /before the click/.test(e.message));
  assert.ok(!page.log.includes("click text=Next"));
});

// ---------- answers ----------

const ANSWERS = [{ url: "**/api/checkout/address", status: 201, body: { id: 7 } }, { url: "**/api/draft", method: "PUT" }];

test("answers: only a listed write is answered; reads and page loads never are", () => {
  const url = "http://localhost:3000/api/checkout/address";
  assert.deepEqual(answerFor({ method: "POST", url }, ANSWERS), { status: 201, body: '{"id":7}', contentType: "application/json" });
  assert.equal(answerFor({ method: "PUT", url: "http://localhost:3000/api/draft" }, ANSWERS).status, 200);
  assert.equal(answerFor({ method: "PUT", url }, ANSWERS), null, "another method");
  assert.equal(answerFor({ method: "GET", url }, ANSWERS), null);
  assert.equal(answerFor({ method: "POST", url, navigation: true }, ANSWERS), null);
  assert.equal(answerFor({ method: "POST", url: "http://localhost:3000/api/pay" }, ANSWERS), null);
  assert.equal(answerFor({ method: "POST", url }, undefined), null);
});

const route = (method, url, navigation = false) => {
  const r = { done: [], request: () => ({ method: () => method, url: () => url, postData: () => "{}", isNavigationRequest: () => navigation, frame: () => ({ page: () => ({ mainFrame: () => null }) }) }) };
  r.fulfill = async (o) => r.done.push(["fulfill", o.status]);
  r.abort = async () => r.done.push(["abort"]);
  r.continue = async () => r.done.push(["continue"]);
  return r;
};

test("shield: an answered write is fulfilled by the auditor and reported; it never continues to the network", async () => {
  const seen = [];
  const ctx = { route: async (_p, h) => (ctx.handler = h) };
  await installShield(ctx, { allowHosts: ["localhost"] }, (b) => seen.push(b), (req) => answerFor(req, ANSWERS));
  const saved = route("POST", "http://localhost:3000/api/checkout/address");
  await ctx.handler(saved);
  assert.deepEqual(saved.done, [["fulfill", 201]]);
  assert.equal(seen[0].answered, 201);
  assert.match(seen[0].blocked, /answered by the auditor/);
  for (const r of [route("POST", "http://localhost:3000/api/pay"), route("POST", "http://localhost:3000/api/checkout/address", true)]) {
    await ctx.handler(r);
    assert.deepEqual(r.done, [["abort"]]);
  }
  const broken = { route: async (_p, h) => (broken.handler = h) };
  await installShield(broken, {}, () => {}, () => { throw new Error("no"); });
  const r = route("POST", "http://localhost:3000/api/checkout/address");
  await broken.handler(r);
  assert.deepEqual(r.done, [["abort"]], "an error while answering aborts (fail closed)");
});

// ---------- the driver ----------

function fakePlaywright(page) {
  const contexts = [];
  const make = (options) => {
    const p = { on: () => {}, goto: async () => ({ status: () => 200 }), url: () => "http://localhost:3000/checkout", waitForLoadState: async () => {}, evaluate: async (_f, a) => (a?.maxNodes ? { viewport: { w: 800, h: 600, dpr: 1 }, nodes: [], scroll: {}, modalOpen: false, primary: null } : { time: 9000 }), screenshot: async () => {}, clock: { setFixedTime: async () => {} }, ...page };
    const c = { options, route: async () => {}, routeWebSocket: async () => {}, newPage: async () => p, pages: () => [], close: async () => (c.closed = true) };
    contexts.push(c);
    return c;
  };
  return { contexts, playwright: { name: "fake", version: "0", chromium: { launch: async () => ({ newContext: async (o) => make(o), close: async () => {} }) } } };
}
const COMBO = { id: "web-800x600-light", platform: "web", w: 800, h: 600, dpr: 1, theme: "light", locale: "en-US" };

test("driver: a screen with steps and the one after it start in a fresh session; each recording has its own file", async () => {
  const page = fakePage({ see: ["#go"], on: { "#go": (s) => s.add("text=Payment") } });
  const { contexts, playwright } = fakePlaywright({ locator: page.locator, waitForTimeout: page.waitForTimeout });
  const { config } = cfg({});
  const driver = createWebDriver({ root: project(), config, playwright, axe: null, mode: "record", recordHarDir: "/tmp/raw" });
  await driver.open(config.targets.web, COMBO);
  const plain = { key: "a", route: "/" };
  const step = { key: "b", route: "/checkout", steps: [{ click: "#go" }, { waitFor: "text=Payment" }] };
  await driver.navigate(plain);
  await driver.navigate(plain);
  assert.equal(contexts.length, 1, "screens without steps share a session");
  await driver.navigate(step);
  assert.equal(contexts.length, 2);
  const snap = await driver.snapshot();
  assert.equal(snap.perf.lcp, null, "the first page's largest paint is not this screen's");
  await driver.navigate(plain);
  assert.equal(contexts.length, 3);
  assert.deepEqual(contexts.map((c) => basename(c.options.recordHar.path)), ["web-800x600-light.har", "web-800x600-light.2.har", "web-800x600-light.3.har"]);
  assert.ok(contexts[0].closed && contexts[1].closed);
});

test("a real device browser has no shield: steps are refused there", async () => {
  const { config } = cfg({ steps: NEXT });
  const driver = createDeviceBrowserDriver({ root: project(), config, engine: "ios-simulator" });
  await assert.rejects(driver.navigate(config.screens[0]), (e) => e instanceof SafetyError && /emulated engine/.test(e.message));
});

test("an edge case that closes the way to a step is reported as not reached, elsewhere it is an audit error", async () => {
  const { config, missing } = cfg({ steps: NEXT }, { top: { matrix: { web: [{ size: "800x600" }] } } });
  const driver = (failOn) => {
    let combo;
    return { open: async (_t, c) => (combo = c), navigate: async () => { if (failOn(combo)) throw new StepError(2, "text=Payment did not appear"); }, settle: async () => {}, snapshot: async () => ({ nodes: [], screenshot: { full: "a.png", firstScreen: "" } }), runA11yEngine: async () => [], close: async () => {} };
  };
  const root = project();
  const edge = await runAudit({ root, config, missing, driver: driver((c) => c.edge), mode: "replay", edges: ["empty-list"], now: "2026-12-24" });
  assert.equal(edge.exitCode, EXIT.ok);
  assert.deepEqual(edge.results.notReached.map((n) => n.combo), ["web-800x600-light+empty-list"]);
  assert.match(readFileSync(join(root, "ui-audit/out/findings.md"), "utf8"), /## Not reached/);
  const live = await runAudit({ root, config, missing, driver: driver(() => true), now: "2026-12-24" });
  assert.equal(live.exitCode, EXIT.error);
  assert.equal(live.results.errors[0].kind, "error");
});
