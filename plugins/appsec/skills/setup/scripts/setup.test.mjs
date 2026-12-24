import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { apply } from "./scaffold-lib.mjs";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const plan = (root) => buildStackPlan(PLUGIN_ROOT, plugin, contract, root);

test("setup adds both steps after the project's own, and a second run changes nothing", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-appsec-"));
  mkdirSync(join(root, ".claude"));
  writeFileSync(join(root, ".claude/ideal-agentic-env.json"), JSON.stringify({ verify: { fast: [], full: [{ name: "build", run: "npm run build" }] } }));
  const first = plan(root);
  assert.ok(first.notes.some((n) => /measures nothing until/.test(n)));
  apply(root, first.actions);
  const { verify } = JSON.parse(readFileSync(join(root, ".claude/ideal-agentic-env.json"), "utf8"));
  assert.deepEqual([verify.fast.map((s) => s.name), verify.full.map((s) => s.name)], [["disclosure", "asvs"], ["build", "security headers"]]);
  assert.match(readFileSync(join(root, ".claude/rules/appsec/app-security.md"), "utf8"), /^---\npaths:/);
  assert.deepEqual(plan(root).actions.filter((a) => a.action !== "skip"), []);
});
