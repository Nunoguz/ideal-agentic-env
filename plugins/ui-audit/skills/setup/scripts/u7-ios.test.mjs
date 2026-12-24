// U7: the ios driver, the hybrid driver and real device browsers without a device. Appium is a fake W3C WebDriver
// server in this process (real HTTP through fetch), xcrun simctl and adb are fake command runners that keep the
// simulator's and emulator's settings, and outputs are recorded ones (fixtures/ios/, from iOS 27 on Xcode 27.1).
// Covers the simctl parsers, finding and booting the simulator, the XCUITest tree in points, the Xcode accessibility
// audit, write protection (fail closed), the run end to end with safe-area, Dynamic Type AX5, os_log and the real
// keyboard, the restore of every setting (also after a crash), WebView contexts as web pages, and Safari and Chrome.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "ios");
const fx = (f) => readFileSync(join(FIX, f), "utf8");
const { createAppiumClient, W3C_ELEMENT_KEY } = await load("drivers/appium.mjs");
const { parseSimDevices, parseAppInfo, parseOsLog, logTime, runtimeKey, findSimulator, createSimctl, CONTENT_SIZES, DeviceError } = await load("drivers/simctl.mjs");
const { toIosNodes, iosAppInfo, iosSafeArea, auditViolations, keyboardFrame, webFieldOffset, auditId } = await load("drivers/ios-tree.mjs");
const { createIosDriver, iosLocatorOf } = await load("drivers/ios.mjs");
const { createDeviceBrowserDriver, reversePorts } = await load("drivers/device-browser.mjs");
const { createEngineRouter } = await load("drivers/engines.mjs");
const { cropShot, realInsets } = await load("drivers/web-context.mjs");
const { assertWriteProtection } = await load("core/native-guard.mjs");
const { SafetyError } = await load("core/safety.mjs");
const { resolveConfig, iosCombos, iosScreens, mobileWebCombos, browsersFor, usesDeviceEngines, ConfigError } = await load("core/config.mjs");
const { runAudit } = await load("core/run.mjs");
const { encodePng, decodePng } = await load("core/png.mjs");
const { iosDoctor } = await load("core/doctor.mjs");
const { main } = await load("cli.mjs");

const UDID = "B700E57E-611C-4BBF-BBAA-1A9DA8DABC2D"; // iPhone 17, iOS 27.0 (booted in simctl-devices.json)
const noSleep = async () => {};
const okGuard = async () => ({ kind: "wiremock", url: "http://127.0.0.1:8080", deviceProxy: null });
const AUDIT = JSON.parse(fx("audit.json"));

function png(w, h, paint) {
  const data = Buffer.alloc(w * h * 4, 255);
  paint?.({ w, h, data });
  return encodePng({ w, h, data });
}

// ---- a fake xcrun simctl ----

function fakeSimctl({ devices = fx("simctl-devices.json"), state } = {}) {
  const sim = { appearance: "light", contentSize: "large", reduceMotion: null, log: [], booted: new Set(), installed: ["dev.uiaudit.trial"], ...state };
  const run = async (file, args) => {
    sim.log.push([file, ...args].join(" "));
    assert.equal(file, "xcrun");
    const [sc, cmd, ...rest] = args;
    assert.equal(sc, "simctl");
    if (cmd === "list") {
      const j = JSON.parse(devices);
      for (const list of Object.values(j.devices)) for (const d of list) if (sim.booted.has(d.udid)) d.state = "Booted";
      return JSON.stringify(j);
    }
    if (cmd === "boot") {
      sim.booted.add(rest[0]);
      return "";
    }
    if (cmd === "bootstatus" || cmd === "shutdown" || cmd === "install") return "";
    if (cmd === "appinfo") return sim.installed.includes(rest[1]) ? fx("appinfo.txt") : "";
    if (cmd === "ui") {
      const [, option, value] = rest;
      const key = option === "appearance" ? "appearance" : "contentSize";
      if (value) sim[key] = value;
      return `${sim[key]}\n`;
    }
    if (cmd === "spawn") {
      const sub = rest.slice(1);
      if (sub[0] === "defaults") {
        if (sub[1] === "read") {
          if (sim.reduceMotion === null) throw new Error("The domain/default pair of (com.apple.Accessibility, ReduceMotionEnabled) does not exist");
          return sim.reduceMotion ? "1\n" : "0\n";
        }
        if (sub[1] === "write") sim.reduceMotion = sub[5] === "true";
        if (sub[1] === "delete") sim.reduceMotion = null;
        return "";
      }
      if (sub[0] === "log") return fx("oslog.ndjson");
    }
    throw new Error(`unexpected simctl ${args.join(" ")}`);
  };
  return { run, sim };
}

// ---- a fake Appium (XCUITest) ----

