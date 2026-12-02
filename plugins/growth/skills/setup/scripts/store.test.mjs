// growth's store profile: the setup contract, and the store-lint and deeplink-check scripts as setup renders them.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
}
function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-growth-store-"));
  put(root, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] } });
  for (const [rel, content] of Object.entries(files)) put(root, rel, content);
  return root;
}
const EXPO = { dependencies: { expo: "54.0.0", react: "19.1.0", "react-native": "0.81.0" } };

const expoPlan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": EXPO, "store.config.json": { configVersion: 0, apple: { info: {} } } }));
async function load(rel) {
  const file = join(mkdtempSync(join(tmpdir(), "iae-growth-tpl-")), rel.split("/").pop());
  writeFileSync(file, expoPlan.actions.find((a) => a.rel === rel).content);
  return import(pathToFileURL(file).href);
}
const sl = await load(".github/scripts/store-lint.mjs");
const dl = await load(".github/scripts/deeplink-check.mjs");

// ---------- setup contract ----------

test("an Expo app gets the store profile: rule, store scripts only, store settings, publish guards, store-lint step", () => {
  assert.deepEqual(expoPlan.profiles, ["store", "ux"]);
  const rels = expoPlan.actions.map((a) => a.rel);
  assert.ok(rels.includes(".claude/rules/growth/store-listing.md"));
  assert.ok(rels.includes(".github/scripts/store-lint.mjs") && rels.includes(".github/scripts/deeplink-check.mjs"));
  assert.ok(!rels.includes(".github/scripts/seo-check.mjs") && !rels.includes(".claude/rules/growth/seo.md"), "an app without a website gets no site scripts");
  const cfg = JSON.parse(expoPlan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(Object.keys(cfg.growth).sort(), ["deepLinks", "store"]);
  assert.deepEqual(cfg.verify.fast, [{ name: "store-lint", run: "node .github/scripts/store-lint.mjs" }]);
  assert.ok(cfg.guardedCommands.some((g) => g.pattern.includes("metadata:push")));
  assert.ok(expoPlan.notes.some((n) => n.includes("fastlane supply")), "the fastlane hint (owner decision 3)");
  assert.ok(!expoPlan.notes.some((n) => n.includes("seo:check")), "no site advice for an app without a website");
});

test("a website gets no store scripts; a store-lint step needs store metadata; a fastlane project gets no hint", () => {
  const site = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": { dependencies: { next: "16.0.0" } } }));
  assert.deepEqual(site.profiles, ["site", "ux"]);
  assert.ok(!site.actions.some((a) => a.rel === ".github/scripts/store-lint.mjs"));
  assert.ok(!site.notes.some((n) => n.includes("deeplinks:check")));
  const bare = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": EXPO, "fastlane/Fastfile": "lane :x do\nend\n" }));
  const cfg = JSON.parse(bare.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.fast ?? [], []);
  assert.ok(!bare.notes.some((n) => n.includes("fastlane supply")));
  const native = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": { name: "x" }, "fastlane/metadata/android/en-US/title.txt": "Habitly" }));
  assert.deepEqual(native.profiles, ["store"], "detected from fastlane metadata alone");
});

// ---------- store-lint ----------

const GOOD_APPLE = { title: "Habitly", subtitle: "Streaks you can pause", keywords: ["tracker", "routine", "goals", "daily planner"], promoText: "New: pause a streak when life happens.", description: "Build habits that last.", releaseNotes: "Bug fixes." };
function lintFiles(files, store = {}) {
  const root = project({ "package.json": EXPO, ".claude/ideal-agentic-env.json": { growth: { store } }, ...files });
  const r = sl.run(["--json"], root);
  return { ...r, errors: r.result.errors.map((e) => `${e.rule} ${e.where}`), warnings: r.result.warnings.map((w) => `${w.rule} ${w.where}`) };
}
const fastlanePlay = (locale, f = {}) => ({
  [`fastlane/metadata/android/${locale}/title.txt`]: f.title ?? "Habitly: Habit Tracker",
  [`fastlane/metadata/android/${locale}/short_description.txt`]: f.short ?? "Build habits with streaks you can pause.",
  [`fastlane/metadata/android/${locale}/full_description.txt`]: f.full ?? "Habitly helps you build habits that last.\n",
  [`fastlane/metadata/android/${locale}/images/phoneScreenshots/1.png`]: "png",
  ...(f.changelog ? { [`fastlane/metadata/android/${locale}/changelogs/42.txt`]: f.changelog } : {}),
});

test("clean EAS and fastlane listings pass", () => {
  const r = lintFiles({ "store.config.json": { configVersion: 0, apple: { info: { "en-US": GOOD_APPLE, tr: { ...GOOD_APPLE, subtitle: "Ara verebileceğin seriler", keywords: ["alışkanlık", "rutin"] } } } }, ...fastlanePlay("en-US"), ...fastlanePlay("tr-TR") }, { locales: [] });
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.code, 0);
  assert.equal(r.result.listings, 4);
});

