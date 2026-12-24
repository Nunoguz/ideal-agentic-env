// Offers of a platform maker's plugin (ADR-0035): which projects get one, the catalog comparison, and the reviewed list.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { bootstrap, render } from "./bootstrap.mjs";
import { detect } from "./scaffold.mjs";
import { CATALOG, engineRoots, isEngineGenerated, MAKER_PLUGINS, makerOffers } from "./maker-plugins.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const UNREAL = "unreal-engine-skills-for-claude-code";

function folder(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-maker-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}
const catalog = (plugins) => folder({ [`plugins/marketplaces/${CATALOG}/.claude-plugin/marketplace.json`]: { plugins } });
const UNITY = { "ProjectSettings/ProjectVersion.txt": "m_EditorVersion: 6000.3.2f1\n", "Assets/Player.cs": "", "Assembly-CSharp.csproj": "<Project />", "game.sln": "" };

process.env.CLAUDE_CONFIG_DIR = folder({});

test("a Unity or Unreal project gets its maker's plugin offered and is not taken for a .NET project", () => {
  const unity = folder(UNITY);
  const unreal = folder({ "Shooter.uproject": "{}", "Shooter.sln": "", "Source/Shooter.Target.cs": "", "Intermediate/ProjectFiles/Automation.csproj": "<Project />" });
  assert.deepEqual(detect(unity).stacks, []);
  assert.deepEqual(detect(unreal).stacks, []);
  for (const [root, name] of [[unity, "unity"], [unreal, UNREAL]]) {
    const r = bootstrap(root, { detect: true, noInstall: true, dryRun: true });
    assert.deepEqual(r.makerPlugins.map((m) => m.name), [name]);
    assert.match(render(r), new RegExp(`optional, not installed.*${name}`));
    assert.ok(!r.plugins.includes(name), "an offer never enters the plugin set");
    assert.ok(!r.manual.some((m) => m.includes(name)), "and no command installs it");
  }
});

test("a game in a subfolder is found, and a .NET server beside it is still a .NET project", () => {
  const root = folder({ ...Object.fromEntries(Object.entries(UNITY).map(([k, v]) => [`game/${k}`, v])), "server/Api.csproj": "<Project />", "server/Api.sln": "" });
  const d = detect(root);
  assert.deepEqual(d.engines, { unity: ["game/"], unreal: [], xcode: [] });
  assert.deepEqual(d.stacks, ["stack-dotnet"]);
  assert.equal(d.info.sln, "server/Api.sln", "the generated solution is not the one verify builds");
});

test("other projects get no offer", () => {
  for (const files of [
    { "api.sln": "", "src/Api.csproj": "<Project />" },
    { "package.json": { dependencies: { three: "0.180.0", phaser: "4" } } },
    { "Assets/logo.png": "", "ProjectVersion.txt": "1" },
    { "package.json": { dependencies: { expo: "58" } }, "ios/App.xcodeproj/project.pbxproj": "" },
    { "package.json": {}, "apps/mobile/package.json": { dependencies: { "react-native": "0.88" } }, "apps/mobile/ios/App.xcworkspace/contents.xcworkspacedata": "" },
    { "pubspec.yaml": "name: app\n", "ios/Runner.xcodeproj/project.pbxproj": "" },
  ]) {
    const root = folder(files);
    assert.deepEqual(makerOffers(root, detect(root).engines), []);
  }
  assert.deepEqual(detect(folder({ "api.sln": "", "src/Api.csproj": "<Project />" })).stacks, ["stack-dotnet"]);
});

test("a native Xcode project gets Apple's plugin offered; one that Unity exported does not", () => {
  for (const files of [{ "App.xcodeproj/project.pbxproj": "", "App.xcodeproj/project.xcworkspace/contents.xcworkspacedata": "" }, { "ios/App.xcworkspace/contents.xcworkspacedata": "", "server/package.json": { dependencies: { fastify: "5" } } }]) {
    const root = folder(files);
    const d = detect(root);
    assert.equal(d.engines.xcode.length, 1);
    assert.deepEqual(makerOffers(root, d.engines).map((m) => m.name), ["xcode"]);
  }
  const unity = detect(folder({ ...UNITY, "Builds/iOS/Unity-iPhone.xcodeproj/project.pbxproj": "" }));
  assert.deepEqual(unity.engines.xcode, []);
  assert.deepEqual(unity.stacks, [], "the export does not make it a stack-mobile project either");
});

test("Apple's plugin is compared by the installed Xcode's build, not by the catalog", () => {
  const state = (build) => makerOffers(folder({}), { unity: [], unreal: [], xcode: [""] }, folder({}), () => build)[0].catalog;
  assert.equal(state("27A9275"), "reviewed");
  assert.equal(state("27B1"), "changed");
  assert.equal(state(undefined), "unknown");
});

test("an enabled plugin is not offered again", () => {
  const root = folder({ ...UNITY, ".claude/settings.json": { enabledPlugins: { [`unity@${CATALOG}`]: true } } });
  assert.deepEqual(makerOffers(root, detect(root).engines), []);
});

test("the offer says whether the catalog still holds the version we read", () => {
  const engines = { unity: [""], unreal: [] };
  const state = (dir) => makerOffers(folder({}), engines, dir)[0].catalog;
  assert.equal(state(folder({})), "unknown");
  assert.equal(state(catalog([])), "unknown");
  assert.equal(state(catalog([{ name: "unity", source: { sha: MAKER_PLUGINS[0].reviewed } }])), "reviewed");
  assert.equal(state(catalog([{ name: "unity", source: { sha: "0".repeat(40) } }])), "changed");
});

test("Windows paths work", () => {
  const roots = engineRoots(["game\\ProjectSettings\\ProjectVersion.txt"]);
  assert.deepEqual(roots.unity, ["game/"]);
  assert.ok(isEngineGenerated("game\\game.sln", roots));
  assert.ok(!isEngineGenerated("server\\Api.sln", roots));
});

test("the reviewed list and the code name the same plugins and versions", () => {
  const md = readFileSync(join(HERE, "..", "..", "plugins", "references", "official-plugins.md"), "utf8");
  const offered = md.split("## From a platform's own maker")[1].split("Not offered:")[0];
  const rows = [...offered.matchAll(/^\| `([^`]+)` .*?\| [^|]*?`([0-9a-f]{40}|27[A-Z][0-9]+)`, 20/gm)].map((m) => [m[1], m[2]]);
  assert.deepEqual(rows, MAKER_PLUGINS.map((p) => [p.name, p.reviewed]));
});