/** Answers from the fake simulator's state and records every command. `web`: the WebView or Safari page data. */
async function fakeAppium(sim, { failSource = false, web = null, safari = false, keyboard = null, auditAx5 = null, extra = "" } = {}) {
  const calls = [];
  const st = { orientation: "PORTRAIT", context: safari ? "WEBVIEW_1.1" : "NATIVE_APP", screen: "home", keyboardOpen: false, url: null };
  const shot = png(1206, 2622).toString("base64");
  const server = createServer(async (req, res) => {
    let body = "";
    for await (const c of req) body += c;
    const json = body ? JSON.parse(body) : null;
    calls.push({ method: req.method, url: req.url, body: json });
    const send = (value, status = 200) => {
      res.writeHead(status, { "content-type": "application/json" });
      res.end(JSON.stringify({ value }));
    };
    const u = req.url.replace(/^\/session\/s1/, "");
    if (req.url === "/status") return send({ ready: true, build: { version: "4.0.2" } });
    if (req.method === "POST" && req.url === "/session") return send({ sessionId: "s1", capabilities: json.capabilities.alwaysMatch });
    if (req.method === "DELETE") return send(null);
    if (u === "/source") {
      if (failSource) return send({ error: "unknown error", message: "WebDriverAgent crashed" }, 500);
      if (st.screen === "web") return send(fx("hybrid-web.xml"));
      if (st.orientation === "LANDSCAPE") return send(fx("home-landscape.xml"));
      let xml = fx(sim.contentSize === CONTENT_SIZES.AX5 ? "home-ax5.xml" : "home-l.xml");
      xml = xml.replace("</XCUIElementTypeWindow>", `${extra}${keyboard && st.keyboardOpen ? keyboard : ""}</XCUIElementTypeWindow>`);
      return send(xml);
    }
    if (u === "/screenshot") return send(shot);
    if (u === "/orientation") {
      if (req.method === "POST") st.orientation = json.orientation;
      return send(st.orientation);
    }
    if (u === "/contexts") return send(web ? ["NATIVE_APP", "WEBVIEW_51725.1"] : ["NATIVE_APP"]);
    if (u === "/context") {
      if (req.method === "POST") st.context = json.name;
      return send(st.context);
    }
    if (u === "/url") {
      if (req.method === "POST") st.url = json.url;
      return send(st.url);
    }
    if (u === "/execute/sync" || u === "/execute/async") {
      const script = String(json.script);
      if (script.startsWith("mobile: ")) {
        const name = script.slice(8);
        const a = json.args[0] ?? {};
        if (name === "deviceScreenInfo") return send(st.orientation === "LANDSCAPE" ? { statusBarSize: { width: 0, height: 0 }, scale: 3 } : { statusBarSize: { width: 402, height: 54 }, scale: 3 });
        if (name === "performAccessibilityAudit") return send(a.auditTypes ? (sim.contentSize === CONTENT_SIZES.AX5 ? auditAx5 ?? [] : []) : AUDIT);
        if (name === "deepLink") {
          st.screen = /web/.test(a.url) ? "web" : "home";
          return send(null);
        }
        if (name === "getContexts") return send([{ id: "NATIVE_APP" }, ...(web ? [{ id: "WEBVIEW_51725.1", title: "", url: "about:blank", bundleId: "process-Trial" }] : [])]);
        if (name === "hideKeyboard") {
          st.keyboardOpen = false;
          return send(null);
        }
        return send(null);
      }
      if (/__in_page_settle|settleInPage/.test(script)) return send({ busyLeft: false });
      if (/function collect/.test(script)) return send(web);
      if (/function realInsets/.test(script)) return send({ top: 0, right: 0, bottom: 0, left: 0, innerWidth: 402, innerHeight: 714, vv: { w: 402, h: 714, top: 0 } });
      if (/function inputs/.test(script)) return send([{ index: 0, fixed: true }]);
      if (/function focusState/.test(script)) return send(web?.focus ?? null);
      if (/typeof window.axe/.test(script)) return send(false);
      return send(null);
    }
    if (u === "/element") {
      if (json.using === "accessibility id" && json.value === "continue") return send({ [W3C_ELEMENT_KEY]: "e-continue" });
      if (json.using === "accessibility id" && json.value === "message") return send({ [W3C_ELEMENT_KEY]: "e-input" });
      if (json.using === "-ios predicate string" && /Continue/.test(json.value)) return send({ [W3C_ELEMENT_KEY]: "e-continue" });
      if (json.using === "-ios predicate string" && /Delete/.test(json.value)) return send({ [W3C_ELEMENT_KEY]: "e-delete" });
      if (json.using === "css selector") return send({ [W3C_ELEMENT_KEY]: "e-input" });
      return send({ error: "no such element", message: "not found" }, 404);
    }
    if (u === "/elements") return send(json.value === "XCUIElementTypeWebView" ? [{ [W3C_ELEMENT_KEY]: "e-web" }] : []);
    if (u === "/element/e-web/rect") return send({ x: 0, y: 0, width: 402, height: 874 });
    if (u === "/element/e-continue/attribute/label") return send("Continue");
    if (u === "/element/e-delete/attribute/label") return send("Delete account");
    if (/\/attribute\//.test(u)) return send("");
    if (/\/click$/.test(u)) {
      if (/e-input/.test(u)) st.keyboardOpen = true;
      return send(null);
    }
    return send({ error: "unknown command", message: req.url }, 404);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, st, close: () => new Promise((ok) => server.close(ok)) };
}

function project(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-ios-"));
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  const raw = {
    targets: { ios: { bundleId: "dev.uiaudit.trial", device: { kind: "simulator", name: "iPhone 17" }, deepLinks: { home: "uiaudit://home" }, writeProtection: { kind: "wiremock", url: "http://127.0.0.1:8080" }, ...extra.ios } },
    matrix: { ios: [{ device: "iPhone 17", theme: ["light"] }] },
    screens: extra.screens ?? [{ key: "home" }],
    ...extra.raw,
  };
  const { config, missing } = resolveConfig(raw, {});
  return { root, config, missing, raw };
}

const driverFor = (p, fake, simctl, extra = {}) => createIosDriver({ root: p.root, config: p.config, client: createAppiumClient({ url: fake.url }), run: simctl.run, guard: okGuard, sleep: noSleep, ...extra });

// ---- simctl ----

test("simctl parsers: iOS devices only, appinfo, os_log errors without Apple's own, log times, runtime names", () => {
  const devs = parseSimDevices(fx("simctl-devices.json"));
  assert.ok(devs.length >= 3 && devs.every((d) => d.runtime.startsWith("iOS-")), "the watchOS runtime is left out");
  assert.deepEqual(devs.find((d) => d.udid === UDID), { udid: UDID, name: "iPhone 17", state: "Booted", runtime: "iOS-27-0" });
  assert.deepEqual(parseAppInfo(fx("appinfo.txt")), { bundleId: "dev.uiaudit.trial", executable: "Trial", name: "Trial" });
  assert.equal(parseAppInfo(""), null, "not installed");
  const log = parseOsLog(fx("oslog.ndjson"));
  assert.deepEqual(log, [{ type: "error", text: "dev.uiaudit.trial:app: trial: failed to load offers (HTTP 500)" }], "com.apple.* errors inside the process are noise");
  assert.ok(parseOsLog(fx("oslog.ndjson"), { subsystems: ["com.apple.WebKit"] }).every((e) => e.text.startsWith("com.apple.WebKit")));
  assert.equal(logTime(new Date(2026, 11, 16, 9, 5, 7)), "2026-12-16 09:05:07");
  assert.equal(runtimeKey("com.apple.CoreSimulator.SimRuntime.iOS-27-1"), runtimeKey("iOS 27.1"));
});

test("findSimulator: a named booted simulator, several booted (an error), unknown names, --boot only on request", async () => {
  const s1 = fakeSimctl();
  assert.equal((await findSimulator({ device: { name: "iPhone 17" }, run: s1.run })).udid, UDID);
  await assert.rejects(findSimulator({ run: s1.run }), (e) => e instanceof DeviceError && /2 iOS simulators are booted/.test(e.message));
  await assert.rejects(findSimulator({ device: { name: "iPhone 99" }, run: s1.run }), /no available iOS simulator named iPhone 99 .*never creates one/);
  await assert.rejects(findSimulator({ device: { name: "iPhone 15" }, run: s1.run }), /not booted; boot it .* or run with --boot/);
  assert.ok(!s1.sim.log.some((l) => / boot /.test(l)), "nothing was booted");
  const r = await findSimulator({ device: { name: "iPhone 15", runtime: "iOS-17-5" }, boot: true, run: s1.run });
  assert.equal(r.booted, true);
  assert.ok(s1.sim.log.some((l) => l === `xcrun simctl bootstatus ${r.udid} -b`), "waits for the boot to finish");
});

test("simulator settings: read, apply and a missing Reduce Motion key restored by deleting it", async () => {
  const { run, sim } = fakeSimctl();
  const s = createSimctl({ udid: UDID, run });
  assert.deepEqual(await s.readState(), { appearance: "light", contentSize: "large", reduceMotion: null });
  await s.applyState({ appearance: "dark", contentSize: CONTENT_SIZES.AX5, reduceMotion: true });
  assert.deepEqual([sim.appearance, sim.contentSize, sim.reduceMotion], ["dark", "accessibility-extra-extra-extra-large", true]);
  await s.applyState({ reduceMotion: null });
  assert.equal(sim.reduceMotion, null);
  assert.ok(sim.log.includes(`xcrun simctl spawn ${UDID} defaults delete com.apple.Accessibility ReduceMotionEnabled`));
});

// ---- the element tree ----

test("the XCUITest source becomes nodes in points: stable paths, estimated text sizes, the keyboard left out", () => {
  const nodes = toIosNodes(fx("home-l.xml"));
  const by = (p) => nodes.find((n) => n.path === p);
  assert.deepEqual(by("id:title").bounds, { x: 51, y: 4, w: 142, h: 21 });
  assert.equal(by("id:title").hidden, false, "visible=\"false\" under the status bar is still on screen");
  assert.equal(by("id:fine-print").style.fontSize, 10.1, "a 12 pt line is about a 10 pt font");
  assert.equal(by("id:fine-print").native.sizeEstimated, true);
  assert.equal(by("id:info").role, "button");
  assert.equal(by("id:info").interactive, true);
  assert.deepEqual(iosAppInfo(fx("home-l.xml")), { w: 402, h: 874, bundleId: "dev.uiaudit.trial", name: "Trial" });
  assert.equal(new Set(nodes.map((n) => n.path)).size, nodes.length, "paths are unique");
  const masked = toIosNodes(fx("home-l.xml"), { mask: ["id:summary", "desc:Continue"] });
  assert.ok(!/balance|Continue/.test(JSON.stringify(masked.map((n) => [n.text, n.name]))), "masked text reaches no node");
  assert.equal(masked.find((n) => n.path === "id:summary").text.length, "Your balance is updated every morning at nine".length);
  // React Native's text: the same string in an element and in the one inside it (recorded from an Expo app, iOS 17.5).
  const twice = (inner) => `<XCUIElementTypeStaticText type="XCUIElementTypeStaticText" value="This screen is not in a production build." label="This screen is not in a production build." x="24" y="121" width="345" height="22"><XCUIElementTypeStaticText type="XCUIElementTypeStaticText" value="${inner}" label="${inner}" x="24" y="121" width="345" height="22"/></XCUIElementTypeStaticText>`;
  const rn = (inner, opts) => toIosNodes(fx("home-l.xml").replace("</XCUIElementTypeWindow>", `${twice(inner)}</XCUIElementTypeWindow>`), opts).filter((n) => n.tag === "StaticText" && n.bounds.y === 121);
  assert.deepEqual(rn("This screen is not in a production build.").map((n) => n.text), ["This screen is not in a production build.", ""], "one text is read once");
  assert.deepEqual(rn("not in a production build").map((n) => n.text), ["This screen is not in a production build.", "not in a production build"], "a link inside a sentence is a text of its own");
  // The hybrid driver measures web content itself: the WebView's native children are left out.
  const all = toIosNodes(fx("hybrid-web.xml"));
  const shell = toIosNodes(fx("hybrid-web.xml"), { skipWebContent: true });
  assert.ok(all.some((n) => n.text === "menu.offers.title"));
  assert.ok(!shell.some((n) => n.text === "menu.offers.title"));
  const kb = '<XCUIElementTypeKeyboard type="XCUIElementTypeKeyboard" x="0" y="590" width="402" height="226"><XCUIElementTypeKey type="XCUIElementTypeKey" label="q" x="3" y="600" width="33" height="45"/></XCUIElementTypeKeyboard>';
  const withKb = fx("home-l.xml").replace("</XCUIElementTypeWindow>", `${kb}</XCUIElementTypeWindow>`);
  assert.deepEqual(keyboardFrame(withKb), { x: 0, y: 590, w: 402, h: 226 });
  assert.ok(!toIosNodes(withKb).some((n) => n.text === "q" || n.name === "q"), "keys are the system's, not the app's");
  assert.equal(keyboardFrame(fx("home-l.xml")), null);
  const field = '<XCUIElementTypeTextField type="XCUIElementTypeTextField" x="8" y="435" width="365.5" height="30"/>';
  const page = fx("home-l.xml").replace("</XCUIElementTypeWindow>", `${field}</XCUIElementTypeWindow>`);
  assert.equal(webFieldOffset(page, { x: 8, y: 373, w: 365.39, h: 30 }), 62, "recorded on iOS 27 Safari: native 435, CSS 373");
  assert.equal(webFieldOffset(page, { x: 8, y: 373, w: 200, h: 30 }), null, "no native field of that size");
});

test("safe-area insets from the status bar; the Xcode audit's issues keep the node's path", () => {
  assert.deepEqual(iosSafeArea({ statusBar: 54 }), { top: 54, right: 0, bottom: 34, left: 0, source: "status-bar" });
  assert.deepEqual(iosSafeArea({ statusBar: 20 }), { top: 20, right: 0, bottom: 0, left: 0, source: "status-bar" }, "a home-button phone");
  assert.equal(iosSafeArea({ notched: true, landscape: true }).left, 59);
  assert.equal(iosSafeArea({ statusBar: 54, override: { top: 59 } }).top, 59);
  const v = auditViolations(AUDIT, toIosNodes(fx("home-l.xml")));
  assert.deepEqual(v.map((x) => x.id), ["contrast", "dynamic-type", "hit-region", "text-clipped"]);
  assert.deepEqual(v.find((x) => x.id === "hit-region").nodes.map((n) => n.target), ["id:info"]);
  assert.equal(v.find((x) => x.id === "contrast").impact, "minor", "\"Contrast nearly passed\"");
  assert.equal(auditId("XCUIAccessibilityAuditTypeSufficientElementDescription"), "sufficient-element-description");
  assert.equal(auditId(65536), "65536");
});

test("a step's tap target becomes an XCUITest locator", () => {
  assert.deepEqual(iosLocatorOf("id:continue"), { using: "accessibility id", value: "continue" });
  assert.deepEqual(iosLocatorOf("text:Continue"), { using: "-ios predicate string", value: 'label == "Continue" OR value == "Continue"' });
  assert.match(iosLocatorOf('textContains:say "hi"').value, /CONTAINS "say \\"hi\\""/);
  assert.throws(() => iosLocatorOf("#x"), /native tap target/);
});

// ---- write protection ----

test("write protection on iOS: a mitmproxy needs deviceProxy false (the Simulator uses the Mac's network)", async () => {
  const safety = { allowHosts: ["localhost", "127.0.0.1"] };
  await assert.rejects(assertWriteProtection(null, safety, { platform: "ios" }), (e) => e instanceof SafetyError && /targets\.ios\.writeProtection/.test(e.message));
  await assert.rejects(assertWriteProtection({ kind: "mitmproxy", url: "http://127.0.0.1:8081" }, safety, { platform: "ios", reachable: async () => true }), /Mac's network settings/);
  const ok = await assertWriteProtection({ kind: "mitmproxy", url: "http://127.0.0.1:8081", deviceProxy: false }, safety, { platform: "ios", reachable: async () => true });
  assert.equal(ok.deviceProxy, null);
  const wm = await assertWriteProtection({ kind: "wiremock", url: "http://localhost:8080", deviceProxy: true }, safety, { platform: "ios", fetchImpl: async (u) => ({ ok: true, json: async () => (/mappings/.test(u) ? { mappings: [{ request: { method: "POST" } }] } : { status: "healthy" }) }) });
  assert.equal(wm.deviceProxy, null, "no device proxy on the Simulator");
  await assert.rejects(assertWriteProtection(null, safety, { platform: "ios", key: "targets.web.writeProtection" }), /targets\.web\.writeProtection/);
});

// ---- the run end to end ----

const KEYBOARD = '<XCUIElementTypeKeyboard type="XCUIElementTypeKeyboard" x="0" y="590" width="402" height="226"/>';

test("an ios run: safe-area, small text and target, the Xcode audit, Dynamic Type AX5 and os_log; every setting is restored", async () => {
  const simctl = fakeSimctl();
  const clipped = [{ ...AUDIT.find((a) => /TextClipped/.test(a.auditType)), elementAttributes: { rect: { x: 51, y: 4, width: 213, height: 126 }, label: "Account overview", rawIdentifier: "title" } }];
  const fake = await fakeAppium(simctl.sim, { auditAx5: clipped });
  const p = project();
  try {
    const { results, exitCode } = await runAudit({ root: p.root, config: p.config, missing: p.missing, driver: driverFor(p, fake, simctl), platform: "ios", generatedAt: "2026-12-16T00:00:00Z", now: "2026-12-16" });
    assert.deepEqual(results.errors, []);
    assert.equal(results.platform, "ios");
    assert.equal(results.app, "dev.uiaudit.trial");
    const of = (rule) => results.findings.filter((f) => f.rule === rule);
    const sa = of("safe-area");
    assert.deepEqual(sa.map((f) => f.instances[0].path).sort(), ["id:continue", "id:summary", "id:title"], "the title and summary under the 54 pt status bar, the button over the home indicator");
    assert.deepEqual(sa.map((f) => f.instances[0].measured.edge).sort(), ["bottom", "top", "top"]);
    assert.ok(of("small-text").some((f) => f.instances[0].path === "id:fine-print" && f.confidence === 0.5));
    assert.ok(of("small-target").some((f) => f.instances[0].path === "id:info"));
    assert.ok(of("xcui-audit/hit-region").length && of("xcui-audit/dynamic-type").length && of("xcui-audit/text-clipped").length);
    const fs = of("font-scale");
    assert.ok(fs.some((f) => f.instances[0].path === "id:title" && /dynamic-type AX5/.test(f.observation)), "the title is clipped only at AX5");
    assert.ok(of("console-error").some((f) => /failed to load offers/.test(f.observation)), "os_log reaches console-error");
    assert.equal(exitCode, 1);
    const snap = JSON.parse(readFileSync(join(p.root, "ui-audit", "out", "snapshots", "home--ios-iphone-17-light.json"), "utf8"));
    assert.deepEqual(snap.viewport.safeArea, { top: 54, right: 0, bottom: 34, left: 0, source: "status-bar", emulated: false, native: true });
    assert.equal(snap.combo.cls, "ios:compact");
    assert.equal(snap.fontScale.factor, 3.12);
    assert.equal(snap.orientation.locked, false);
    // Restored: appearance, content size, Reduce Motion (never set: deleted again), portrait; no restore file left.
    assert.deepEqual([simctl.sim.appearance, simctl.sim.contentSize, simctl.sim.reduceMotion], ["light", "large", null]);
    assert.ok(simctl.sim.log.some((l) => /defaults write com.apple.Accessibility ReduceMotionEnabled -bool true/.test(l)), "Reduce Motion was on during the run");
    assert.equal(fake.st.orientation, "PORTRAIT");
    assert.ok(!existsSync(join(p.root, "ui-audit", "out", "ios-restore.json")));
    const caps = fake.calls.find((c) => c.url === "/session").body.capabilities.alwaysMatch;
    assert.equal(caps["appium:automationName"], "XCUITest");
    assert.equal(caps["appium:platformVersion"], "27.0");
    assert.ok(fake.calls.some((c) => c.body?.script === "mobile: deepLink" && c.body.args[0].url === "uiaudit://home"));
  } finally {
    await fake.close();
  }
});

test("the real keyboard: a field it covers is reported at 0.9; a dark run measures the light twin", async () => {
  const simctl = fakeSimctl();
  const field = '<XCUIElementTypeTextField type="XCUIElementTypeTextField" name="message" label="Message" value="" enabled="true" visible="true" accessible="true" x="16" y="700" width="370" height="40"/>';
  const fake = await fakeAppium(simctl.sim, { keyboard: KEYBOARD, extra: field });
  const p = project({ raw: { matrix: { ios: [{ theme: ["light", "dark"] }] } } });
  // The screen gets a text field at y 700–740: the keyboard (top 590) covers it.
  try {
    const { results } = await runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, simctl), platform: "ios" });
    const kb = results.findings.filter((f) => f.rule === "keyboard-cover");
    assert.equal(kb.length, 1);
    assert.equal(kb[0].confidence, 0.9);
    assert.match(kb[0].observation, /real keyboard open, the field ends at 740 pt, below the keyboard's top at 590 pt/);
    assert.ok(fake.calls.some((c) => c.body?.script === "mobile: hideKeyboard"), "the keyboard is closed again");
    const dark = JSON.parse(readFileSync(join(p.root, "ui-audit", "out", "snapshots", "home--ios-iphone-17-dark.json"), "utf8"));
    assert.equal(dark.counterpart.theme, "light");
    assert.equal(simctl.sim.appearance, "light");
  } finally {
    await fake.close();
  }
});

test("rtl: the app is started in Arabic with launch arguments only, then started again without them", async () => {
  const simctl = fakeSimctl();
  const fake = await fakeAppium(simctl.sim);
  const p = project({ raw: { app: { locale: "en-US", rtl: true } }, ios: { launchArguments: ["-demo"] } });
  try {
    const { results } = await runAudit({ root: p.root, config: p.config, missing: p.missing, driver: driverFor(p, fake, simctl), platform: "ios" });
    assert.deepEqual(results.errors, []);
    assert.equal(results.findings.filter((f) => f.rule === "rtl").length, 1);
    const launches = fake.calls.filter((c) => c.body?.script === "mobile: launchApp").map((c) => c.body.args[0].arguments);
    assert.equal(launches.length, 2);
    assert.deepEqual(launches[0].slice(0, 3), ["-demo", "-AppleLanguages", "(ar)"]);
    assert.deepEqual(launches[1], ["-demo"], "the last start is without the language");
    assert.ok(!simctl.sim.log.some((l) => /AppleLanguages|AppleLocale/.test(l)), "the simulator's language is never touched");
  } finally {
    await fake.close();
  }
});

test("a crash in the middle of a run still restores the simulator; leftovers are restored first; `restore ios`", async () => {
  const simctl = fakeSimctl();
  const fake = await fakeAppium(simctl.sim, { failSource: true });
  const p = project({ raw: { matrix: { ios: [{ theme: ["dark"], dynamicType: ["AX5"] }] } } });
  try {
    await assert.rejects(runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, simctl), platform: "ios" }), /WebDriverAgent crashed/);
    assert.deepEqual([simctl.sim.appearance, simctl.sim.contentSize, simctl.sim.reduceMotion], ["light", "large", null]);
  } finally {
    await fake.close();
  }
  // A run killed before close left its restore file: the next run restores it before it changes anything.
  const s2 = fakeSimctl({ state: { appearance: "dark", contentSize: CONTENT_SIZES.AX5, reduceMotion: true } });
  mkdirSync(join(p.root, "ui-audit", "out"), { recursive: true });
  writeFileSync(join(p.root, "ui-audit", "out", "ios-restore.json"), JSON.stringify({ udid: UDID, saved: { appearance: "light", contentSize: "large", reduceMotion: null } }));
  const fake2 = await fakeAppium(s2.sim);
  try {
    await runAudit({ root: p.root, config: { ...p.config, matrix: { ios: [{}] } }, driver: driverFor(p, fake2, s2), platform: "ios" });
    assert.deepEqual([s2.sim.appearance, s2.sim.contentSize, s2.sim.reduceMotion], ["light", "large", null]);
  } finally {
    await fake2.close();
  }
  const s3 = fakeSimctl({ state: { contentSize: CONTENT_SIZES.AX5 } });
  writeFileSync(join(p.root, "ui-audit", "config.json"), JSON.stringify(p.raw));
  writeFileSync(join(p.root, "ui-audit", "out", "ios-restore.json"), JSON.stringify({ udid: UDID, saved: { contentSize: "large" } }));
  const out = [];
  assert.equal(await main(["restore", "ios", "--root", p.root], { run: s3.run, out: (m) => out.push(m), err: () => {}, env: {} }), 0);
  assert.equal(s3.sim.contentSize, "large");
  assert.match(out.join("\n"), new RegExp(`restored the settings of ${UDID}`));
});