test("fields over the store limits are errors; Apple keywords count bytes and Play release notes 500 characters", () => {
  const r = lintFiles({
    "store.config.json": { apple: { info: { "en-US": { ...GOOD_APPLE, title: "Habitly - The Habit Tracker For Everyone", promoText: "x".repeat(171), keywords: ["çalışma", "öğrenme", "günlük", "alışkanlıklar", "hedefler", "ilerleme", "motivasyon", "odaklanma", "üretkenlik", "şık"] } } } },
    ...fastlanePlay("en-US", { short: "y".repeat(81), changelog: "z".repeat(501) }),
  });
  for (const e of ["limit store.config.json apple.info.en-US", "limit fastlane/metadata/android/en-US", "limit fastlane/metadata/android/en-US/changelogs/42.txt"]) assert.ok(r.errors.includes(e), `${e} in ${r.errors}`);
  const messages = r.result.errors.map((e) => e.message).join("\n");
  assert.match(messages, /name is 40 characters \(limit 30\)/);
  assert.match(messages, /promoText is 171 characters/);
  assert.match(messages, /keywords are 103 bytes \(limit 100 bytes/, "90 characters, but Turkish letters take two bytes");
  assert.match(messages, /shortDescription is 81 characters \(limit 80\)/);
});

test("repeated words, comma spacing and two-letter keywords are errors (fastlane deliver keywords.txt)", () => {
  const r = lintFiles({
    "fastlane/metadata/en-US/name.txt": "Habitly Habit Tracker",
    "fastlane/metadata/en-US/subtitle.txt": "Daily habit streaks",
    "fastlane/metadata/en-US/keywords.txt": "tracker, routine,goals,goals,ai",
    "fastlane/metadata/en-US/description.txt": "Build habits.",
    "fastlane/screenshots/en-US/1.png": "png",
  });
  const messages = r.result.errors.map((e) => `${e.rule}: ${e.message}`);
  assert.ok(messages.some((m) => m.startsWith('repeat: "habit" appears in both name and subtitle')), messages.join("\n"));
  assert.ok(messages.some((m) => m.startsWith('repeat: "tracker" appears in both name and keywords')));
  assert.ok(messages.some((m) => m.startsWith('repeat: "goals" appears twice in keywords')));
  assert.ok(messages.some((m) => m.startsWith("keyword-spacing:")));
  assert.ok(messages.some((m) => m.startsWith('keyword-short: keyword "ai"')));
  assert.ok(!messages.some((m) => m.includes('"the"')), "stop words may repeat");
});

test("configured locales need a listing and the required fields", () => {
  const r = lintFiles({ "store.config.json": { apple: { info: { "en-US": { ...GOOD_APPLE, description: "" } } } } }, { locales: ["en-US", "tr"] });
  assert.ok(r.errors.includes("required store.config.json apple.info.en-US"));
  assert.ok(r.errors.includes("required apple tr"));
});

test("Firebase Dynamic Links in the app source are an error", () => {
  const r = lintFiles({ "store.config.json": { apple: { info: { "en-US": GOOD_APPLE } } }, "src/share.ts": 'export const link = "https://habitly.page.link/invite";\n', "node_modules/x/index.js": "https://old.page.link/x" });
  assert.deepEqual(r.errors, ["dynamic-links src/share.ts"]);
});

test("warnings: missing screenshots, promotional text that repeats keywords, extras over their limits; store.config.js is noted", () => {
  const r = lintFiles({
    "store.config.json": { apple: { info: { "en-US": { ...GOOD_APPLE, promoText: "Tracker routine goals daily planner" } } } },
    ...fastlanePlay("en-US"),
    "fastlane/metadata/android/de-DE/title.txt": "Habitly",
    "fastlane/metadata/android/de-DE/short_description.txt": "Gewohnheiten aufbauen.",
    "fastlane/metadata/android/de-DE/full_description.txt": "Gewohnheiten.",
    "store.extras.json": { events: [{ name: "Thirty day streak challenge for everyone", shortDescription: "s", longDescription: "l" }], customPages: [{ store: "apple", promoText: "p".repeat(171) }, { store: "play", title: "t".repeat(31) }] },
  });
  assert.deepEqual(r.errors, []);
  for (const w of ["promo-keywords store.config.json apple.info.en-US", "screenshots fastlane/metadata/android/de-DE", "extras-limit store.extras.json events[0]", "extras-limit store.extras.json customPages[0]", "extras-limit store.extras.json customPages[1]"]) assert.ok(r.warnings.includes(w), `${w} in ${r.warnings}`);
  const js = lintFiles({ "store.config.js": "module.exports = {}" });
  assert.ok(js.result.notes.some((n) => n.includes("store.config.js")));
  assert.equal(lintFiles({ "store.config.json": "{ nope" }).code, 1);
});

// ---------- deeplink-check ----------

const APP = {
  expo: {
    ios: { bundleIdentifier: "com.example.habitly", appleTeamId: "ABCDE12345", associatedDomains: ["applinks:example.com"] },
    android: { package: "com.example.habitly", intentFilters: [{ action: "VIEW", autoVerify: true, data: [{ scheme: "https", host: "example.com", pathPrefix: "/invite" }], category: ["BROWSABLE", "DEFAULT"] }] },
  },
};
const FP = "AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89:AB:CD:EF:01:23:45:67:89";
const AASA = { applinks: { details: [{ appIDs: ["ABCDE12345.com.example.habitly"], components: [{ "/": "/invite/*" }, { "/": "/admin/*", exclude: true }] }] } };
const ASSETLINKS = [{ relation: [ "delegate_permission/common.handle_all_urls"], target: { namespace: "android_app", package_name: "com.example.habitly", sha256_cert_fingerprints: [FP] } }];

async function linkCheck({ app = APP, aasa = AASA, assetlinks = ASSETLINKS, paths = ["/invite/abc"], hosts = ["example.com"], args = [] } = {}) {
  const root = project({ "app-config.json": app, ".claude/ideal-agentic-env.json": { growth: { deepLinks: { hosts, paths } } } });
  if (aasa !== null) put(root, "public/.well-known/apple-app-site-association", typeof aasa === "string" ? aasa : JSON.stringify(aasa));
  if (assetlinks !== null) put(root, "public/.well-known/assetlinks.json", JSON.stringify(assetlinks));
  const r = await dl.run(["--json", "--app-config", "app-config.json", "--dir", "public", "--sha256", FP.toLowerCase().replace(/:/g, ""), ...args], root);
  return { ...r, errors: r.result?.errors.map((e) => `${e.rule} ${e.where}`) ?? [] };
}

test("matching association files pass", async () => {
  const r = await linkCheck();
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.result.warnings, []);
  assert.equal(r.code, 0);
});

