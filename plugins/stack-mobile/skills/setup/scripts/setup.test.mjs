// stack-mobile's contract through the shared setup (shared/stack-lib.mjs is tested in scripts/).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { apply } from "./scaffold-lib.mjs";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-mobile-"));
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
  return root;
}
const DEPENDABOT = "version: 2\nupdates:\n  - package-ecosystem: github-actions\n    directory: /\n";
const repo = (mobileDeps, rootScripts = {}, extra = {}) =>
  project({
    "package.json": { name: "mono", workspaces: ["apps/*"], scripts: rootScripts, devDependencies: { prettier: "3.6.2" } },
    "package-lock.json": "{}",
    "apps/mobile/package.json": { name: "@acme/mobile", dependencies: mobileDeps },
    "apps/web/package.json": { name: "@acme/web", dependencies: { vue: "3.5.45" } },
    ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, format: [] },
    ...extra,
  });

test("react-native and expo apply to the mobile app only; the npm rule comes along", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, repo({ expo: "58.0.23", "react-native": "0.83.0", "expo-secure-store": "58.0.2" }));
  assert.deepEqual(plan.profiles, ["react-native (apps/mobile)", "expo (apps/mobile)", "npm"]);
  assert.ok(!/apps\/web/.test(plan.actions.find((a) => a.rel.endsWith("react-native.md")).content));
  assert.ok(!plan.notes.some((n) => /secure storage/.test(n)));
});

test("expo verify steps follow the root scripts; a missing secure store is a hint", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, repo({ expo: "58.0.23", "react-native": "0.83.0" }, { typecheck: "tsc -b", "expo:check": "x", "expo:export": "y" }));
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.fast.map((s) => s.name), ["typecheck", "install guard"]);
  assert.deepEqual(cfg.verify.full.map((s) => s.run), ["npm run expo:check", "npm run expo:export"]);
  assert.ok(plan.notes.some((n) => /secure storage/.test(n)));
  assert.ok(plan.notes.some((n) => /no "lint" script/.test(n)));
});

test("the EAS and Maestro guards land in the project config; e2e runs only with an e2e script and skips in CI", () => {
  const without = buildStackPlan(PLUGIN_ROOT, plugin, contract, repo({ expo: "58.0.23", "react-native": "0.83.0" }, { test: "jest" }));
  const cfg0 = JSON.parse(without.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg0.guardedCommands, contract.config.guardedCommands);
  assert.ok(cfg0.guardedCommands.length === 6 && cfg0.guardedCommands.every((g) => g.decision === "ask"));
  assert.ok(!cfg0.verify.full.some((s) => s.name === "e2e"));
  assert.ok(without.notes.some((n) => /no "e2e" script/.test(n)));
  assert.ok(without.notes.some((n) => /official Claude Code plugin.*paid EAS plan/.test(n)), "the optional Expo plugin is recommended");

  const withE2e = buildStackPlan(PLUGIN_ROOT, plugin, contract, repo({ expo: "58.0.23", "react-native": "0.83.0" }, { e2e: "maestro test .maestro --include-tags smoke" }));
  const step = JSON.parse(withE2e.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content).verify.full.find((s) => s.name === "e2e");
  assert.match(step.run.posix, /\$CI.*E2E_IN_CI.*npm run e2e/);
  assert.match(step.run.win32, /defined CI.*E2E_IN_CI.*npm run e2e/);
});

test("the e2e step's POSIX command skips in CI and runs locally", { skip: process.platform === "win32" }, () => {
  const root = project({ "package.json": { name: "app", scripts: { e2e: "echo ran-e2e" } } });
  const run = contract.verify.full.find((s) => s.name === "e2e").run.posix;
  const env = (extra) => ({ PATH: process.env.PATH, HOME: process.env.HOME, ...extra });
  const out = (extra) => spawnSync(run, { cwd: root, shell: true, encoding: "utf8", env: env(extra) }).stdout; // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true -- runs the plugin-owned verify command from stack.json, as scripts/verify.mjs does
  assert.match(out({ CI: "true" }), /e2e skipped/);
  assert.match(out({ CI: "true", E2E_IN_CI: "1" }), /ran-e2e/);
  assert.match(out({}), /ran-e2e/);
});