test("without working write protection an ios run refuses before the simulator is touched (fail closed)", async () => {
  const simctl = fakeSimctl();
  const p = project();
  const driver = createIosDriver({ root: p.root, config: p.config, client: createAppiumClient({ url: "http://127.0.0.1:9" }), run: simctl.run, sleep: noSleep, guard: async () => {
    throw new SafetyError("the WireMock at http://127.0.0.1:8080 does not answer");
  } });
  await assert.rejects(runAudit({ root: p.root, config: p.config, driver, platform: "ios" }), SafetyError);
  assert.deepEqual(simctl.sim.log, [], "no simctl command ran");
  const p2 = project();
  delete p2.config.targets.ios.writeProtection;
  const d2 = createIosDriver({ root: p2.root, config: p2.config, client: createAppiumClient({ url: "http://127.0.0.1:9" }), run: simctl.run, sleep: noSleep });
  await assert.rejects(runAudit({ root: p2.root, config: p2.config, driver: d2, platform: "ios" }), /set targets\.ios\.writeProtection/);
  assert.deepEqual(simctl.sim.log, []);
});

test("a step never taps a neverClick control; a missing app is named with how to install it", async () => {
  const simctl = fakeSimctl();
  const fake = await fakeAppium(simctl.sim);
  const p = project({ screens: [{ key: "del", deepLink: "uiaudit://home", steps: [{ tap: "text:Delete account" }] }, { key: "go", deepLink: "uiaudit://home", steps: [{ tap: "text:Continue" }] }] });
  try {
    const { results } = await runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, simctl), platform: "ios" });
    const del = results.errors.find((e) => e.screen === "del");
    assert.equal(del.kind, "safety");
    assert.match(del.message, /matches safety.neverClick "Delete"; not tapping/, "the built-in list applies");
    assert.ok(!fake.calls.some((c) => c.url === "/session/s1/element/e-delete/click"));
    assert.ok(fake.calls.some((c) => c.url === "/session/s1/element/e-continue/click"));
  } finally {
    await fake.close();
  }
  const s2 = fakeSimctl({ state: { installed: [] } });
  const fake2 = await fakeAppium(s2.sim);
  try {
    await assert.rejects(runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake2, s2), platform: "ios" }), /dev\.uiaudit\.trial is not installed on iPhone 17; set targets\.ios\.app/);
    assert.equal(s2.sim.reduceMotion, null, "restored after the failed start");
  } finally {
    await fake2.close();
  }
});

