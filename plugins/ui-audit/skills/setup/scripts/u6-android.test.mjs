// U6: the android driver without a device. Appium is a fake W3C WebDriver server in this process (real HTTP through
// fetch), adb is a fake command runner that keeps the device's settings, and outputs are canned (fixtures/android/).
// Covers the Appium client, the adb parsers, finding and booting the emulator, the page-source tree, the write
// protection (fail closed), the run end to end with font-scale, orientation, contrast and jank, and the restore of
// every device setting, also after a crash.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readFileSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "android");
const fx = (f) => readFileSync(join(FIX, f), "utf8");
const { createAppiumClient, WebDriverError, W3C_ELEMENT_KEY } = await load("drivers/appium.mjs");
const adbMod = await load("drivers/adb.mjs");
const { parseDevices, parseDensity, parseSize, parseGfxinfo, parseLogcat, findDevice, sdkRoot, sdkTools, DeviceError } = adbMod;
const { toNodes, parseXml, hierarchyInfo, scaledSize } = await load("drivers/android-tree.mjs");
const { createAndroidDriver, locatorOf } = await load("drivers/android.mjs");
const { assertWriteProtection } = await load("core/native-guard.mjs");
const { SafetyError } = await load("core/safety.mjs");
const { resolveConfig, androidCombos, ConfigError } = await load("core/config.mjs");
const { runAudit } = await load("core/run.mjs");
const { encodePng, decodePng } = await load("core/png.mjs");
const { sampleTextColors, paintRects, dominantColor } = await load("core/sample.mjs");
const { androidDoctor, driverMismatch } = await load("core/doctor.mjs");
const { main } = await load("cli.mjs");
const { grownTextBreaks } = await load("rules/layout.mjs");

// ---- a fake Appium server ----

const LANDSCAPE = `<?xml version='1.0' encoding='UTF-8' standalone='yes' ?>
<hierarchy index="0" class="hierarchy" rotation="1" width="2262" height="1080">
  <android.widget.FrameLayout class="android.widget.FrameLayout" package="com.android.settings" bounds="[0,0][2400,1080]" displayed="true">
    <android.widget.TextView class="android.widget.TextView" package="com.android.settings" text="Force stop" resource-id="com.android.settings:id/force_stop" bounds="[2200,900][2500,980]" displayed="true" />
  </android.widget.FrameLayout>
</hierarchy>`;

function png(w, h, paint) {
  const data = Buffer.alloc(w * h * 4, 255);
  paint?.({ w, h, data });
  return encodePng({ w, h, data });
}

/** A fake Appium: answers from `device` (the fake adb's state) and records every command. */
async function fakeAppium(device, { failSource = false } = {}) {
  const calls = [];
  const shot = png(1080, 2400).toString("base64");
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
      if (failSource) return send({ error: "unknown error", message: "UiAutomator crashed" }, 500);
      if (device.settings.system.user_rotation === "1") return send(LANDSCAPE);
      return send(fx(device.settings.system.font_scale === "2" ? "app-info-2.0.xml" : "app-info-1.0.xml"));
    }
    if (u === "/screenshot") return send(shot);
    if (u === "/appium/settings") return send(null);
    if (u === "/contexts") return send(["NATIVE_APP"]);
    if (u === "/execute/sync") return send(json.script === "mobile: scrollGesture" ? false : null);
    if (u === "/element") {
      if (/Force stop/.test(json.value)) return send({ [W3C_ELEMENT_KEY]: "e-force" });
      if (/Notifications/.test(json.value)) return send({ [W3C_ELEMENT_KEY]: "e-notif" });
      return send({ error: "no such element", message: "not found" }, 404);
    }
    if (u === "/element/e-force/text") return send("Force stop");
    if (u === "/element/e-notif/text") return send("Notifications");
    if (/\/attribute\//.test(u)) return send("");
    if (/\/click$/.test(u)) return send(null);
    return send({ error: "unknown command", message: req.url }, 404);
  });
  await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
  return { url: `http://127.0.0.1:${server.address().port}`, calls, close: () => new Promise((ok) => server.close(ok)) };
}

// ---- a fake adb ----

