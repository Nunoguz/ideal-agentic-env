import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { buildPlan, detectSource } from "./setup.mjs";
import { apply } from "./scaffold-lib.mjs";

const SETUP = join(dirname(fileURLToPath(import.meta.url)), "setup.mjs");
const LABELS = join(dirname(fileURLToPath(import.meta.url)), "..", "labels.json");
const dir = () => mkdtempSync(join(tmpdir(), "iae-work-"));

test("creates the issue form and PBI folder, and adds the work source to existing config", () => {
  const root = dir();
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude/ideal-agentic-env.json"), JSON.stringify({ verify: { fast: [] } }));
  const plan = buildPlan(root, { source: "github" });
  apply(plan.root, plan.actions);
  assert.ok(existsSync(join(root, ".github/ISSUE_TEMPLATE/work-item.yml")));
  assert.ok(existsSync(join(root, "docs/pbi/README.md")));
  const cfg = JSON.parse(readFileSync(join(root, ".claude/ideal-agentic-env.json"), "utf8"));
  assert.deepEqual(cfg, { verify: { fast: [] }, work: { source: "github" } }, "existing keys untouched");
  assert.ok(buildPlan(root, { source: "pbi" }).actions.every((a) => a.action === "skip"), "an existing work source is never changed");
});

test("--review adds the Claude review workflow, pinned and fork-safe; without it nothing is written", () => {
  const plain = dir();
  assert.ok(!buildPlan(plain, { source: "github" }).actions.some((a) => a.rel === ".github/workflows/claude-review.yml"));
  const root = dir();
  const plan = buildPlan(root, { source: "github", review: true });
  apply(plan.root, plan.actions);
  const wf = readFileSync(join(root, ".github/workflows/claude-review.yml"), "utf8");
  assert.match(wf, /anthropics\/claude-code-action@[0-9a-f]{40} # v/);
  assert.match(wf, /head\.repo\.full_name == github\.repository/, "fork pull requests are skipped");
  assert.doesNotMatch(wf, /pull_request_target/);
  assert.ok(buildPlan(root, { source: "github", review: true }).actions.every((a) => a.action === "skip"), "an existing workflow is never overwritten");
});

test("source detection: GitHub remote means github, anything else pbi; bad values are rejected", () => {
  const root = dir();
  assert.equal(detectSource(root), "pbi");
  spawnSync("git", ["init", "-q"], { cwd: root });
  spawnSync("git", ["remote", "add", "origin", "git@github.com:acme/app.git"], { cwd: root });
  assert.equal(detectSource(root), "github");
  assert.throws(() => buildPlan(root, { source: "jira" }), /--source must be one of/);
});

test("labels are well-formed and cover every type, status and priority the skills use", () => {
  const labels = JSON.parse(readFileSync(LABELS, "utf8"));
  const names = labels.map((l) => l.name);
  for (const n of ["type:feature", "type:bug", "type:chore", "type:spike", "status:needs-triage", "status:ready", "status:in-progress", "priority:p1", "compliance"]) assert.ok(names.includes(n), n);
  for (const l of labels) assert.match(l.color, /^[0-9a-f]{6}$/);
  assert.equal(new Set(names).size, names.length);
});

test("CLI dry run writes nothing", () => {
  const root = dir();
  const r = spawnSync(process.execPath, [SETUP, "--target", root, "--dry-run", "--json", "--source", "pbi"], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
  assert.equal(JSON.parse(r.stdout).source, "pbi");
  assert.ok(!existsSync(join(root, "docs")));
});

test("--routines adds the read-only routine prompts; without it nothing is written", () => {
  const plain = dir();
  assert.ok(!buildPlan(plain, { source: "github" }).actions.some((a) => a.rel.startsWith("docs/routines/")));
  const root = dir();
  const plan = buildPlan(root, { source: "github", routines: true });
  const rels = plan.actions.filter((a) => a.rel.startsWith("docs/routines/")).map((a) => a.rel).sort();
  assert.deepEqual(rels, ["docs/routines/README.md", "docs/routines/release-notes-draft.md", "docs/routines/stale-sweep.md", "docs/routines/weekly-backlog-digest.md"]);
  for (const a of plan.actions.filter((x) => x.rel.startsWith("docs/routines/") && x.rel !== "docs/routines/README.md")) {
    assert.match(a.content, /## Prompt/, a.rel);
    assert.match(a.content, /gh api repos\/\{owner\}\/\{repo\}\/issues /, `${a.rel} opens issues through the REST API, which works in cloud runs`);
    assert.doesNotMatch(a.content, /gh issue |gh pr /, `${a.rel} avoids GraphQL commands, which the cloud proxy blocks`);
    assert.match(a.content, /\*\*Permissions \(desktop runs\):\*\*/, a.rel);
  }
  apply(root, plan.actions);
  assert.ok(buildPlan(root, { source: "github", routines: true }).actions.filter((a) => a.rel.startsWith("docs/routines/")).every((a) => a.action === "skip"), "existing routine files are never overwritten");
});
