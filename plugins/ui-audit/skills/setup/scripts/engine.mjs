// Test helper: the ui-audit engine exactly as /ui-audit:setup installs it (rendered templates with the managed
// marker), written once into a temporary directory and imported from there.
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

export const ENGINE_PREFIX = ".github/scripts/ui-audit/";

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}

/** A temporary project with a web dependency and core's config, as setup expects to find it. */
export function webProject(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-"));
  put(root, "package.json", JSON.stringify({ name: "shop", dependencies: { react: "19.2.0", vite: "7.0.0" }, ...extra.pkg }));
  put(root, ".claude/ideal-agentic-env.json", JSON.stringify({ verify: { fast: [], full: [] } }));
  for (const [rel, content] of Object.entries(extra.files ?? {})) put(root, rel, content);
  return root;
}

export function setupPlan(root, opts = {}) {
  const { plugin, contract } = loadPlugin();
  return buildStackPlan(PLUGIN_ROOT, plugin, contract, root, opts);
}

let dir = null;
/** The directory holding the installed engine (cli.mjs, core/, drivers/, rules/). */
export function engineDir() {
  if (dir) return dir;
  const plan = setupPlan(webProject());
  dir = mkdtempSync(join(tmpdir(), "iae-ui-audit-engine-"));
  for (const a of plan.actions.filter((x) => x.rel.startsWith(ENGINE_PREFIX))) put(dir, a.rel.slice(ENGINE_PREFIX.length), a.content);
  return dir;
}

export const load = (rel) => import(pathToFileURL(join(engineDir(), rel)).href);