function fakeAdb({ serials = ["emulator-5554"], avd = "Pixel_8_API_35", avds = ["Pixel_8_API_35"], settings } = {}) {
  const device = {
    settings: settings ?? { system: { font_scale: "1.0", accelerometer_rotation: "1", user_rotation: "0" }, global: { window_animation_scale: "1.0", transition_animation_scale: "1.0", animator_duration_scale: "1.0" } },
    night: "no",
    appLocales: "",
    log: [],
    serials: [...serials],
    spawned: [],
  };
  const run = async (file, args) => {
    device.log.push([file.split(/[\\/]/).pop(), ...args].join(" "));
    if (file.endsWith("emulator")) {
      if (args[0] === "-list-avds") return `${avds.join("\n")}\n`;
      return "Android emulator version 37.2.13.0";
    }
    if (args[0] === "devices") return `List of devices attached\n${device.serials.map((s) => `${s}\tdevice`).join("\n")}\n`;
    const a = args[0] === "-s" ? args.slice(2) : args;
    if (a[0] === "emu" && a[1] === "avd") return `${avd}\nOK\n`;
    if (a[0] === "emu" && a[1] === "kill") return "OK";
    if (a[0] === "install") return "Success";
    if (a[0] === "logcat") return a[1] === "-c" ? "" : fx("logcat.txt");
    if (a[0] !== "shell") return "";
    const sh = a.slice(1);
    if (sh[0] === "cmd" && sh[1] === "uimode") {
      if (sh[3]) device.night = sh[3];
      return `Night mode: ${device.night}`;
    }
    if (sh[0] === "cmd" && sh[1] === "locale") {
      if (device.appLocales === null) return "cmd: Can't find service: locale";
      if (sh[2] === "set-app-locales") device.appLocales = sh[4] === "--locales" ? sh[5] : "";
      return sh[2] === "get-app-locales" ? `Locales for ${sh[3]} for user 0 are [${device.appLocales}]` : "";
    }
    if (sh[0] === "settings") {
      const [, op, ns, key, value] = sh;
      if (op === "get") return device.settings[ns]?.[key] ?? "null";
      if (op === "put") (device.settings[ns] ??= {})[key] = value;
      if (op === "delete") delete device.settings[ns]?.[key];
      return "";
    }
    if (sh[0] === "wm") return sh[1] === "density" ? "Physical density: 420" : "Physical size: 1080x2400";
    if (sh[0] === "getprop") return sh[1] === "sys.boot_completed" ? "1" : "35";
    if (sh[0] === "pidof") return "4123";
    if (sh[0] === "dumpsys") return sh[3] === "reset" ? "" : fx("gfxinfo.txt");
    return "";
  };
  return { run, device };
}

const TOOLS = { adb: "adb", emulator: "emulator" };
const noSleep = async () => {};
const okGuard = async () => ({ kind: "wiremock", url: "http://127.0.0.1:8080", deviceProxy: null });

function project(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-android-"));
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  const raw = {
    targets: { android: { package: "com.android.settings", activity: ".Settings", device: { kind: "emulator", avd: "Pixel_8_API_35" }, writeProtection: { kind: "wiremock", url: "http://127.0.0.1:8080" }, ...extra.android } },
    matrix: { android: [{ device: "Pixel 8", theme: ["light"] }] },
    screens: extra.screens ?? [{ key: "app-info", intent: { action: "android.settings.APPLICATION_DETAILS_SETTINGS", uri: "package:com.android.settings" } }],
    ...extra.raw,
  };
  const { config, missing } = resolveConfig(raw, {});
  return { root, config, missing, raw };
}

// ---- Appium client ----

test("the Appium client speaks W3C WebDriver over fetch: session, source, screenshot, errors", async () => {
  const { device } = fakeAdb();
  const fake = await fakeAppium(device);
  try {
    const c = createAppiumClient({ url: fake.url });
    assert.equal((await c.status()).build.version, "4.0.2");
    const caps = await c.createSession({ platformName: "Android", "appium:automationName": "UiAutomator2" });
    assert.equal(caps["appium:automationName"], "UiAutomator2");
    assert.equal(c.sessionId, "s1");
    assert.match(await c.source(), /<hierarchy/);
    const img = decodePng(await c.screenshot());
    assert.deepEqual([img.w, img.h], [1080, 2400]);
    assert.deepEqual(fake.calls.find((x) => x.url === "/session").body.capabilities.firstMatch, [{}]);
    await assert.rejects(c.findElement("id", "missing"), (e) => e instanceof WebDriverError && e.error === "no such element");
    await c.mobile("deepLink", { url: "app://home", package: "com.example" });
    assert.deepEqual(fake.calls.at(-1).body, { script: "mobile: deepLink", args: [{ url: "app://home", package: "com.example" }] });
    await c.deleteSession();
    assert.equal(c.sessionId, null);
  } finally {
    await fake.close();
  }
  await assert.rejects(createAppiumClient({ url: "http://127.0.0.1:9" }).status(), (e) => e.error === "unreachable");
});

// ---- adb parsers ----

