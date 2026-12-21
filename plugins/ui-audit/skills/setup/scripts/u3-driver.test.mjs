// U3 without a browser: engine and mobile-web combinations, device descriptors, the safe-area table, a missing browser
// binary, mobile emulation options and the Chromium-only safe-area override (fake Playwright), the probe merged into
// the Snapshot, and Snapshots from 0.1 and 0.2 staying valid.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "./engine.mjs";

const { resolveConfig, ConfigError, webCombos, mobileWebCombos, browsersFor, defaultEngine } = await load("core/config.mjs");
const { safeAreaFor } = await load("core/devices.mjs");
const { createWebDriver, browserMissing } = await load("drivers/web.mjs");
const { runAudit } = await load("core/run.mjs");
const { normalizeSnapshot } = await load("core/snapshot.mjs");
const { runRules } = await load("rules/index.mjs");

const project = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-u3-"));
const DEVICES = {
  "iPhone 15": { viewport: { width: 393, height: 659 }, screen: { width: 393, height: 852 }, deviceScaleFactor: 3, isMobile: true, hasTouch: true, userAgent: "iPhone UA", defaultBrowserType: "webkit" },
  "Pixel 8": { viewport: { width: 412, height: 839 }, deviceScaleFactor: 2.625, isMobile: true, hasTouch: true, userAgent: "Pixel UA", defaultBrowserType: "chromium" },
};
const cfg = (matrix, extra = {}) => resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix, screens: [{ key: "home", route: "/" }], rules: { override: { axe: "off" } }, ...extra }, {}).config;

test("web combinations: Chromium keeps the 0.1 ids; another engine adds its name and keeps the class", () => {
  const c = webCombos(cfg({ web: [{ size: "1280x800", theme: ["light", "dark"], engine: ["chromium", "webkit", "firefox"] }] }));
  assert.deepEqual(c.map((x) => x.id), ["web-1280x800-light", "web-1280x800-dark", "web-1280x800-light-webkit", "web-1280x800-dark-webkit", "web-1280x800-light-firefox", "web-1280x800-dark-firefox"]);
  assert.ok(c.every((x) => x.cls === "web:expanded"), "one defect in several engines keeps one identity");
  assert.deepEqual(webCombos(cfg({ web: [{ size: "1280x800" }] })).map((x) => [x.id, x.engine]), [["web-1280x800-light", "chromium"]]);
  assert.deepEqual(webCombos(cfg({ web: [{ size: "1280x800", engine: ["webkit", "firefox"] }] }), [], { firstEngineOnly: true }).map((x) => x.engine), ["webkit"]);
  const edges = webCombos(cfg({ web: [{ size: "1280x800", engine: ["chromium", "webkit"] }] }), ["long-text"]).filter((x) => x.edge);
  assert.deepEqual(edges.map((x) => x.id), ["web-1280x800-light+long-text"], "edge cases run once per size");
});

test("mobile-web combinations come from Playwright's device descriptors", () => {
  const c = mobileWebCombos(cfg({ "mobile-web": [{ device: "iPhone 15", engine: ["webkit", "chromium"], theme: ["light", "dark"] }, { device: "Pixel 8" }] }), DEVICES);
  assert.deepEqual(c.map((x) => x.id), ["mobile-web-iphone-15-webkit-light", "mobile-web-iphone-15-webkit-dark", "mobile-web-iphone-15-chromium-light", "mobile-web-iphone-15-chromium-dark", "mobile-web-pixel-8-chromium-light"]);
  assert.deepEqual([c[0].w, c[0].h, c[0].dpr, c[0].platform, c[0].cls], [393, 659, 3, "mobile-web", "mobile-web:compact"]);
  assert.throws(() => mobileWebCombos(cfg({ "mobile-web": [{ device: "iPhone 99" }] }), DEVICES), (e) => e instanceof ConfigError && /no device "iPhone 99".*iPhone 15/.test(e.message));
  assert.throws(() => mobileWebCombos(cfg({ "mobile-web": [{ device: "iPhone 15" }] }), null), ConfigError);
  assert.deepEqual(mobileWebCombos(cfg({ web: [] }), null), [], "no mobile-web matrix needs no descriptors");
});

test("the schema: Firefox cannot emulate a mobile device; engines are named", () => {
  assert.throws(() => cfg({ "mobile-web": [{ device: "iPhone 15", engine: ["firefox"] }] }), /must be one of "webkit", "chromium"/);
  assert.throws(() => cfg({ web: [{ size: "1280x800", engine: ["safari"] }] }), /must be one of/);
  assert.throws(() => cfg({ "mobile-web": [{ engine: ["webkit"] }] }), /device is required/);
});

