// core:init v2 and core:plugins: one run detects, installs, scaffolds, runs every setup and verifies.
// Plugins resolve as siblings of core (this repository's plugins/ folder); the claude CLI is faked.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { chmodSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { bootstrap, desiredPlugins, render } from "./bootstrap.mjs";

function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-boot-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
  const git = (...a) => spawnSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...a], { cwd: root });
  git("init", "-q", "-b", "main");
  git("add", "-A");
  git("commit", "-q", "-m", "init", "--allow-empty");
  return root;
}

const NODE_API = { "package.json": { name: "api", scripts: { lint: "node -e 0" }, dependencies: { fastify: "5", pg: "8" } }, "package-lock.json": "{}" };

// Every test runs with its own Claude config, so the real registry is never read or written.
process.env.CLAUDE_CONFIG_DIR = mkdtempSync(join(tmpdir(), "iae-boot-config-"));
// The test projects are their own repositories: a CI run's pull-request context (base ref, event) does not apply.
for (const k of Object.keys(process.env)) if (/^GITHUB_(BASE_REF|HEAD_REF|EVENT_NAME|EVENT_PATH|REF|REF_NAME|SHA)$/.test(k)) delete process.env[k];

test("desired plugins: mandatory + enabled + detected + added - removed; mandatory cannot go", () => {
  const root = project({ ...NODE_API, ".claude/settings.json": { enabledPlugins: { "design@ideal-agentic-env": true, "other@elsewhere": true } } });
  assert.deepEqual(desiredPlugins(root, { detect: true }).plugins, ["core", "governance", "work-github", "stack-node", "data-sql", "design"]);
  assert.deepEqual(desiredPlugins(root, { add: ["devops-selfhosted"], remove: ["design"] }).plugins, ["core", "governance", "work-github", "devops-selfhosted"]);
  // growth is never detected, only picked, and its setup runs after the stacks' (its seo step follows their build).
  assert.deepEqual(desiredPlugins(root, { detect: true, add: ["growth", "stack-web"] }).plugins, ["core", "governance", "work-github", "stack-web", "stack-node", "data-sql", "design", "growth"]);
  // creative is never detected; picking it brings design (its dependency), whose setup runs first.
  const web = project({ "package.json": { name: "site", dependencies: { gsap: "^3.13.0" } } });
  assert.deepEqual(desiredPlugins(web, { add: ["creative"] }).plugins, ["core", "governance", "work-github", "design", "creative"]);
  assert.throws(() => desiredPlugins(web, { add: ["creative"], remove: ["design"] }), /design cannot be removed while creative stays/);
  assert.deepEqual(desiredPlugins(web, { remove: ["creative", "design"] }).plugins, ["core", "governance", "work-github"]);
  // ui-audit is never detected, only picked; its setup runs after design's and the stacks'.
  assert.deepEqual(desiredPlugins(web, { add: ["ui-audit", "design"] }).plugins, ["core", "governance", "work-github", "design", "ui-audit"]);
  // ai-features is never detected, only picked; its setup runs after governance's (the data inventory) and the stacks'.
  assert.deepEqual(desiredPlugins(root, { detect: true, add: ["ai-features"] }).plugins, ["core", "governance", "work-github", "stack-node", "data-sql", "design", "ai-features"]);
  // appsec is never detected, only picked; its header check has to run after the stacks' build.
  assert.deepEqual(desiredPlugins(root, { detect: true, add: ["appsec"] }).plugins, ["core", "governance", "work-github", "stack-node", "data-sql", "design", "appsec"]);
  // game is detected from Phaser; its check plays the build, so it comes after stack-web.
  const game = project({ "package.json": { name: "game", dependencies: { phaser: "4.3.0" }, devDependencies: { vite: "8" } } });
  assert.deepEqual(desiredPlugins(game, { detect: true }).plugins, ["core", "governance", "work-github", "stack-web", "design", "game"]);
  assert.throws(() => desiredPlugins(root, { remove: ["governance"] }), /cannot be removed/);
  assert.throws(() => desiredPlugins(root, { add: ["stack-cobol"] }), /unknown plugin/);
});

