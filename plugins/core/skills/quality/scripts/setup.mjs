#!/usr/bin/env node
// Installs the quality limits (/core:quality): the managed check .github/scripts/quality-check.mjs, a "quality limits" step at the end
// of verify.full, and a first setting. It never changes a setting that exists. core's bootstrap runs it with --refresh on an
// update, only in a project that already has the check, and then it touches nothing but the managed file.
//
//   node setup.mjs [--target <dir>] [--dry-run] [--json] [--refresh] [--adopt <path>] [--print <path>]
import { existsSync, readFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { apply, isMain, parseArgs, planTemplates, proposed, report } from "./scaffold-lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const CONFIG = ".claude/ideal-agentic-env.json";
export const CHECK = ".github/scripts/quality-check.mjs";
const STEP = { name: "quality limits", run: `node ${CHECK}` };

export function plan(root, opts = {}) {
  const { name, version } = JSON.parse(readFileSync(join(HERE, "../../../.claude-plugin/plugin.json"), "utf8"));
  const actions = planTemplates(root, join(HERE, "../templates"), {}, () => true, { ...opts, plugin: { name, version } });
  // core has no setup command: an update refreshes the file. The mark's hash covers the body only.
  for (const a of actions) if (a.content) a.content = a.content.replace("/core:setup --refresh updates", "/core:update refreshes");
  if (opts.refresh) return actions; // an update leaves the project's settings alone
  if (!existsSync(join(root, CONFIG))) throw new Error(`${CONFIG} is missing; run /core:init first`);
  const config = JSON.parse(readFileSync(join(root, CONFIG), "utf8"));
  const added = [];
  config.verify ??= {};
  config.verify.full ??= [];
  if (![...(config.verify.fast ?? []), ...config.verify.full].some((s) => s.name === STEP.name)) {
    config.verify.full.push(STEP);
    added.push("the verify.full step");
  }
  if (!config.quality) {
    config.quality = { duplication: { lines: 12 } };
    added.push("quality.duplication");
  }
  actions.push(added.length ? { rel: CONFIG, action: "merge", note: `adds ${added.join(" and ")}`, content: `${JSON.stringify(config, null, 2)}\n` } : { rel: CONFIG, action: "skip", note: "already configured" });
  return actions;
}

if (isMain(import.meta.url)) {
  try {
    const opts = parseArgs(process.argv.slice(2), { "--target": "string", "--dry-run": "boolean", "--json": "boolean", "--refresh": "boolean", "--adopt": "list", "--print": "string" });
    const root = resolve(opts.target ?? ".");
    const actions = plan(root, { refresh: opts.refresh, adopt: opts.adopt });
    if (opts.print) process.stdout.write(proposed(root, actions, opts.print));
    else {
      if (!opts.dryRun) apply(root, actions);
      console.log(report(actions, { dryRun: opts.dryRun, json: opts.json, root }));
    }
  } catch (e) {
    console.error(`quality setup: ${e.message}`);
    process.exit(1);
  }
}