// ---- the hybrid driver ----

const WEB_PAGE = {
  viewport: { w: 402, h: 778, dpr: 3 },
  nodes: [
    { id: 0, parent: -1, path: "body", tag: "body", role: "generic", text: "", bounds: { x: 0, y: 0, w: 402, h: 778 }, style: { backdrop: "rgb(255, 255, 255)" } },
    { id: 1, parent: 0, path: 'heading "Offers"', tag: "h1", role: "heading", text: "Offers", bounds: { x: 8, y: 8, w: 386, h: 25 } },
    { id: 2, parent: 0, path: "body>p[1]", tag: "p", role: "paragraph", text: "menu.offers.title", bounds: { x: 8, y: 41, w: 386, h: 20 } },
    { id: 3, parent: 0, path: 'button "x"', tag: "button", role: "button", name: "x", text: "x", interactive: true, bounds: { x: 8, y: 77, w: 20, h: 20 } },
  ],
  scroll: { pageHeight: 778, scrollWidth: 608, overflowX: true },
  modalOpen: false,
  primary: null,
  pinned: [],
  cues: [],
  page: { viewportFit: "auto", interactiveWidget: "resizes-visual", keyboardOverlays: false },
};

test("the hybrid driver audits each WebView context as a web page with the web rules", async () => {
  const simctl = fakeSimctl();
  const fake = await fakeAppium(simctl.sim, { web: WEB_PAGE });
  const p = project({ ios: { hybrid: true, deepLinks: { offers: "uiaudit://web" } }, screens: [{ key: "offers" }] });
  try {
    const { results } = await runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, simctl), platform: "ios" });
    assert.deepEqual(results.errors, []);
    const web = results.findings.filter((f) => f.platforms.includes("mobile-web"));
    assert.ok(web.some((f) => f.rule === "raw-key" && /menu\.offers\.title/.test(f.observation)), "a web rule inside the WebView");
    assert.ok(web.some((f) => f.rule === "page-overflow-x"), "page-overflow-x is a web-only rule");
    assert.ok(web.every((f) => f.combos.every((c) => c.endsWith("+webview"))));
    assert.ok(!results.findings.some((f) => f.platforms.includes("ios") && f.rule === "raw-key"), "the WebView's native children are not measured twice");
    const ws = JSON.parse(readFileSync(join(p.root, "ui-audit", "out", "snapshots", "offers--ios-iphone-17-light_webview.json"), "utf8"));
    assert.equal(ws.combo.engine, "webview");
    assert.equal(ws.context.name, "WEBVIEW_51725.1");
    assert.ok(existsSync(join(p.root, ws.screenshot.firstScreen)), "the WebView's crop of the screenshot");
    const img = decodePng(readFileSync(join(p.root, ws.screenshot.firstScreen)));
    assert.deepEqual([img.w, img.h], [1206, 2334], "the WebView's 402×778 pt at 3×");
    const caps = fake.calls.find((c) => c.url === "/session").body.capabilities.alwaysMatch;
    assert.deepEqual(caps["appium:additionalWebviewBundleIds"], ["process-Trial"], "the remote debugger lists a debug build by its process");
    assert.equal(fake.st.context, "NATIVE_APP", "back in the native context");
  } finally {
    await fake.close();
  }
});