test("adb parsers: devices, density (override wins), size, gfxinfo, logcat (errors only, runtime noise dropped)", () => {
  assert.deepEqual(parseDevices(fx("devices.txt")), [{ serial: "emulator-5554", state: "device" }, { serial: "emulator-5556", state: "offline" }, { serial: "R58M12345", state: "unauthorized" }]);
  assert.equal(parseDensity(fx("wm-density.txt")), 480);
  assert.equal(parseDensity("Physical density: 420"), 420);
  assert.deepEqual(parseSize(fx("wm-size.txt")), { w: 1080, h: 2400 });
  const g = parseGfxinfo(fx("gfxinfo.txt"));
  assert.equal(g.frames, 59);
  assert.equal(g.janky, 53);
  assert.equal(g.jankyPercent, 89.83);
  assert.equal(g.p90, 450);
  assert.equal(g.deadlineMissed, 53);
  assert.equal(parseGfxinfo("No process found for: com.x"), null);
  const log = parseLogcat(fx("logcat.txt"));
  assert.deepEqual(log.map((l) => l.text.split(":")[0]), ["ziparchive", "OrdersRepository", "libc"]);
  assert.ok(log.every((l) => l.type === "error"));
  assert.ok(!log.some((l) => /jdwp/.test(l.text)), "the runtime's jdwp line is noise");
});

test("the SDK is found from ANDROID_HOME or the platform's default; tools fall back to PATH names", () => {
  const exists = (p) => p === "/sdk" || p.startsWith(join("/sdk", "platform-tools"));
  assert.equal(sdkRoot({ ANDROID_HOME: "/sdk" }, "linux", "/home/u", exists), "/sdk");
  assert.equal(sdkRoot({}, "darwin", "/Users/u", (p) => p === join("/Users/u", "Library", "Android", "sdk")), join("/Users/u", "Library", "Android", "sdk"));
  assert.equal(sdkRoot({}, "linux", "/home/u", () => false), null);
  const t = sdkTools("/sdk", "linux", exists);
  assert.equal(t.adb, join("/sdk", "platform-tools", "adb"));
  assert.equal(t.emulator, "emulator");
  assert.equal(sdkTools("/sdk", "win32", (p) => p.endsWith("adb.exe")).adb, join("/sdk", "platform-tools", "adb.exe"));
});

// ---- finding and booting the device ----

test("findDevice: the only device, a named running AVD, none or several (an error), never an unknown AVD", async () => {
  assert.deepEqual(await findDevice({ tools: TOOLS, run: fakeAdb().run }), { serial: "emulator-5554", booted: false });
  assert.deepEqual(await findDevice({ device: { avd: "Pixel_8_API_35" }, tools: TOOLS, run: fakeAdb().run }), { serial: "emulator-5554", booted: false });
  await assert.rejects(findDevice({ tools: TOOLS, run: fakeAdb({ serials: [] }).run }), (e) => e instanceof DeviceError && /no Android device is running; start an emulator \(Pixel_8_API_35\)/.test(e.message));
  await assert.rejects(findDevice({ tools: TOOLS, run: fakeAdb({ serials: ["emulator-5554", "emulator-5556"] }).run }), /2 Android devices are running/);
  await assert.rejects(findDevice({ device: { avd: "Tablet" }, tools: TOOLS, run: fakeAdb({ avds: ["Tablet"] }).run }), /not running; start it .* or run with --boot/);
  const { run, device } = fakeAdb({ serials: [], avds: ["Pixel_8_API_35"] });
  await assert.rejects(findDevice({ device: { avd: "Nope" }, boot: true, tools: TOOLS, run, spawnEmulator: () => assert.fail("must not boot") }), /no AVD named Nope .* never creates one/);
});

test("findDevice --boot starts the AVD, waits for boot_completed and reports it as booted", async () => {
  const { run, device } = fakeAdb({ serials: [] });
  const r = await findDevice({ device: { avd: "Pixel_8_API_35" }, boot: true, tools: TOOLS, run, wait: noSleep, spawnEmulator: (file, args) => {
    device.spawned.push([file, ...args].join(" "));
    device.serials.push("emulator-5554");
  } });
  assert.deepEqual(r, { serial: "emulator-5554", booted: true });
  assert.deepEqual(device.spawned, ["emulator -avd Pixel_8_API_35 -no-snapshot-save -no-boot-anim"]);
});

// ---- the element tree ----

