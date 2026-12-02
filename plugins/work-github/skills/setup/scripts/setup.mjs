#!/usr/bin/env node
// Scaffolds the work-github files into a project (work-github:setup). It is add-only.
//
//   node setup.mjs [--target <dir>] [--dry-run] [--json] [--source github|pbi] [--review] [--routines]
//
// It creates .github/ISSUE_TEMPLATE/work-item.yml and docs/pbi/README.md, and records the default
// work source in .claude/ideal-agentic-env.json under "work" (only if that key is missing).
// --review also creates .github/workflows/claude-review.yml: Claude reviews each pull request with the
// /code-review plugin (claude-code-action). It is opt-in because every run is billed and needs a secret.
// --routines also creates docs/routines/: self-contained prompts for scheduled, read-only reports (a weekly backlog
// digest, a release notes draft, a stale flag and TODO sweep). Each opens or updates one issue; the user creates the
// schedule (ADR-0020).
import { spawnSync } from "node:child_process";
import { existsSync, statSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { apply, isMain, parseArgs, planJsonMerge, planTemplates, report } from "./scaffold-lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const TEMPLATES = join(HERE, "..", "templates");
const REVIEW_TEMPLATES = join(HERE, "..", "optional", "review");
const ROUTINE_TEMPLATES = join(HERE, "..", "optional", "routines");
export const SOURCES = ["github", "pbi"];

/** "github" when origin points at GitHub, otherwise "pbi". */
export function detectSource(root) {
  const r = spawnSync("git", ["-C", root, "remote", "get-url", "origin"], { encoding: "utf8", windowsHide: true });
  return r.status === 0 && /github\.com[:/]/i.test(r.stdout) ? "github" : "pbi";
}

export function buildPlan(target, opts = {}) {
  const root = resolve(target);
  const source = opts.source ?? detectSource(root);
  if (!SOURCES.includes(source)) throw new Error(`--source must be one of ${SOURCES.join(", ")}`);
  const actions = [
    ...planTemplates(root, TEMPLATES),
    ...(opts.review ? planTemplates(root, REVIEW_TEMPLATES) : []),
    ...(opts.routines ? planTemplates(root, ROUTINE_TEMPLATES) : []),
    planJsonMerge(root, ".claude/ideal-agentic-env.json", { work: { source } }),
  ];
  return { root, source, actions };
}

if (isMain(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2), { "--target": "string", "--dry-run": "boolean", "--json": "boolean", "--source": "string", "--review": "boolean", "--routines": "boolean" });
    const target = opts.target ?? ".";
    if (!existsSync(target) || !statSync(target).isDirectory()) throw new Error(`target is not a directory: ${target}`);
    const plan = buildPlan(target, opts);
    if (!opts.dryRun) apply(plan.root, plan.actions);
    console.log(report(plan.actions, { dryRun: Boolean(opts.dryRun), json: Boolean(opts.json), root: plan.root, extra: { source: plan.source, review: Boolean(opts.review), routines: Boolean(opts.routines) } }));
    if (opts.routines && !opts.json) console.log("  note   routines run only after you create them with /schedule (cloud) or a desktop scheduled task; see docs/routines/README.md");
    if (opts.review && !opts.json) console.log("  note   claude-review.yml needs the CLAUDE_CODE_OAUTH_TOKEN (claude setup-token) or ANTHROPIC_API_KEY secret and the Claude GitHub App (/install-github-app)");
  } catch (err) {
    console.error(`work-github setup: ${err.message}`);
    process.exit(1);
  }
}