test("cropShot cuts the web content out of a device screenshot; an unknown rectangle keeps the whole image", () => {
  const shot = png(30, 60, ({ w, data }) => {
    for (let y = 10; y < 50; y++) for (let x = 0; x < w; x++) data.set([0, 0, 255, 255], (y * w + x) * 4);
  });
  const c = cropShot(shot, { x: 0, y: 10, w: 30, h: 40 });
  assert.equal(c.cropped, true);
  const img = decodePng(c.png);
  assert.deepEqual([img.w, img.h], [30, 40]);
  assert.deepEqual([...img.data.subarray(0, 4)], [0, 0, 255, 255]);
  assert.equal(cropShot(shot, null).cropped, false);
  assert.match(realInsets.toString(), /env\(safe-area-inset-top\)/);
});

// ---- real device browsers ----

test("Safari in the iOS Simulator: real insets, the real keyboard over a fixed bar, write protection required", async () => {
  const simctl = fakeSimctl();
  const page = { ...WEB_PAGE, viewport: { w: 402, h: 714, dpr: 3 }, scroll: { pageHeight: 714, scrollWidth: 402, overflowX: false }, page: { viewportFit: "cover", interactiveWidget: "resizes-visual", keyboardOverlays: false }, nodes: [WEB_PAGE.nodes[0], { id: 1, parent: 0, path: '[data-testid="msg"]', tag: "input", role: "textbox", name: "Message", interactive: true, pinned: "fixed", bounds: { x: 8, y: 676, w: 366, h: 30 } }], focus: { focused: true, rect: { x: 8, y: 520, w: 366, h: 30 }, innerHeight: 714, vv: { h: 714, top: 0 } } };
  // As recorded on iOS 27: Safari's WebView element spans the whole screen while the page starts 62 pt down, below the
  // address bar. The focused input's native twin (y 582 = 520 + 62) gives that offset.
  const twin = '<XCUIElementTypeTextField type="XCUIElementTypeTextField" name="Message" label="Message" value="" enabled="true" visible="true" accessible="true" x="8" y="582" width="366" height="30"/>';
  const fake = await fakeAppium(simctl.sim, { web: page, safari: true, keyboard: KEYBOARD, extra: twin });
  // The keyboard frame comes from the native tree: its source carries the keyboard once the input was tapped.
  const raw = {
    targets: { web: { baseUrl: "http://localhost:5173", devices: { ios: { name: "iPhone 17" } }, writeProtection: { kind: "wiremock", url: "http://127.0.0.1:8080" } } },
    matrix: { web: [], "mobile-web": [{ device: "iPhone 17", engine: ["ios-simulator"], theme: ["light"] }] },
    screens: [{ key: "chat", route: "/" }],
  };
  const { config } = resolveConfig(raw, {});
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-safari-"));
  try {
    assert.ok(usesDeviceEngines(config));
    const device = (engine) => createDeviceBrowserDriver({ root, config, engine, client: createAppiumClient({ url: fake.url }), run: simctl.run, guard: okGuard, sleep: noSleep });
    const driver = createEngineRouter({ web: () => assert.fail("no Playwright needed"), device });
    const { results } = await runAudit({ root, config, driver, platform: "web" });
    assert.deepEqual(results.errors, []);
    assert.deepEqual(results.combos, ["mobile-web-iphone-17-ios-simulator-light"]);
    const kb = results.findings.filter((f) => f.rule === "keyboard-cover");
    assert.equal(kb.length, 1, "the field ends at 550 px; the keyboard's top is at 590 pt on screen, 528 px in the page");
    assert.equal(kb[0].confidence, 0.9);
    assert.equal(kb[0].instances[0].path, '[data-testid="msg"]', "the measured field is the page's first text input");
    const snap = JSON.parse(readFileSync(join(root, "ui-audit", "out", "snapshots", "chat--mobile-web-iphone-17-ios-simulator-light.json"), "utf8"));
    assert.equal(snap.keyboard.top, 528);
    assert.deepEqual(snap.viewport.safeArea, { top: 0, right: 0, bottom: 0, left: 0, emulated: false, real: true }, "Safari's own insets: 0 in a portrait tab");
    assert.equal(snap.viewport.dpr, 3);
    assert.equal(snap.combo.cls, "mobile-web:compact");
    const caps = fake.calls.find((c) => c.url === "/session").body.capabilities.alwaysMatch;
    assert.equal(caps.browserName, "Safari");
    assert.equal(fake.st.url, "http://localhost:5173/");
  } finally {
    await fake.close();
  }
});