test("the page source becomes Snapshot nodes in dp: roles, names, stable paths, states, masks", () => {
  const nodes = toNodes(fx("app-info-1.0.xml"), { density: 420 });
  const byText = (t) => nodes.find((n) => n.text === t);
  const storage = byText("1.12 MB used in internal storage");
  assert.equal(Math.round(storage.bounds.x), 24, "63 px at 420 dpi is 24 dp");
  assert.equal(Math.round(storage.bounds.w), 202);
  assert.equal(nodes.find((n) => n.path === 'button "Force stop"')?.role, "button");
  const archive = nodes.find((n) => n.text === "Archive");
  assert.equal(nodes[archive.parent].states.disabled, true, "a disabled button keeps its state");
  assert.ok(nodes.every((n) => typeof n.path === "string" && n.path.length), "every node has a path");
  assert.equal(new Set(nodes.map((n) => n.path)).size, nodes.length, "paths are unique");
  const xml = `<hierarchy rotation="0"><android.widget.LinearLayout class="android.widget.LinearLayout" clickable="true" bounds="[0,0][420,168]"><android.widget.TextView class="android.widget.TextView" resource-id="com.x:id/email" text="ada@example.com" bounds="[0,0][420,84]"/><android.widget.TextView class="android.widget.TextView" content-desc="Phone" text="+90 555" bounds="[0,84][420,168]"/></android.widget.LinearLayout></hierarchy>`;
  const masked = toNodes(xml, { density: 420, mask: ["id:email", "desc:Phone", "[data-pii]"] });
  assert.ok(!/ada@example|555/.test(JSON.stringify(masked)), "a masked view's text reaches neither its node nor its parent's name");
  assert.equal(masked[1].text, "\u2022".repeat(15), "same length, so measurements keep their size");
  assert.ok(masked[1].masked && masked[2].masked && !masked[0].masked);
  assert.deepEqual(hierarchyInfo(fx("app-info-1.0.xml")), { rotation: 0, width: 1080, height: 2400 }, "the window, system bars included");
  assert.deepEqual(hierarchyInfo(LANDSCAPE), { rotation: 1, width: 2400, height: 1080 });
  assert.equal(parseXml('<a x="1 &amp; 2 &#252;"/>').children[0].attrs.x, "1 & 2 ü");
  assert.equal(scaledSize(14, 2), 28);
  assert.ok(scaledSize(30, 2) < 60, "Android 14's nonlinear scaling grows large text less");
});

test("text cut off at font scale 2.0 is found by comparing the same text at both scales", () => {
  const snap = { viewport: { w: 411, h: 914 }, nodes: toNodes(fx("app-info-1.0.xml"), { density: 420 }) };
  const variant = { viewport: { w: 411, h: 914 }, nodes: toNodes(fx("app-info-2.0.xml"), { density: 420, fontScale: 2 }) };
  const hits = grownTextBreaks(snap, variant);
  assert.deepEqual(hits.map((h) => h.node.text), ["1.12 MB used in internal storage"], "the ellipsized summary, and nothing that fits");
  assert.equal(hits[0].confidence, 0.6);
});

test("contrast sampling: background is the most common colour, text the most different one; masks paint black", () => {
  const img = decodePng(png(40, 20, ({ w, data }) => {
    for (let y = 6; y < 14; y++) for (let x = 5; x < 35; x++) data.set([170, 170, 170, 255], (y * w + x) * 4);
  }));
  const c = sampleTextColors(img, { x: 0, y: 0, w: 40, h: 20 });
  assert.equal(c.background, "rgb(255, 255, 255)");
  assert.equal(c.color, "rgb(170, 170, 170)");
  assert.equal(sampleTextColors(decodePng(png(40, 20)), { x: 0, y: 0, w: 40, h: 20 }), null, "a flat box has no text colour");
  assert.equal(dominantColor(img, { x: 0, y: 0, w: 40, h: 20 }), "rgb(255, 255, 255)");
  paintRects(img, [{ x: 0, y: 0, w: 2, h: 2 }]);
  assert.deepEqual([...img.data.subarray(0, 4)], [0, 0, 0, 255]);
});

test("a step's tap target becomes a locator; text targets scroll into view", () => {
  assert.deepEqual(locatorOf("id:save", "com.x"), { using: "id", value: "com.x:id/save" });
  assert.deepEqual(locatorOf("desc:Close", "com.x"), { using: "accessibility id", value: "Close" });
  assert.match(locatorOf("text:Storage", "com.x").value, /UiScrollable.*scrollIntoView\(new UiSelector\(\)\.text\("Storage"\)\)/);
  assert.match(locatorOf("textContains:See all", "com.x").value, /textContains\("See all"\)/);
  assert.throws(() => locatorOf("#save", "com.x"), /native tap target/);
});

