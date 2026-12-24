import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check, easProfile, facts, manifestPermissions } from "./store-check.mjs";
import { ANDROID, BY_HAND, CHECKED, IOS, PERMISSIONS, SOURCES } from "./store-facts.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "store-check.mjs");
const TODAY = "2026-12-24";
const P = (n) => `android.permission.${n}`;
const GOOD = {
  platforms: ["ios", "android"], targetSdk: 36, minify: true, permissions: [P("INTERNET")], removed: [], libraries: {},
  deploymentTarget: "16.4", infoPlist: { ITSAppUsesNonExemptEncryption: false, NSCameraUsageDescription: "Scans the barcode of a medicine box." }, privacyManifest: true, xcodeImage: "macos-tahoe-26.2-xcode-26.3",
};
const run = (change = {}, opts = {}) => check({ ...GOOD, ...change }, { today: TODAY, ...opts });
const found = (results, level) => results.filter((r) => r.level === level);

test("a good configuration leaves only the questions for a person", () => {
  const r = run();
  assert.deepEqual([...found(r, "fail"), ...found(r, "warn")], []);
  assert.ok(found(r, "ask").some((q) => /trader status/.test(q.text) && q.store === "Play"));
  assert.ok(r.every((x) => x.source.startsWith("https://")));
});

test("an old target API, iOS version or Xcode image fails with its own source", () => {
  const one = (change) => {
    const f = found(run(change), "fail");
    assert.equal(f.length, 1, JSON.stringify(f));
    return f[0];
  };
  assert.deepEqual([one({ targetSdk: 35 }).source, one({ deploymentTarget: "12.4" }).source, one({ xcodeImage: "macos-sequoia-15.6-xcode-16.4" }).source], [SOURCES.targetApi, SOURCES.appleUpcoming, SOURCES.appleUpcoming]);
  assert.match(one({ targetSdk: 35 }).text, /targets API 35; since 2026-08-31 .* 36/);
  assert.equal(found(run({ xcodeImage: "latest" }), "fail").length, 0);
  assert.equal(found(run({ targetSdk: null }), "warn").length, 1);
});

test("a restricted permission fails until it is declared; a library's is named", () => {
  const own = found(run({ permissions: [P("READ_SMS")] }), "fail");
  assert.match(own[0].text, /READ_SMS needs a declaration.*SMS Retriever/);
  assert.equal(own[0].source, SOURCES.permissions);
  assert.deepEqual(found(run({ permissions: [P("READ_SMS")] }, { declared: [P("READ_SMS")] }), "fail"), []);
  const lib = { libraries: { [P("READ_MEDIA_IMAGES")]: "some-gallery" } };
  assert.match(found(run(lib), "fail")[0].text, /added by some-gallery.*blockedPermissions/);
  assert.deepEqual(found(run({ ...lib, removed: [P("READ_MEDIA_IMAGES")] }), "fail"), [], "blocked in the app config");
});

test("a rule that starts later warns first, and fails from its day on", () => {
  const f = { permissions: [P("ACCESS_FINE_LOCATION")] };
  assert.match(found(run(f), "warn")[0].text, /from 2027-01-27 needs a declaration/);
  assert.equal(found(run(f, { today: "2027-01-27" }), "fail").length, 1);
  assert.equal(run({ permissions: [P("READ_CONTACTS")] }).filter((r) => /READ_CONTACTS/.test(r.text)).length, 0, "only from target API 37");
  assert.equal(found(run({ permissions: [P("READ_CONTACTS")], targetSdk: 37 }), "warn").length, 1);
});

test("iOS texts, encryption, privacy manifest and R8 warn", () => {
  const w = (change) => found(run(change), "warn").map((r) => r.text).join("\n");
  assert.match(w({ minify: false }), /R8/);
  assert.match(w({ privacyManifest: false }), /privacyManifests/);
  assert.match(w({ infoPlist: {} }), /usesNonExemptEncryption/);
  assert.match(w({ infoPlist: { ITSAppUsesNonExemptEncryption: false, NSCameraUsageDescription: "Allow $(PRODUCT_NAME) to access your camera" } }), /default text/);
  assert.match(found(run({ infoPlist: { ITSAppUsesNonExemptEncryption: false, NSCameraUsageDescription: " " } }), "fail")[0].text, /is empty/);
  assert.equal(run({ platforms: ["ios"], targetSdk: 30 }).filter((r) => r.store === "Play").length, 0, "an app for one store");
});