test("device engines: combos without Playwright, no replay, router dispatch, adb reverse ports", async () => {
  const { config } = resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [], "mobile-web": [{ device: "Pixel 8", engine: ["android-emulator", "chromium"] }] }, screens: [{ key: "a", route: "/" }] }, {});
  assert.throws(() => mobileWebCombos(config, null), /needs Playwright's device descriptors/, "chromium still needs the descriptor");
  const only = resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [], "mobile-web": [{ device: "Pixel 8", engine: ["android-emulator"] }] }, screens: [{ key: "a", route: "/" }] }, {}).config;
  assert.deepEqual(mobileWebCombos(only, null).map((c) => [c.id, c.real]), [["mobile-web-pixel-8-android-emulator-light", true]]);
  assert.deepEqual(browsersFor(only), ["chromium"], "a device engine needs no Playwright browser");
  await assert.rejects(runAudit({ root: mkdtempSync(join(tmpdir(), "iae-ui-audit-")), config: only, driver: { devices: () => null, close: async () => {} }, mode: "replay", platform: "web" }), /cannot replay a fixture/);
  assert.deepEqual(reversePorts("http://localhost:3000/app"), [3000]);
  assert.deepEqual(reversePorts("https://127.0.0.1"), [443]);
  assert.deepEqual(reversePorts("http://staging.test:8080"), [], "only localhost is forwarded");
  assert.throws(() => resolveConfig({ targets: { web: { baseUrl: "x" } }, matrix: { "mobile-web": [{ device: "Pixel 8", engine: ["opera"] }] }, screens: [{ key: "a", route: "/" }] }, {}), ConfigError);
});