// ---- write protection: fail closed ----

test("write protection fails closed: missing, not allowed, unreachable, or no write stub refuses; a working one passes", async () => {
  const safety = { allowHosts: ["localhost", "127.0.0.1"] };
  const fetchOf = (routes) => async (url) => {
    const r = routes[new URL(url).pathname];
    if (r === undefined) throw new Error("ECONNREFUSED");
    return { ok: true, json: async () => r };
  };
  await assert.rejects(assertWriteProtection(null, safety), (e) => e instanceof SafetyError && /bypass the browser's write block/.test(e.message));
  await assert.rejects(assertWriteProtection({ kind: "wiremock", url: "https://api.example.com" }, safety), SafetyError);
  await assert.rejects(assertWriteProtection({ kind: "wiremock", url: "http://127.0.0.1:8080" }, safety, { fetchImpl: fetchOf({}) }), /does not answer/);
  await assert.rejects(assertWriteProtection({ kind: "wiremock", url: "http://127.0.0.1:8080" }, safety, { fetchImpl: fetchOf({ "/__admin/health": { status: "healthy" }, "/__admin/mappings": { mappings: [{ request: { method: "GET" } }] } }) }), /no stub for POST/);
  const ok = await assertWriteProtection({ kind: "wiremock", url: "http://127.0.0.1:8080" }, safety, { fetchImpl: fetchOf({ "/__admin/health": { status: "healthy" }, "/__admin/mappings": { mappings: [{ request: { method: "ANY" } }] } }) });
  assert.equal(ok.kind, "wiremock");
  assert.equal(ok.deviceProxy, null);
  await assert.rejects(assertWriteProtection({ kind: "mitmproxy", url: "http://127.0.0.1:8081" }, safety, { reachable: async () => false }), /mitmproxy .* does not answer/);
  const mitm = await assertWriteProtection({ kind: "mitmproxy", url: "http://127.0.0.1:8081" }, safety, { reachable: async () => true });
  assert.equal(mitm.deviceProxy, "10.0.2.2:8081", "the emulator reaches the host at 10.0.2.2");
});

// ---- the run end to end ----

function driverFor(p, fake, adb, extra = {}) {
  return createAndroidDriver({ root: p.root, config: p.config, client: createAppiumClient({ url: fake.url }), run: adb.run, tools: TOOLS, guard: okGuard, sleep: noSleep, ...extra });
}

test("an android run: font-scale 2.0 finds the cut-off text, orientation the landscape overflow; every setting is restored", async () => {
  const adb = fakeAdb();
  const before = JSON.parse(JSON.stringify(adb.device.settings));
  const fake = await fakeAppium(adb.device);
  const p = project();
  try {
    const { results, exitCode } = await runAudit({ root: p.root, config: p.config, missing: p.missing, driver: driverFor(p, fake, adb), platform: "android", generatedAt: "2026-12-16T00:00:00Z", now: "2026-12-16" });
    assert.equal(results.platform, "android");
    assert.equal(results.app, "com.android.settings");
    assert.deepEqual(results.errors, []);
    const rules = results.findings.map((f) => f.rule);
    const fs = results.findings.find((f) => f.rule === "font-scale");
    assert.match(fs.observation, /1\.12 MB used in internal storage.* cut off/);
    assert.equal(fs.gate, "error");
    assert.ok(rules.includes("orientation"), "Force stop runs off the landscape screen");
    assert.ok(rules.includes("jank"), "gfxinfo's 89.83% janky frames");
    assert.ok(rules.includes("console-error"), "logcat errors reach console-error");
    assert.ok(!rules.includes("small-target") || results.findings.filter((f) => f.rule === "small-target").every((f) => !/edge/.test(f.observation)));
    assert.equal(exitCode, 1, "a new error finding fails the gate");
    const snap = JSON.parse(readFileSync(join(p.root, "ui-audit", "out", "snapshots", "app-info--android-pixel-8-light.json"), "utf8"));
    assert.deepEqual(snap.viewport, { w: 411, h: 914, dpr: 2.625 });
    assert.equal(snap.combo.cls, "android:compact");
    assert.ok(existsSync(join(p.root, snap.screenshot.firstScreen)));
    // Restored: theme, font scale, animations, rotation are back; nothing is left to restore.
    assert.deepEqual(adb.device.settings, before);
    assert.equal(adb.device.night, "no");
    assert.ok(!existsSync(join(p.root, "ui-audit", "out", "android-restore.json")));
    assert.ok(adb.device.log.some((l) => /settings put global window_animation_scale 0/.test(l)), "animations were off during the run");
    assert.ok(fake.calls.some((c) => c.body?.script === "mobile: startActivity" && c.body.args[0].action === "android.settings.APPLICATION_DETAILS_SETTINGS"));
    assert.ok(fake.calls.some((c) => c.url === "/session/s1/appium/settings" && c.body.settings.includeExtraRenderingInfo === true), "text sizes are asked for");
    assert.ok(fake.calls.some((c) => c.method === "DELETE"), "the session is closed");
  } finally {
    await fake.close();
  }
});

test("rtl: the app alone is started in Arabic, a screen that does not mirror is one finding, and its language is put back", async () => {
  const adb = fakeAdb();
  adb.device.appLocales = "tr-TR";
  const fake = await fakeAppium(adb.device);
  const p = project({ raw: { app: { locale: "en-US", rtl: true } } });
  try {
    const { results } = await runAudit({ root: p.root, config: p.config, missing: p.missing, driver: driverFor(p, fake, adb), platform: "android" });
    assert.deepEqual(results.errors, []);
    const rtl = results.findings.filter((f) => f.rule === "rtl");
    assert.equal(rtl.length, 1, "one finding for the screen, not one per element");
    assert.match(rtl[0].observation, /Started in ar, the screen does not mirror/);
    const sets = adb.device.log.filter((l) => /set-app-locales/.test(l));
    assert.match(sets[0], /set-app-locales com\.android\.settings --locales ar$/);
    assert.equal(adb.device.appLocales, "tr-TR", "the language the app had is back");
    assert.ok(!adb.device.log.some((l) => /persist\.sys\.locale|system_locales/.test(l)), "the device's language is never touched");
  } finally {
    await fake.close();
  }
  // Not asked for: the app is not restarted. An Android without the setting: said, not guessed.
  const off = fakeAdb();
  const fake2 = await fakeAppium(off.device);
  const old = fakeAdb();
  old.device.appLocales = null;
  const fake3 = await fakeAppium(old.device);
  try {
    const p2 = project();
    await runAudit({ root: p2.root, config: p2.config, driver: driverFor(p2, fake2, off), platform: "android" });
    assert.ok(!off.device.log.some((l) => /set-app-locales/.test(l)));
    const p3 = project({ raw: { app: { rtl: true } } });
    const { results } = await runAudit({ root: p3.root, config: p3.config, driver: driverFor(p3, fake3, old), platform: "android" });
    assert.ok(!results.findings.some((f) => f.rule === "rtl"));
    assert.ok(!old.device.log.some((l) => /set-app-locales/.test(l)));
  } finally {
    await fake2.close();
    await fake3.close();
  }
});

test("a crash in the middle of a run still restores the device; a dark run measures the light twin", async () => {
  const adb = fakeAdb();
  const before = JSON.parse(JSON.stringify(adb.device.settings));
  const fake = await fakeAppium(adb.device, { failSource: true });
  const p = project({ raw: { matrix: { android: [{ theme: ["dark"] }] } } });
  try {
    await assert.rejects(runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, adb), platform: "android" }), /UiAutomator crashed/);
    assert.deepEqual(adb.device.settings, before);
    assert.equal(adb.device.night, "no", "the dark theme was put back");
  } finally {
    await fake.close();
  }
});