test("facts older than 60 days say so", () => {
  const day = (n) => new Date(Date.parse(CHECKED) + n * 86_400_000).toISOString().slice(0, 10);
  assert.equal(run({}, { today: day(60) }).filter((r) => /last checked/.test(r.text)).length, 0);
  assert.equal(run({}, { today: day(61) }).filter((r) => /last checked/.test(r.text)).length, 1);
});

test("every fact has an official source and a real date", () => {
  for (const x of [...PERMISSIONS, ...BY_HAND, ...Object.values(ANDROID), ...Object.values(IOS)]) {
    assert.match(x.source, /^https:\/\/(developer\.(android|apple)\.com|support\.google\.com)\//);
    if (x.since) assert.ok(/^\d{4}-\d{2}-\d{2}$/.test(x.since) && !Number.isNaN(Date.parse(x.since)), x.since);
  }
});

test("build profiles inherit; a library manifest is read without its comments and removals", () => {
  const eas = { build: { base: { env: { A: "1", B: "1" }, ios: { image: "x-xcode-16.4" } }, production: { extends: "base", env: { B: "2" } } } };
  assert.deepEqual([easProfile(eas, "production").env, easProfile(eas, "production").ios.image], [{ A: "1", B: "2" }, "x-xcode-16.4"]);
  assert.deepEqual(easProfile({ build: { a: { extends: "a" } } }, "a").env, {}, "a loop ends");
  const xml = '<manifest><!-- <uses-permission android:name="c"/> --><uses-permission android:name="a" />\n<uses-permission\n android:name="b" tools:node="remove"/></manifest>';
  assert.deepEqual(manifestPermissions(xml), { kept: ["a"], removed: ["b"] });
});

/** A project whose installed expo prints `introspected`, as `expo config --type introspect --json` does. */
function project({ introspected = {}, files = {} } = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-store-"));
  const all = {
    "package.json": { name: "x", dependencies: { "@a/maps": "1" } },
    "node_modules/expo/bin/cli": `console.log("a config that logs");console.log(JSON.stringify({ ...${JSON.stringify(introspected)}, name: process.env.APP_NAME }, null, 2));`,
    "node_modules/react-native/gradle/libs.versions.toml": 'minSdk = "24"\ntargetSdk = "36"\n',
    "node_modules/@a/maps/android/src/main/AndroidManifest.xml": `<manifest><uses-permission android:name="${P("ACCESS_BACKGROUND_LOCATION")}"/></manifest>`,
    ...files,
  };
  for (const [rel, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}
const cli = (root, ...args) => spawnSync(process.execPath, [SCRIPT, "--app", root, "--today", TODAY, ...args], { encoding: "utf8" });

test("the command reads the app, its libraries and accepted declarations", () => {
  const bad = cli(project());
  assert.equal(bad.status, 1, bad.stderr);
  assert.match(bad.stdout, /target API 36[\s\S]*FAIL Play: android\.permission\.ACCESS_BACKGROUND_LOCATION \(added by @a\/maps\)/);
  const ok = cli(project({ files: { ".claude/ideal-agentic-env.json": { store: { declared: [P("ACCESS_BACKGROUND_LOCATION")] } } } }));
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  const props = { _internal: { modResults: { android: { gradleProperties: [{ type: "property", key: "android.targetSdkVersion", value: "35" }] } } } };
  assert.match(cli(project({ introspected: props })).stdout, /FAIL Play: the app targets API 35/, "expo-build-properties wins over React Native's default");
});

test("a wrong call or project exits 2, never green", () => {
  const eas = { "eas.json": { build: { preview: {} } } };
  assert.equal(cli(project({ files: eas })).status, 2);
  assert.match(cli(project({ files: eas })).stderr, /no build profile "production"/);
  assert.equal(cli(mkdtempSync(join(tmpdir(), "iae-store-"))).status, 2);
  assert.equal(cli(project(), "--nope").status, 2);
  assert.equal(cli(project({ files: { "node_modules/expo/bin/cli": "process.exit(3)" } })).status, 2);
});

test("facts() finds a permission the app config blocks", () => {
  const root = project();
  const f = facts(root, { _internal: { modResults: { android: { manifest: { manifest: { "uses-permission": [{ $: { "android:name": P("ACCESS_BACKGROUND_LOCATION"), "tools:node": "remove" } }] } } } } } });
  assert.deepEqual([f.permissions, f.removed], [[], [P("ACCESS_BACKGROUND_LOCATION")]]);
  assert.equal(check(f, { today: TODAY }).filter((r) => r.level === "fail").length, 0);
});