test("the browsers a configuration needs (the CI gate installs exactly these)", () => {
  assert.deepEqual(browsersFor(cfg({ web: [{ size: "1280x800" }] })), ["chromium"]);
  assert.deepEqual(browsersFor(cfg({ web: [{ size: "1280x800", engine: ["firefox"] }], "mobile-web": [{ device: "iPhone 15" }] })), ["webkit", "firefox"]);
  assert.deepEqual(browsersFor(cfg({ web: [], "mobile-web": [{ device: "Pixel 8" }] })), ["chromium"]);
  assert.equal(defaultEngine("iPhone 15", undefined), "webkit");
  assert.equal(defaultEngine("Galaxy S24", undefined), "chromium");
});

test("safe-area insets per device; a configured value wins; Android gets none", () => {
  assert.deepEqual(safeAreaFor("iPhone 15"), { top: 59, right: 0, bottom: 34, left: 0 });
  assert.deepEqual(safeAreaFor("iPhone 14 Pro Max"), { top: 59, right: 0, bottom: 34, left: 0 });
  assert.deepEqual(safeAreaFor("iPhone 13"), { top: 47, right: 0, bottom: 34, left: 0 });
  assert.deepEqual(safeAreaFor("iPhone 16e"), { top: 47, right: 0, bottom: 34, left: 0 });
  assert.deepEqual(safeAreaFor("iPhone SE"), { top: 20, right: 0, bottom: 0, left: 0 });
  assert.deepEqual(safeAreaFor("iPhone 15 landscape"), { top: 0, right: 59, bottom: 21, left: 59 });
  assert.deepEqual(safeAreaFor("Pixel 8"), { top: 0, right: 0, bottom: 0, left: 0 });
  assert.deepEqual(safeAreaFor("Pixel 8", { bottom: 24 }), { top: 0, right: 0, bottom: 24, left: 0 });
});

function fakePlaywright({ missing = [] } = {}) {
  const seen = { contexts: [], cdp: [], launched: [] };
  const makeContext = (engine, options) => {
    const page = {
      on: () => {},
      goto: async () => ({ status: () => 200 }),
      url: () => "http://localhost:3000/",
      waitForLoadState: async () => {},
      evaluate: async (_fn, arg) => (arg?.maxNodes ? { viewport: { w: options.viewport.width, h: options.viewport.height, dpr: 3 }, nodes: [], scroll: { pageHeight: 659, scrollWidth: 393, overflowX: false }, modalOpen: false, primary: null } : {}),
      screenshot: async () => {},
      locator: (sel) => ({ sel }),
      clock: { setFixedTime: async () => {} },
    };
    const ctx = { engine, options, route: async () => {}, routeWebSocket: async () => {}, addInitScript: async () => {}, newPage: async () => page, pages: () => [], close: async () => {} };
    if (engine === "chromium") ctx.newCDPSession = async () => ({ send: async (method, params) => seen.cdp.push({ method, params }) });
    seen.contexts.push(ctx);
    return ctx;
  };
  const type = (engine) => ({
    launch: async () => {
      if (missing.includes(engine)) throw new Error(`browserType.launch: Executable doesn't exist at /ms-playwright/${engine}-1/${engine}\nLooks like Playwright was just installed or updated. Please run npx playwright install`);
      seen.launched.push(engine);
      return { version: () => `${engine}-1`, newContext: async (o) => makeContext(engine, o), close: async () => {} };
    },
  });
  return { seen, playwright: { name: "fake", version: "0", chromium: type("chromium"), webkit: type("webkit"), firefox: type("firefox"), devices: DEVICES } };
}

test("a missing browser binary is a clear error that names npx playwright install <browser>", async () => {
  const { playwright } = fakePlaywright({ missing: ["webkit"] });
  const config = cfg({ web: [{ size: "1280x800", engine: ["webkit"] }] });
  const driver = createWebDriver({ root: project(), config, playwright, axe: null });
  await assert.rejects(driver.open(config.targets.web, webCombos(config)[0]), /webkit browser is not installed\. Run npx playwright install webkit/);
  assert.equal(browserMissing("firefox", new Error("net::ERR_CONNECTION_REFUSED")), null, "other launch errors pass through");
});