test("missing or invalid files and a missing app id, package or fingerprint are errors", async () => {
  assert.ok((await linkCheck({ aasa: null })).errors.includes("missing example.com/.well-known/apple-app-site-association"));
  assert.ok((await linkCheck({ aasa: "{ not json" })).errors.includes("not-json example.com/.well-known/apple-app-site-association"));
  assert.ok((await linkCheck({ aasa: { applinks: { details: [{ appIDs: ["OTHER12345.com.example.habitly"], components: [{ "/": "/*" }] }] } } })).errors.includes("app-missing example.com/.well-known/apple-app-site-association"));
  assert.ok((await linkCheck({ assetlinks: [{ ...ASSETLINKS[0], target: { ...ASSETLINKS[0].target, package_name: "com.other" } }] })).errors.includes("app-missing example.com/.well-known/assetlinks.json"));
  assert.ok((await linkCheck({ assetlinks: [{ ...ASSETLINKS[0], target: { ...ASSETLINKS[0].target, sha256_cert_fingerprints: ["00:11"] } }] })).errors.includes("fingerprint example.com/.well-known/assetlinks.json"));
});

test("declared linkable paths must be covered on both platforms; configured hosts must be in the app", async () => {
  const r = await linkCheck({ paths: ["/invite/abc", "/admin/x", "/records/1"], hosts: ["example.com", "app.example.com"] });
  assert.ok(r.errors.includes("path example.com/.well-known/apple-app-site-association"));
  assert.ok(r.errors.includes("path android.intentFilters (example.com)"));
  assert.ok(r.errors.includes("host ios.associatedDomains"));
  assert.ok(r.errors.includes("host android.intentFilters"));
  assert.equal(r.result.errors.filter((e) => e.rule === "path" && e.message.startsWith("/invite")).length, 0);
  const none = await linkCheck({ paths: [] });
  assert.ok(none.result.notes.some((n) => n.includes("growth.deepLinks.paths is empty")));
});