test("--detect and --add agree on detection; an --add run names the detected stacks it leaves out", () => {
  const site = project({ "package.json": { name: "site", dependencies: { react: "19", three: "0.180.0" }, devDependencies: { vite: "8" } } });
  const detectRun = bootstrap(site, { detect: true, noInstall: true, dryRun: true });
  const addRun = bootstrap(site, { add: ["creative"], noInstall: true, dryRun: true });
  assert.deepEqual(detectRun.detected, ["design", "stack-web"]);
  assert.deepEqual(addRun.detected, detectRun.detected, "both modes detect the same stacks");
  // --add stays an explicit pick: stack-web is not added behind the user's back, but the run says it was left out.
  assert.deepEqual(addRun.plugins, ["core", "governance", "work-github", "design", "creative"]);
  assert.ok(addRun.notes.some((n) => /detected but not in the plugin set: stack-web;/.test(n)), addRun.notes.join("\n"));
  assert.match(render(addRun), /detected: design, stack-web/);
  // Picked or removed on purpose, nothing is left to mention.
  const picked = bootstrap(site, { add: ["stack-web", "creative"], noInstall: true, dryRun: true });
  const removed = bootstrap(site, { add: ["creative"], remove: ["stack-web"], noInstall: true, dryRun: true });
  for (const r of [detectRun, picked, removed]) assert.ok(!r.notes.some((n) => /detected but not/.test(n)), r.notes.join("\n"));
});

test("one run sets the project up: scaffold, every setup, verify --fast; a second run changes nothing", () => {
  const root = project(NODE_API);
  const dry = bootstrap(root, { detect: true, noInstall: true, dryRun: true, owner: "@team" });
  assert.equal(existsSync(join(root, ".claude", "ideal-agentic-env.json")), false, "a dry run writes nothing");
  assert.deepEqual(dry.setups.map((s) => s.status), ["will run", "will run", "will run", "will run"]);

  const r = bootstrap(root, { detect: true, noInstall: true, owner: "@team" });
  assert.deepEqual(r.plugins, ["core", "governance", "work-github", "stack-node", "data-sql"]);
  assert.deepEqual(r.setups.map((s) => [s.plugin, s.status]), [["governance", "ok"], ["work-github", "ok"], ["stack-node", "ok"], ["data-sql", "ok"]]);
  assert.ok(existsSync(join(root, ".claude", "rules", "stack-node")) && existsSync(join(root, ".github", "workflows", "security.yml")));
  const settings = JSON.parse(readFileSync(join(root, ".claude", "settings.json"), "utf8"));
  assert.ok(settings.enabledPlugins["stack-node@ideal-agentic-env"] && settings.enabledPlugins["data-sql@ideal-agentic-env"]);
  assert.ok(r.verify.ok && !r.verify.empty, r.verify.tail);
  assert.ok(r.manual.some((m) => m === "claude plugin install stack-node@ideal-agentic-env --scope project"), "--no-install prints the commands");

  const again = bootstrap(root, { noInstall: true });
  assert.deepEqual(again.scaffold, []);
  assert.deepEqual(again.setups.flatMap((s) => s.changed), [], "idempotent");
  assert.match(render(r), /verify --fast: green/);
});

test("removing a plugin takes back its rules, CI blocks, verify steps and unedited managed files", () => {
  const root = project(NODE_API);
  bootstrap(root, { detect: true, noInstall: true });
  const script = join(root, ".github", "scripts", "migration-check.mjs");
  assert.ok(existsSync(script));
  const r = bootstrap(root, { remove: ["data-sql"], noInstall: true });
  assert.deepEqual(r.removed, ["data-sql"]);
  assert.equal(existsSync(join(root, ".claude", "rules", "data-sql")), false);
  assert.equal(existsSync(script), false, "an unedited managed script is removed");
  const cfg = JSON.parse(readFileSync(join(root, ".claude", "ideal-agentic-env.json"), "utf8"));
  assert.ok(!cfg.verify.fast.some((s) => s.name === "migrations"));
  const settings = JSON.parse(readFileSync(join(root, ".claude", "settings.json"), "utf8"));
  assert.equal(settings.enabledPlugins["data-sql@ideal-agentic-env"], undefined);
  assert.ok(!r.plugins.includes("data-sql"));
});

test("an edited managed file is kept and reported", () => {
  const root = project(NODE_API);
  bootstrap(root, { detect: true, noInstall: true });
  const script = join(root, ".github", "scripts", "migration-check.mjs");
  writeFileSync(script, `${readFileSync(script, "utf8")}\n// local change\n`);
  const r = bootstrap(root, { remove: ["data-sql"], noInstall: true });
  assert.ok(existsSync(script));
  assert.ok(r.kept.some((k) => /migration-check\.mjs \(edited by hand\)/.test(k)));
});