test("mobile-web: the device's emulation options; the safe area is set through CDP on Chromium only", async () => {
  const { seen, playwright } = fakePlaywright();
  const config = cfg({ web: [], "mobile-web": [{ device: "iPhone 15", engine: ["webkit", "chromium"] }] });
  const driver = createWebDriver({ root: project(), config, playwright, axe: null });
  const [wk, cr] = mobileWebCombos(config, DEVICES);
  await driver.open(config.targets.web, wk);
  await driver.navigate({ key: "home", route: "/" });
  const wkSnap = await driver.snapshot();
  const o = seen.contexts[0].options;
  assert.deepEqual([o.isMobile, o.hasTouch, o.deviceScaleFactor, o.userAgent, o.viewport.width, o.colorScheme], [true, true, 3, "iPhone UA", 393, "light"]);
  assert.equal(seen.contexts[0].engine, "webkit");
  assert.deepEqual(wkSnap.viewport.safeArea, { top: 59, right: 0, bottom: 34, left: 0, emulated: false }, "WebKit cannot emulate env(safe-area-inset-*)");
  assert.equal(wkSnap.keyboard.share, 0.4);
  await driver.open(config.targets.web, cr);
  await driver.navigate({ key: "home", route: "/" });
  const crSnap = await driver.snapshot();
  assert.equal(crSnap.viewport.safeArea.emulated, true);
  assert.deepEqual(seen.cdp.map((c) => [c.method, c.params.insets.top, c.params.insets.bottom]), [["Emulation.setSafeAreaInsetsOverride", 59, 34]]);
  assert.deepEqual(driver.engines().browsers, { webkit: "webkit-1", chromium: "chromium-1" });
  await driver.close();
});

test("run: the driver's probe is merged into the Snapshot after the a11y engine, and its rules report", async () => {
  const config = cfg({ web: [{ size: "1280x800" }] });
  const order = [];
  const driver = {
    open: async () => {},
    navigate: async () => {},
    settle: async () => {},
    snapshot: async () => (order.push("snapshot"), { nodes: [], screenshot: { full: "a.png", firstScreen: "" } }),
    runA11yEngine: async () => (order.push("a11y"), []),
    probe: async () => (order.push("probe"), { focus: { steps: [{ path: 'role=link[name="Home"]', role: "link", bounds: { x: 0, y: 0, w: 50, h: 20 }, ring: false }] } }),
    applyState: async () => {},
    close: async () => {},
  };
  const { results } = await runAudit({ root: project(), config, missing: [], driver, now: "2026-01-15", generatedAt: "fixed" });
  assert.deepEqual(order, ["snapshot", "a11y", "probe"]);
  assert.deepEqual(results.findings.map((f) => f.rule), ["focus-visible"]);
});

test("run: matrix mobile-web asks the driver for device descriptors", async () => {
  const config = cfg({ web: [], "mobile-web": [{ device: "iPhone 15" }] });
  const combos = [];
  const driver = { devices: () => DEVICES, open: async (_t, c) => combos.push(c.id), navigate: async () => {}, settle: async () => {}, snapshot: async () => ({ nodes: [] }), runA11yEngine: async () => [], applyState: async () => {}, close: async () => {} };
  const { results } = await runAudit({ root: project(), config, missing: [], driver, now: "2026-01-15", generatedAt: "fixed" });
  assert.deepEqual(combos, ["mobile-web-iphone-15-webkit-light"]);
  assert.deepEqual(results.combos, combos);
});

test("a 0.2 Snapshot without the U3 fields is still valid, and the U3 rules stay silent on it", () => {
  const old = normalizeSnapshot({ combo: { platform: "mobile-web", id: "m", theme: "dark" }, viewport: { w: 393, h: 659 }, nodes: [{ path: "body", tag: "body", bounds: { x: 0, y: 0, w: 393, h: 659 } }] });
  assert.deepEqual([old.pinned, old.focus, old.fontScale, old.counterpart, old.perf.cls, old.page.viewportFit, old.nodes[0].pinned], [[], null, null, null, null, "auto", null]);
  const u3 = new Set(["safe-area", "keyboard-cover", "sticky-stack", "page-length", "target-spacing", "focus-visible", "focus-order", "focus-trap", "hover-only", "font-scale", "dark-parity", "layout-shift"]);
  assert.deepEqual(runRules(old, { rules: { override: {} } }).filter((i) => u3.has(i.rule)), []);
});

test("cli browsers prints the engines the matrix needs, for npx playwright install", async () => {
  const { main } = await load("cli.mjs");
  const { mkdirSync, writeFileSync } = await import("node:fs");
  const root = project();
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "1280x800" }], "mobile-web": [{ device: "Pixel 8" }, { device: "iPhone 15" }] }, screens: [{ key: "home", route: "/" }] }));
  const lines = [];
  const code = await main(["browsers", "--root", root], { out: (l) => lines.push(l), err: () => {}, playwright: { devices: DEVICES } });
  assert.equal(code, 0);
  assert.deepEqual(lines, ["chromium webkit"]);
});