test("Chrome in the Android emulator: adb reverse, write protection through the device proxy, all undone at the end", async () => {
  const adbLog = [];
  const settings = { global: {} };
  let night = "no";
  const run = async (file, args) => {
    adbLog.push([file, ...args].join(" "));
    if (args[0] === "devices") return "List of devices attached\nemulator-5554\tdevice\n";
    const a = args[0] === "-s" ? args.slice(2) : args;
    if (a[0] === "reverse") return "";
    if (a[0] !== "shell") return "";
    const sh = a.slice(1);
    if (sh[0] === "cmd") {
      if (sh[3]) night = sh[3];
      return `Night mode: ${night}`;
    }
    if (sh[0] === "settings") {
      const [, op, ns, key, value] = sh;
      if (op === "get") return settings[ns]?.[key] ?? "null";
      if (op === "put") (settings[ns] ??= {})[key] = value;
      if (op === "delete") delete settings[ns]?.[key];
    }
    return "";
  };
  const page = { ...WEB_PAGE, viewport: { w: 412, h: 839, dpr: 2.625 }, scroll: { pageHeight: 839, scrollWidth: 412, overflowX: false }, focus: { focused: true, rect: { x: 8, y: 790, w: 366, h: 30 }, innerHeight: 839, vv: { h: 500, top: 0 } } };
  const fake = await fakeAppium({ contentSize: "large" }, { web: page, safari: true });
  const raw = { targets: { web: { baseUrl: "http://localhost:3000", devices: { android: { kind: "device", serial: "emulator-5554" } }, writeProtection: { kind: "mitmproxy", url: "http://127.0.0.1:8081" } } }, matrix: { web: [], "mobile-web": [{ device: "Pixel 8", engine: ["android-emulator"], theme: ["light"] }] }, screens: [{ key: "home", route: "/" }] };
  const { config } = resolveConfig(raw, {});
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-chrome-"));
  const guard = (g, safety, opts) => assertWriteProtection(g, safety, { ...opts, reachable: async () => true });
  try {
    const driver = createDeviceBrowserDriver({ root, config, engine: "android-emulator", client: createAppiumClient({ url: fake.url }), run, tools: { adb: "adb", emulator: "emulator" }, guard, sleep: noSleep });
    const { results } = await runAudit({ root, config, driver: createEngineRouter({ web: () => assert.fail("no Playwright"), device: () => driver }), platform: "web" });
    assert.deepEqual(results.errors, []);
    assert.ok(adbLog.includes("adb -s emulator-5554 reverse tcp:3000 tcp:3000"), "localhost:3000 reaches the host");
    assert.ok(adbLog.includes("adb -s emulator-5554 reverse --remove tcp:3000"), "and the forward is removed");
    assert.ok(adbLog.some((l) => /settings put global http_proxy 10\.0\.2\.2:8081/.test(l)), "Chrome's traffic goes through the mitmproxy");
    assert.equal(settings.global.http_proxy, undefined, "the proxy is unset again");
    const kb = results.findings.find((f) => f.rule === "keyboard-cover");
    assert.ok(kb, "the visual viewport shrank to 500 px; the field ends at 820 px");
    assert.equal(kb.confidence, 0.9);
    const caps = fake.calls.find((c) => c.url === "/session").body.capabilities.alwaysMatch;
    assert.equal(caps.browserName, "Chrome");
  } finally {
    await fake.close();
  }
});