test("install: the claude CLI is called at project scope for each missing plugin", { skip: process.platform === "win32" }, () => {
  const root = project(NODE_API);
  const log = join(root, "..", `claude-calls-${Date.now()}.log`);
  const bin = join(mkdtempSync(join(tmpdir(), "iae-boot-bin-")), "claude");
  writeFileSync(bin, `#!/bin/sh\necho "$@" >> "${log}"\n`);
  chmodSync(bin, 0o755);
  process.env.CLAUDE_BIN = bin;
  try {
    const r = bootstrap(root, { add: ["stack-node"] });
    assert.deepEqual(r.installed, ["governance", "work-github", "stack-node"]);
    assert.deepEqual(readFileSync(log, "utf8").trim().split("\n"), [
      "plugin install governance@ideal-agentic-env --scope project",
      "plugin install work-github@ideal-agentic-env --scope project",
      "plugin install stack-node@ideal-agentic-env --scope project",
    ]);
    const removed = bootstrap(root, { remove: ["stack-node"] });
    assert.deepEqual(removed.removed, ["stack-node"]);
  } finally {
    delete process.env.CLAUDE_BIN;
  }
});

test("update: refreshes what the plugins manage, keeps what the project edited, verifies", async () => {
  const { update } = await import("./bootstrap.mjs");
  assert.throws(() => update(project({})), /run \/core:init first/);
  const root = project(NODE_API);
  bootstrap(root, { detect: true, noInstall: true });
  const rule = readdirSync(join(root, ".claude", "rules", "stack-node")).find((f) => f.endsWith(".md"));
  const rulePath = join(root, ".claude", "rules", "stack-node", rule);
  writeFileSync(rulePath, readFileSync(rulePath, "utf8").replace(/\n\n[\s\S]*$/, "\n\n# an older version of the rule\n"));
  const script = join(root, ".github", "scripts", "migration-check.mjs");
  writeFileSync(script, `${readFileSync(script, "utf8")}\n// local change\n`);

  const quality = join(import.meta.dirname, "../../quality/scripts/setup.mjs");
  assert.equal(spawnSync(process.execPath, [quality, "--target", root], { encoding: "utf8" }).status, 0);
  const check = join(root, ".github", "scripts", "quality-check.mjs");
  writeFileSync(check, `${readFileSync(check, "utf8")}\n// local change\n`);

  const r = update(root, { noInstall: true });
  const own = r.setups.shift();
  assert.deepEqual([own.plugin, own.status, own.changed], ["core", "ok", []]);
  assert.match(own.kept[0], /quality-check\.mjs \(edited by hand/);
  assert.deepEqual(r.plugins, ["core", "governance", "work-github", "stack-node", "data-sql"]);
  assert.deepEqual(r.setups.map((s) => [s.plugin, s.status]), [["governance", "ok"], ["work-github", "ok"], ["stack-node", "ok"], ["data-sql", "ok"]], JSON.stringify(r.setups));
  assert.equal(r.manual[0], "claude plugin marketplace update ideal-agentic-env");
  assert.ok(r.manual.includes("claude plugin install stack-node@ideal-agentic-env --scope project"), "a plugin this clone lacks is installed");
  const node = r.setups.find((s) => s.plugin === "stack-node");
  assert.ok(node.changed.includes(`update .claude/rules/stack-node/${rule}`), "an outdated rule is refreshed");
  assert.doesNotMatch(readFileSync(rulePath, "utf8"), /an older version/);
  const sql = r.setups.find((s) => s.plugin === "data-sql");
  assert.ok(sql.kept.some((k) => k.startsWith(".github/scripts/migration-check.mjs")), "an edited managed file is kept and reported");
  assert.match(readFileSync(script, "utf8"), /local change/);
  assert.ok(r.verify.ok, r.verify.tail);
  assert.match(render(r), /Commit the refreshed files/);
});

test("settings: a rewrite that only reorders keys gets the project's bytes back; a real change stays", async () => {
  const { keepSettingsBytes } = await import("./bootstrap.mjs");
  const path = join(mkdtempSync(join(tmpdir(), "iae-boot-settings-")), "settings.json");
  const before = `${JSON.stringify({ permissions: { allow: ["Bash(npm test)"] }, enabledPlugins: { "core@ideal-agentic-env": true } }, null, 2)}\n`;

  writeFileSync(path, JSON.stringify({ enabledPlugins: { "core@ideal-agentic-env": true }, permissions: { allow: ["Bash(npm test)"] } }, null, 4));
  assert.equal(keepSettingsBytes(path, before), true, "same content, other order: restored");
  assert.equal(readFileSync(path, "utf8"), before);

  const changed = JSON.stringify({ enabledPlugins: { "core@ideal-agentic-env": true, "growth@ideal-agentic-env": true }, permissions: { allow: ["Bash(npm test)"] } });
  writeFileSync(path, changed);
  assert.equal(keepSettingsBytes(path, before), false, "a plugin was added: Claude Code's version stays");
  assert.equal(readFileSync(path, "utf8"), changed);

  const reordered = JSON.stringify({ permissions: { allow: ["Bash(npm test)", "Bash(npm run lint)"].reverse() }, enabledPlugins: {} });
  writeFileSync(path, reordered);
  assert.equal(keepSettingsBytes(path, JSON.stringify({ permissions: { allow: ["Bash(npm test)", "Bash(npm run lint)"] }, enabledPlugins: {} })), false, "array order is content");

  writeFileSync(path, "{ not json");
  assert.equal(keepSettingsBytes(path, before), false, "unreadable JSON is left alone");
  assert.equal(keepSettingsBytes(path, null), false, "no file before: nothing to restore");
});

test("update: claude CLI rewrites that only reorder .claude/settings.json leave no diff", { skip: process.platform === "win32" }, async () => {
  const { update } = await import("./bootstrap.mjs");
  const root = project(NODE_API);
  bootstrap(root, { detect: true, noInstall: true });
  update(root, { noInstall: true }); // settle what the setups add, so only the CLI touches the file below
  const settings = join(root, ".claude", "settings.json");
  const before = readFileSync(settings, "utf8");

  // A fake claude that does what `plugin install` was seen doing: rewrite the file with its keys reordered.
  const log = join(root, "..", `claude-reorder-${Date.now()}.log`);
  const bin = join(mkdtempSync(join(tmpdir(), "iae-boot-bin-")), "claude");
  writeFileSync(
    bin,
    `#!${process.execPath}
const fs = require("node:fs");
fs.appendFileSync(${JSON.stringify(log)}, process.argv.slice(2).join(" ") + "\\n");
const p = ".claude/settings.json";
const s = JSON.parse(fs.readFileSync(p, "utf8"));
fs.writeFileSync(p, JSON.stringify(Object.fromEntries(Object.entries(s).reverse()), null, 4));
`,
  );
  chmodSync(bin, 0o755);
  process.env.CLAUDE_BIN = bin;
  try {
    const r = update(root, {});
    assert.deepEqual(r.manual, [], JSON.stringify(r.manual));
    assert.ok(readFileSync(log, "utf8").includes("plugin install stack-node@ideal-agentic-env --scope project"), "the fake CLI ran");
    assert.equal(readFileSync(settings, "utf8"), before);
  } finally {
    delete process.env.CLAUDE_BIN;
  }
});

test("CLAUDE.md: the scaffold names the required plugins; update tells an older project that the section is missing", async () => {
  const { update } = await import("./bootstrap.mjs");
  const root = project(NODE_API);
  bootstrap(root, { noInstall: true });
  const file = join(root, "CLAUDE.md");
  const text = readFileSync(file, "utf8");
  assert.match(text, /## Required plugins[\s\S]*claude plugin install core --marketplace Nunoguz\/ideal-agentic-env/);
  const constitution = readFileSync(new URL("../../../constitution.md", import.meta.url), "utf8");
  assert.ok(constitution.includes(/"(Engineering Constitution [^"]+)"/.exec(text)[1]), "the section names the constitution's real title");
  assert.equal(update(root, { noInstall: true }).notes, undefined);
  writeFileSync(file, text.replace("## Required plugins", "## Other"));
  const r = update(root, { noInstall: true });
  assert.match(render(r), /note CLAUDE\.md has no "## Required plugins" section/);
  rmSync(join(root, "REVIEW.md"));
  assert.match(render(update(root, { noInstall: true })), /note no REVIEW\.md.*--only REVIEW\.md/);
  assert.ok(!existsSync(join(root, "REVIEW.md")), "update only tells");
});