test("settings left by a crashed run are restored before anything changes; `restore android` does it by hand", async () => {
  const adb = fakeAdb({ settings: { system: { font_scale: "2", accelerometer_rotation: "0", user_rotation: "1" }, global: { window_animation_scale: "0", transition_animation_scale: "0", animator_duration_scale: "0" } } });
  const fake = await fakeAppium(adb.device);
  const p = project();
  const saved = { night: "no", fontScale: "1.0", animations: { window_animation_scale: "1.0", transition_animation_scale: "1.0", animator_duration_scale: "1.0" }, accelerometerRotation: "1", userRotation: "0" };
  mkdirSync(join(p.root, "ui-audit", "out"), { recursive: true });
  writeFileSync(join(p.root, "ui-audit", "out", "android-restore.json"), JSON.stringify({ serial: "emulator-5554", saved }));
  try {
    await runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, adb), platform: "android" });
    assert.equal(adb.device.settings.system.font_scale, "1.0");
    assert.equal(adb.device.settings.global.window_animation_scale, "1.0");
  } finally {
    await fake.close();
  }
  // A run killed while the app was in Arabic: its language comes back too.
  const adb1 = fakeAdb();
  adb1.device.appLocales = "ar";
  const fake1 = await fakeAppium(adb1.device);
  writeFileSync(join(p.root, "ui-audit", "out", "android-restore.json"), JSON.stringify({ serial: "emulator-5554", saved: { appLocales: { package: "com.android.settings", locales: "" } } }));
  try {
    await runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake1, adb1), platform: "android" });
    assert.equal(adb1.device.appLocales, "");
  } finally {
    await fake1.close();
  }
  // By hand: cli.mjs restore android.
  const adb2 = fakeAdb({ settings: { system: { font_scale: "2" }, global: {} } });
  writeFileSync(join(p.root, "ui-audit", "config.json"), JSON.stringify(p.raw));
  writeFileSync(join(p.root, "ui-audit", "out", "android-restore.json"), JSON.stringify({ serial: "emulator-5554", saved: { fontScale: "1.0" } }));
  const out = [];
  assert.equal(await main(["restore", "android", "--root", p.root], { run: adb2.run, out: (m) => out.push(m), err: () => {}, env: {} }), 0);
  assert.equal(adb2.device.settings.system.font_scale, "1.0");
  assert.match(out.join("\n"), /restored the settings of emulator-5554/);
  assert.ok(!existsSync(join(p.root, "ui-audit", "out", "android-restore.json")));
});