test("matching helpers: AASA components and paths, Android path kinds, fingerprints", () => {
  assert.equal(dl.aasaCovers({ paths: ["NOT /invite/admin", "/invite/*"] }, "/invite/admin"), false);
  assert.equal(dl.aasaCovers({ paths: ["NOT /invite/admin", "/invite/*"] }, "/invite/a1"), true);
  assert.equal(dl.aasaCovers({ components: [{ "/": "/r/?" }] }, "/r/1"), true);
  assert.equal(dl.filterCovers({ paths: [{ kind: "pathPattern", value: "/g/.*/play" }] }, "/g/42/play"), true);
  assert.equal(dl.filterCovers({ paths: [{ kind: "path", value: "/a" }] }, "/a/b"), false);
  assert.equal(dl.filterCovers({ paths: [] }, "/anything"), true);
  assert.equal(dl.normalizeFingerprint("ab cd:ef"), "AB:CD:EF");
});

test("--live reads the hosts, reports redirects and a non-JSON content type", async () => {
  const server = createServer((req, res) => {
    if (req.url === "/.well-known/apple-app-site-association") {
      res.writeHead(301, { location: "https://www.example.com/.well-known/apple-app-site-association" });
      return res.end();
    }
    res.writeHead(200, { "content-type": "text/plain" });
    res.end(JSON.stringify(ASSETLINKS));
  });
  await new Promise((r) => server.listen(0, "127.0.0.1", r));
  try {
    const root = project({ "app-config.json": APP });
    const r = await dl.run(["--json", "--app-config", "app-config.json", "--live", "--base-url", `http://127.0.0.1:${server.address().port}`, "--sha256", FP], root);
    assert.deepEqual(r.result.errors.map((e) => e.rule), ["redirect"]);
    assert.deepEqual(r.result.warnings.map((w) => w.rule), ["content-type"]);
  } finally {
    server.close();
  }
});

test("deeplink-check usage problems exit 2; a missing team id or fingerprint is a warning", async () => {
  const root = project({});
  assert.equal((await dl.run([], root)).code, 2);
  assert.match((await dl.run(["--app-config", "missing.json", "--dir", "public"], root)).lines[0], /missing\.json does not exist/);
  put(root, "app.json", { expo: { ios: { bundleIdentifier: "com.x", associatedDomains: ["applinks:example.com"] } } });
  assert.match((await dl.run([], root)).lines[0], /--dir/);
  const r = await linkCheck({ app: { expo: { ...APP.expo, ios: { ...APP.expo.ios, appleTeamId: undefined } } }, args: [] });
  assert.ok(r.result.warnings.some((w) => w.rule === "team-id"));
  assert.deepEqual(r.errors, []);
});