test("an Expo app's npm Dependabot entry ignores the packages the SDK pins; a second run is a no-op", () => {
  const root = repo({ expo: "58.0.23", "react-native": "0.83.0" }, {}, { ".github/dependabot.yml": DEPENDABOT });
  const first = buildStackPlan(PLUGIN_ROOT, plugin, contract, root);
  const dep = first.actions.find((a) => a.rel === ".github/dependabot.yml");
  assert.equal(dep.action, "merge");
  assert.ok(dep.content.startsWith(DEPENDABOT), "the existing entries stay as they are");
  const entry = dep.content.slice(DEPENDABOT.length);
  assert.match(entry, /^ {2}- package-ecosystem: npm\n[\s\S]*default-days: 14\n[\s\S]*update-types: \[minor, patch\]\n {4}# Expo pins these per SDK[^\n]*\n {4}ignore:\n/);
  for (const name of ["expo", "expo-*", "react", "react-dom", "react-native", "react-native-gesture-handler", "react-native-reanimated", "react-native-worklets"])
    assert.ok(entry.includes(`      - dependency-name: "${name}"\n`), `${name} is ignored`);
  assert.ok(!/dependency-name: "(prettier|typescript|vue)"/.test(entry), "packages Expo does not pin keep their updates");
  apply(first.root, first.actions);
  const second = buildStackPlan(PLUGIN_ROOT, plugin, contract, root);
  assert.equal(second.actions.find((a) => a.rel === ".github/dependabot.yml").note, "npm already configured");
});

test("a bare React Native app gets no ignore list; an npm entry from another plugin is never edited, only reported", () => {
  const bare = buildStackPlan(PLUGIN_ROOT, plugin, contract, repo({ "react-native": "0.83.0" }, {}, { ".github/dependabot.yml": DEPENDABOT }));
  const entry = bare.actions.find((a) => a.rel === ".github/dependabot.yml").content;
  assert.match(entry, /package-ecosystem: npm/);
  assert.ok(!/ignore:/.test(entry));

  const npmEntry = `${DEPENDABOT}  - package-ecosystem: npm\n    directory: "/"\n    ignore:\n      - dependency-name: expo\n      - dependency-name: 'react'\n`;
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, repo({ expo: "58.0.23", "react-native": "0.83.0" }, {}, { ".github/dependabot.yml": npmEntry }));
  const dep = plan.actions.find((a) => a.rel === ".github/dependabot.yml");
  assert.equal(dep.action, "skip");
  assert.match(dep.note, /npm already configured, but its entry does not ignore expo-\*, @expo\/\*, [\s\S]*react-native-worklets[\s\S]*by hand/);
  assert.ok(!/ignore (expo|react),/.test(dep.note), "names already ignored, quoted or not, are not reported");
});

const gameRepo = (mobileDeps, extra = {}) =>
  project({
    "package.json": { name: "mono", workspaces: ["apps/*", "packages/*"] },
    "package-lock.json": "{}",
    "apps/mobile/package.json": { name: "@acme/mobile", dependencies: mobileDeps },
    "packages/game-engine/package.json": { name: "@acme/game-engine" },
    ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, format: [] },
    ...extra,
  });

test("the game profile is detected from a game library and loads repo-wide, so the engine package gets it", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, gameRepo({ "react-native": "0.83.0", "chess.js": "1.4.0" }));
  assert.deepEqual(plan.profiles, ["react-native (apps/mobile)", "game", "npm"]);
  const rule = plan.actions.find((a) => a.rel === ".claude/rules/stack-mobile/game.md");
  assert.match(rule.content, /^---\npaths:\n {2}- "\*\*\/\*\.ts"\n {2}- "\*\*\/\*\.tsx"\n/);
  assert.match(rule.content, /seeded PRNG/);
});