test("without working write protection a live run refuses before the device is touched (fail closed)", async () => {
  const adb = fakeAdb();
  const p = project();
  const driver = createAndroidDriver({ root: p.root, config: p.config, client: createAppiumClient({ url: "http://127.0.0.1:9" }), run: adb.run, tools: TOOLS, sleep: noSleep, guard: async () => {
    throw new SafetyError("the WireMock at http://127.0.0.1:8080 does not answer");
  } });
  await assert.rejects(runAudit({ root: p.root, config: p.config, driver, platform: "android" }), SafetyError);
  assert.deepEqual(adb.device.log, [], "no adb command ran");
  // The real check, with nothing listening: refused too.
  const p2 = project({ android: { writeProtection: { kind: "wiremock", url: "http://127.0.0.1:9" } } });
  const d2 = createAndroidDriver({ root: p2.root, config: p2.config, client: createAppiumClient({ url: "http://127.0.0.1:9" }), run: adb.run, tools: TOOLS, sleep: noSleep });
  await assert.rejects(runAudit({ root: p2.root, config: p2.config, driver: d2, platform: "android" }), /does not answer/);
  assert.deepEqual(adb.device.log, []);
});

test("a step never taps a neverClick control; a readable, safe label is tapped", async () => {
  const adb = fakeAdb();
  const fake = await fakeAppium(adb.device);
  const p = project({ screens: [{ key: "stop", intent: { action: "android.settings.APPLICATION_DETAILS_SETTINGS" }, steps: [{ tap: "text:Force stop" }] }, { key: "notif", intent: { action: "android.settings.APPLICATION_DETAILS_SETTINGS" }, steps: [{ tap: "text:Notifications" }] }], raw: { safety: { neverClick: ["Force stop"] } } });
  try {
    const { results } = await runAudit({ root: p.root, config: p.config, driver: driverFor(p, fake, adb), platform: "android" });
    const stop = results.errors.find((e) => e.screen === "stop");
    assert.equal(stop.kind, "safety");
    assert.match(stop.message, /matches safety.neverClick "Force stop"; not tapping/);
    assert.ok(!fake.calls.some((c) => c.url === "/session/s1/element/e-force/click"), "never clicked");
    assert.ok(fake.calls.some((c) => c.url === "/session/s1/element/e-notif/click"));
  } finally {
    await fake.close();
  }
});

test("config: android combos, native screens, and the schema of targets.android", () => {
  const { config } = resolveConfig({ targets: { android: { package: "com.x" } }, matrix: { android: [{ device: "Pixel 8", theme: ["light", "dark"], fontScale: [1, 1.3], orientation: ["portrait", "landscape"] }] }, screens: [{ key: "home", deepLink: "app://home" }] }, {});
  const ids = androidCombos(config).map((c) => c.id);
  assert.equal(ids.length, 8);
  assert.ok(ids.includes("android-pixel-8-dark-fs1.3-landscape"));
  assert.equal(androidCombos(config).find((c) => c.id === "android-pixel-8-light").clsExtra, "");
  assert.throws(() => resolveConfig({ targets: { android: { package: "com.x" } }, screens: [{ key: "home" }] }, {}), /give a route or discover \(web\), or a deep link or steps \(native\)/);
  assert.throws(() => resolveConfig({ targets: { android: { package: "com.x", nope: 1 } }, screens: [{ key: "a", route: "/" }] }, {}), (e) => e instanceof ConfigError && /unknown key nope/.test(e.message));
  assert.throws(() => resolveConfig({ targets: { android: { package: "com.x", writeProtection: { kind: "squid", url: "x" } } }, screens: [{ key: "a", route: "/" }] }, {}), /must be one of "wiremock", "mitmproxy"/);
  const { config: c2 } = resolveConfig({ targets: { android: { package: "com.x", deepLinks: { home: "app://home" } } }, screens: [{ key: "home" }] }, {});
  assert.equal(c2.screens[0].key, "home", "a targets.android.deepLinks entry makes a screen native");
});

