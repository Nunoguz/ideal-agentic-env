// growth's opt-in routine prompts (`/growth:setup --optional routines`, G4) and the shared optional template sets.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { apply } from "./scaffold-lib.mjs";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
function project() {
  const root = mkdtempSync(join(tmpdir(), "iae-growth-routines-"));
  for (const [rel, content] of Object.entries({ "package.json": '{ "dependencies": { "next": "16.0.0" } }', ".claude/ideal-agentic-env.json": '{ "verify": { "fast": [], "full": [] } }' })) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), content);
  }
  return root;
}
const ROUTINES = ["growth-facts-refresh.md", "growth-mentions-digest.md", "growth-review-digest.md", "growth-search-opportunities.md", "growth-store-watch.md"];

test("routines are written only when asked for, and never overwrite a file", () => {
  const root = project();
  assert.ok(!buildStackPlan(PLUGIN_ROOT, plugin, contract, root).actions.some((a) => a.rel.startsWith("docs/routines/")));
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, root, { optional: ["routines"] });
  const rels = plan.actions.filter((a) => a.rel.startsWith("docs/routines/")).map((a) => a.rel.slice("docs/routines/".length)).sort();
  assert.deepEqual(rels, [...ROUTINES, "growth.md"].sort());
  assert.ok(plan.notes.some((n) => n.includes("/schedule")));
  apply(root, plan.actions);
  const again = buildStackPlan(PLUGIN_ROOT, plugin, contract, root, { optional: ["routines"] });
  assert.ok(again.actions.filter((a) => a.rel.startsWith("docs/routines/")).every((a) => a.action === "skip"));
  assert.throws(() => buildStackPlan(PLUGIN_ROOT, plugin, contract, root, { optional: ["nope"] }), /unknown optional set\(s\): nope; use routines/);
});

test("every routine reads only, opens or comments on one issue through the REST API, and says what it needs", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project(), { optional: ["routines"] });
  for (const name of ROUTINES) {
    const text = plan.actions.find((a) => a.rel === `docs/routines/${name}`).content;
    assert.match(text, /## Prompt/, name);
    assert.match(text, /\*\*Schedule:\*\*.*cron `[^`]+`/, name);
    assert.match(text, /\*\*Permissions \(desktop runs\):\*\*/, name);
    assert.match(text, /gh api repos\/\{owner\}\/\{repo\}\/issues -f title='\[[a-z-]+\]/, `${name} opens its issue with gh api`);
    assert.doesNotMatch(text, /gh issue |gh pr /, `${name} avoids GraphQL commands the cloud proxy blocks`);
    assert.doesNotMatch(text, /search volume: \d|\+\d+%/i, `${name} invents no numbers`);
  }
  const watch = plan.actions.find((a) => a.rel === "docs/routines/growth-store-watch.md").content;
  assert.match(watch, /for the owner to judge/, "the store watch states the open question about Apple's API terms");
  assert.match(plan.actions.find((a) => a.rel === "docs/routines/growth-mentions-digest.md").content, /Never scrape reddit\.com/);
});
