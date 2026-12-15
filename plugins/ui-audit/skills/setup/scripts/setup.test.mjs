// /ui-audit:setup applies stack.json with the shared setup code: the engine as managed files (ADR-0008), the
// config draft, ui-audit/.gitignore, the path-scoped rule and the notes that ask before adding Playwright and axe.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apply } from "./scaffold-lib.mjs";
import { ENGINE_PREFIX, load, setupPlan, webProject } from "./engine.mjs";

test("setup installs the engine as managed files, the config draft, the gitignore and the rule", () => {
  const root = webProject();
  const plan = setupPlan(root);
  assert.deepEqual(plan.profiles, ["web"]);
  const created = plan.actions.filter((a) => a.action === "create").map((a) => a.rel);
  for (const rel of ["cli.mjs", "core/run.mjs", "core/safety.mjs", "core/privacy.mjs", "core/replay.mjs", "core/record.mjs", "core/suppressions.mjs", "core/auth.mjs", "drivers/web.mjs", "drivers/web-collect.mjs", "rules/index.mjs"]) assert.ok(created.includes(`${ENGINE_PREFIX}${rel}`), rel);
  for (const rel of ["ui-audit/config.json", "ui-audit/.gitignore", ".claude/rules/ui-audit/ui-audit.md"]) assert.ok(created.includes(rel), rel);
  for (const a of plan.actions.filter((x) => x.rel.startsWith(ENGINE_PREFIX))) assert.match(a.content.split("\n").slice(0, 2).join("\n"), /Managed by ui-audit \d+\.\d+\.\d+ \(ideal-agentic-env\)/, a.rel);
  assert.ok(!plan.actions.some((a) => a.rel.startsWith("ui-audit/out")), "setup writes no output");
  const gitignore = plan.actions.find((a) => a.rel === "ui-audit/.gitignore").content;
  assert.match(gitignore, /^out\/$/m);
  assert.match(gitignore, /^auth\/$/m);
  assert.match(gitignore, /^\*\.raw\.har$/m);
  // The CI gate is a managed workflow (ADR-0008) with this repository's action pins.
  const gate = plan.actions.find((a) => a.rel === ".github/workflows/ui-audit-gate.yml");
  assert.equal(gate?.action, "create");
  assert.match(gate.content, /Managed by ui-audit \d+\.\d+\.\d+ \(ideal-agentic-env\)/);
  assert.match(gate.content, /cli\.mjs run --replay --start --summary "\$GITHUB_STEP_SUMMARY"/);
  for (const line of gate.content.split("\n").filter((l) => /^\s*- uses: /.test(l))) assert.match(line, /@[0-9a-f]{40} # v\d/, line);
  const rule = plan.actions.find((a) => a.rel === ".claude/rules/ui-audit/ui-audit.md").content;
  assert.match(rule, /- "ui-audit\/\*\*"/);
});

test("setup asks before adding Playwright and axe, and says nothing when they are there", () => {
  const missing = setupPlan(webProject()).notes.join("\n");
  assert.match(missing, /Ask before adding it: npm install -D @playwright\/test --before \d{4}-\d{2}-\d{2}/);
  assert.match(missing, /@axe-core\/playwright/);
  const present = setupPlan(webProject({ pkg: { devDependencies: { "@playwright/test": "1.65.1", "@axe-core/playwright": "4.14.1" } } })).notes.join("\n");
  assert.doesNotMatch(present, /npm install -D/);
  assert.match(present, /cli\.mjs init/);
});

test("a second setup changes nothing; --refresh leaves unedited engine files current and an edited one alone", () => {
  const root = webProject();
  apply(root, setupPlan(root).actions);
  assert.deepEqual(setupPlan(root).actions.filter((a) => a.action !== "skip"), []);
  const edited = join(root, ENGINE_PREFIX, "core/report.mjs");
  writeFileSync(edited, "// a local change\n");
  const refresh = setupPlan(root, { refresh: true }).actions.find((a) => a.rel === `${ENGINE_PREFIX}core/report.mjs`);
  assert.equal(refresh.action, "skip");
  assert.match(refresh.note, /without a managed marker|edited by hand/);
});

test("a project without a web framework gets nothing", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-none-"));
  writeFileSync(join(root, "package.json"), JSON.stringify({ name: "api", dependencies: { fastify: "5.0.0" } }));
  const plan = setupPlan(root);
  assert.deepEqual(plan.actions, []);
  assert.match(plan.notes[0], /no matching profile/);
});

test("Playwright and axe are resolved from the project root; a project without them gets a clear message", async () => {
  const { resolvePlaywright, resolveAxe, AXE_TAGS } = await load("drivers/web.mjs");
  const root = webProject();
  assert.throws(() => resolvePlaywright(root), /Add @playwright\/test as a devDependency \(ask first/);
  assert.equal(resolveAxe(root), null);
  assert.deepEqual(AXE_TAGS, ["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"]);
});