// ---- doctor and the CLI ----

test("doctor android names what is missing and reads only", async () => {
  const all = async (file, args) => {
    if (/appium/.test(file) && args[0] === "-v") return "4.0.2\n";
    if (/appium/.test(file)) return '{"uiautomator2":{"version":"10.4.1","installed":true}}';
    if (file === "java") return 'openjdk version "25.0.4.1" 2026-08-18';
    if (args[0] === "version") return "Android Debug Bridge version 1.0.41";
    if (args[0] === "-version") return "Android emulator version 37.2.13.0";
    if (args[0] === "-list-avds") return "INFO    | Storing crashdata\nPixel_8_API_35\n";
    throw new Error("unexpected");
  };
  const exists = (p) => p === "/sdk" || /platform-tools|emulator/.test(p);
  const items = await androidDoctor({ run: all, env: { ANDROID_HOME: "/sdk" }, platform: "linux", exists });
  assert.ok(items.every((i) => i.ok), JSON.stringify(items.filter((i) => !i.ok)));
  assert.equal(items.find((i) => i.key === "avd").detail, "Pixel_8_API_35", "emulator log lines are not AVDs");
  // Drivers from UiAutomator2 9 and XCUITest 13 on do not load in Appium 3 or older.
  const old = await androidDoctor({ run: (f, args) => (/appium/.test(f) && args[0] === "-v" ? Promise.resolve("3.1.0") : all(f, args)), env: { ANDROID_HOME: "/sdk" }, platform: "linux", exists });
  const bad = old.filter((i) => !i.ok);
  assert.deepEqual(bad.map((i) => i.key), ["uiautomator2"]);
  assert.match(bad[0].detail, /10\.4\.1: needs Appium 4, found 3\.1\.0/);
  assert.match(bad[0].fix, /4\.x/);
  for (const [k, d, a, ok] of [["uiautomator2", "8.1.0", "3.1.0", true], ["xcuitest", "12.22.3", "3.1.0", true], ["xcuitest", "13.8.5", "3.1.0", false], ["xcuitest", "13.8.5", "4.0.2", true], ["xcuitest", "installed", "3.1.0", true], ["xcuitest", null, null, true]])
    assert.equal(driverMismatch(k, d, a) === null, ok, `${k} ${d} on ${a}`);
  const none = await androidDoctor({ run: async () => { throw new Error("ENOENT"); }, env: {}, platform: "linux", exists: () => false });
  assert.deepEqual(none.filter((i) => !i.ok).map((i) => i.key), ["appium", "uiautomator2", "java", "android-sdk", "adb", "emulator", "avd"]);
  assert.match(none.find((i) => i.key === "avd").fix, /never creates one/);
  const out = [];
  assert.equal(await main(["doctor", "android"], { run: async () => { throw new Error("ENOENT"); }, out: (m) => out.push(m), err: () => {}, env: {} }), 2);
  assert.match(out.join("\n"), /missing appium[\s\S]*Install nothing without asking/);
});

test("cli run --platform android uses the android driver; web-only flags are refused", async () => {
  const p = project();
  writeFileSync(join(p.root, "ui-audit", "config.json"), JSON.stringify(p.raw));
  const adb = fakeAdb();
  const fake = await fakeAppium(adb.device);
  try {
    const out = [];
    const code = await main(["run", "--platform", "android", "--root", p.root], { androidDriverFactory: (o) => driverFor({ ...p, config: o.config }, fake, adb), out: (m) => out.push(m), err: () => {}, env: {} });
    assert.equal(code, 1);
    assert.match(out.join("\n"), /ui-audit \(android\): \d+ findings/);
  } finally {
    await fake.close();
  }
  const err = [];
  assert.equal(await main(["run", "--platform", "android", "--replay", "--root", p.root], { out: () => {}, err: (m) => err.push(m), env: {} }), 2);
  assert.match(err.join("\n"), /web only/);
  assert.equal(await main(["run", "--platform", "ios", "--root", p.root], { out: () => {}, err: () => {}, env: {} }), 2);
});