test("the game profile is detected from engine files next to React Native, not from Skia or engine files alone", () => {
  const engine = { "packages/game-engine/src/index.ts": "export {};\n" };
  const withEngine = buildStackPlan(PLUGIN_ROOT, plugin, contract, gameRepo({ "react-native": "0.83.0" }, engine));
  assert.ok(withEngine.profiles.includes("game"));
  const appEngine = buildStackPlan(PLUGIN_ROOT, plugin, contract, gameRepo({ "react-native": "0.83.0" }, { "apps/mobile/src/game/engine.ts": "export {};\n" }));
  assert.ok(appEngine.profiles.includes("game"));

  const skia = buildStackPlan(PLUGIN_ROOT, plugin, contract, gameRepo({ "react-native": "0.83.0", "@shopify/react-native-skia": "2.2.0" }));
  assert.ok(!skia.profiles.includes("game"), "Skia alone is not a game signal");
  const genericEngine = buildStackPlan(PLUGIN_ROOT, plugin, contract, gameRepo({ "react-native": "0.83.0" }, { "apps/mobile/src/rules/engine/index.ts": "export {};\n" }));
  assert.ok(!genericEngine.profiles.includes("game"), "an engine folder outside a game path is not a game signal");
  const noRn = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": { name: "lib" }, "src/game/engine/index.ts": "export {};\n" }));
  assert.deepEqual(noRn.actions, []);
});

test("--profiles game opts a project in by hand and adds only the game rule", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, gameRepo({ "react-native": "0.83.0" }), { profiles: ["game"] });
  assert.deepEqual(plan.profiles, ["game"]);
  const rules = plan.actions.filter((a) => a.rel.startsWith(".claude/rules/stack-mobile/")).map((a) => a.rel);
  assert.deepEqual(rules, [".claude/rules/stack-mobile/game.md"]);
});

test("a project without React Native changes nothing", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": { name: "site", dependencies: { next: "16.0.0" } } }));
  assert.deepEqual(plan.actions, []);
});

// A fresh `create-expo-app` (SDK 58, default template): typecheck, lint and export as the template or an older
// setup left them, its .claude/settings.json and AGENTS.md (creative C7 Expo trial, S6-S8).
const expoApp = (scripts, extra = {}) =>
  project({
    "package.json": { name: "app", dependencies: { expo: "~58.1.3", "react-native": "0.88.2", "expo-secure-store": "~58.0.2" }, scripts },
    ".gitignore": "node_modules/\n.expo/\ndist/\nexpo-env.d.ts\n",
    ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, format: [] },
    ...extra,
  });

test("a fresh Expo template gets the first-run hints: typecheck without expo-env.d.ts, the first expo lint, the export folder, its settings and AGENTS.md", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, expoApp(
    { typecheck: "tsc --noEmit", lint: "expo lint", "expo:export": "npx expo export --platform ios --platform android --output-dir .expo-export" },
    { ".claude/settings.json": { enabledPlugins: { "expo@claude-plugins-official": true } }, "AGENTS.md": "Use EAS to build (`eas build`, `eas submit`).\n" },
  ));
  assert.ok(plan.notes.some((n) => /expo customize tsconfig\.json && tsc --noEmit/.test(n)), "plain tsc fails on a fresh clone");
  assert.ok(plan.notes.some((n) => /first expo lint .* installs eslint and eslint-config-expo/.test(n)));
  assert.ok(plan.notes.some((n) => /add \.expo-export\/ to \.gitignore/.test(n)));
  assert.ok(plan.notes.some((n) => /template enables Expo's official Claude Code plugin/.test(n)));
  assert.ok(!plan.notes.some((n) => /^optional: Expo publishes/.test(n)), "no second note about the same plugin");
  assert.ok(plan.notes.some((n) => /AGENTS\.md \(from the Expo template\)/.test(n)));
});

test("a set-up Expo app gets none of the first-run hints", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, expoApp(
    { typecheck: "expo customize tsconfig.json && tsc --noEmit", lint: "expo lint", "expo:export": "npx expo export --platform ios --platform android --output-dir dist" },
    { "eslint.config.js": "module.exports = [];\n" },
  ));
  for (const re of [/expo customize/, /first expo lint/, /\.expo-export/, /template enables/, /AGENTS\.md/]) assert.ok(!plan.notes.some((n) => re.test(n)), String(re));
  assert.ok(plan.notes.some((n) => /^optional: Expo publishes/.test(n)), "the optional plugin is still offered");
  const ignored = buildStackPlan(PLUGIN_ROOT, plugin, contract, expoApp({ "expo:export": "expo export --output-dir .expo-export" }, { ".gitignore": ".expo-export/\n" }));
  assert.ok(!ignored.notes.some((n) => /\.expo-export/.test(n)), "an ignored export folder needs no note");
});