// ---- config, doctor and the CLI ----

test("config: ios combos, ios screens and the schema of targets.ios", () => {
  const { config } = resolveConfig({ targets: { ios: { bundleId: "com.x" } }, matrix: { ios: [{ device: "iPhone 17", theme: ["light", "dark"], dynamicType: ["L", "AX5"], orientation: ["portrait", "landscape"] }] }, screens: [{ key: "home", deepLink: "x://home" }, { key: "info", intent: { action: "a" } }] }, {});
  const combos = iosCombos(config);
  assert.equal(combos.length, 8);
  assert.ok(combos.some((c) => c.id === "ios-iphone-17-dark-ax5-landscape" && c.clsExtra === "+dtAX5+landscape"));
  assert.equal(combos.find((c) => c.id === "ios-iphone-17-light").clsExtra, "");
  assert.deepEqual(iosScreens(config).map((s) => s.key), ["home"], "an Android intent is not an iOS screen");
  assert.throws(() => resolveConfig({ targets: { ios: { bundleId: "com.x", nope: 1 } }, screens: [{ key: "a", route: "/" }] }, {}), /unknown key nope/);
  assert.throws(() => resolveConfig({ targets: { ios: {} }, screens: [{ key: "a", route: "/" }] }, {}), /bundleId/);
  assert.throws(() => resolveConfig({ targets: { ios: { bundleId: "x" } }, matrix: { ios: [{ dynamicType: ["huge"] }] }, screens: [{ key: "a", route: "/" }] }, {}), ConfigError);
});

test("doctor ios names what is missing and reads only; off macOS it says so", async () => {
  const all = async (file, args) => {
    const k = [file, ...args].join(" ");
    if (k === "xcode-select -p") return "/Applications/Xcode.app/Contents/Developer";
    if (k === "xcrun xcodebuild -version") return "Xcode 27.1\nBuild version 27A9275";
    if (k === "xcrun simctl help") return "usage: simctl";
    if (k === "xcrun simctl list runtimes -j") return JSON.stringify({ runtimes: [{ name: "iOS 27.0", isAvailable: true, identifier: "com.apple.CoreSimulator.SimRuntime.iOS-27-0" }, { name: "watchOS 11.0", isAvailable: true }] });
    if (k === "xcrun simctl list devices available -j") return fx("simctl-devices.json");
    if (/appium/.test(file) && args[0] === "-v") return "4.0.2\n";
    if (/appium/.test(file)) return '{"xcuitest":{"version":"13.8.5"}}';
    throw new Error(`unexpected ${k}`);
  };
  const items = await iosDoctor({ run: all, platform: "darwin" });
  assert.ok(items.every((i) => i.ok), JSON.stringify(items.filter((i) => !i.ok)));
  assert.equal(items.find((i) => i.key === "ios-runtime").detail, "iOS 27.0");
  const none = await iosDoctor({ run: async () => { throw new Error("ENOENT"); }, platform: "darwin" });
  assert.deepEqual(none.filter((i) => !i.ok).map((i) => i.key), ["xcode", "simctl", "ios-runtime", "simulator", "appium", "xcuitest"]);
  assert.match(none.find((i) => i.key === "simulator").fix, /never creates one/);
  assert.deepEqual((await iosDoctor({ run: all, platform: "linux" })).map((i) => i.key), ["macos"]);
  const out = [];
  assert.equal(await main(["doctor", "ios"], { run: async () => { throw new Error("ENOENT"); }, hostPlatform: "darwin", out: (m) => out.push(m), err: () => {}, env: {} }), 2);
  assert.match(out.join("\n"), /missing xcode[\s\S]*Install nothing without asking/);
});

test("cli run --platform ios uses the ios driver; --boot on a web run needs a device engine", async () => {
  const p = project();
  writeFileSync(join(p.root, "ui-audit", "config.json"), JSON.stringify(p.raw));
  const simctl = fakeSimctl();
  const fake = await fakeAppium(simctl.sim);
  try {
    const out = [];
    const code = await main(["run", "--platform", "ios", "--root", p.root], { iosDriverFactory: (o) => driverFor({ ...p, config: o.config }, fake, simctl), out: (m) => out.push(m), err: () => {}, env: {} });
    assert.equal(code, 1);
    assert.match(out.join("\n"), /ui-audit \(ios\): \d+ findings/);
  } finally {
    await fake.close();
  }
  const w = project({ raw: { targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "a", route: "/" }] } });
  writeFileSync(join(w.root, "ui-audit", "config.json"), JSON.stringify(w.raw));
  const err = [];
  assert.equal(await main(["run", "--boot", "--root", w.root], { out: () => {}, err: (m) => err.push(m), env: {} }), 2);
  assert.match(err.join("\n"), /--boot is for --platform android or ios/);
});
