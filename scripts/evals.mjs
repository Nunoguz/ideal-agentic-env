#!/usr/bin/env node
// Runs every plugin's eval suite (plugins/<name>/evals/) with `claude plugin eval` and prints one summary.
// Every run is a real model call billed to your account or API key (ADR-0015). Zero dependencies (Node >= 20).
//
//   node scripts/evals.mjs [--plugins core,governance] [--cases creative/webgl-trigger,off-topic] [--runs 1] [--threshold 1]
//                          [--max-cost-usd 10] [--model <id>] [--out <dir>] [--suite trigger|output] [--keep]
//
// --suite output runs the cases of plugins/<name>/evals-output/ instead: is the result any good, not only does the skill trigger.
// They write files and take many turns, so one costs several times a trigger case. Run them for one plugin at a time.
//
// --keep leaves each run's temporary folder (written files and trace) and prints where it is. The graders look for patterns; whether
// the result is any good, a person has to read. Delete the folders afterwards.
//
// --cases runs only these cases, so a change pays for its new or changed cases instead of every suite. An entry is
// `<plugin>/<case>`, or a bare case name when exactly one selected plugin has it. `claude plugin eval --case` takes a
// single glob (no lists, no braces), so each case is its own `claude plugin eval` run.
//
// Exit 0 when every plugin's suite passes, 1 when a case is below the threshold or a suite fails to run,
// 2 when a run stopped early (cost ceiling, credentials). The per-plugin JSON results go to --out.
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");

/** The folder of each suite below a plugin. The trigger suite never runs an output case by accident. */
export const SUITES = { trigger: "evals", output: "evals-output" };

export function parseArgs(argv) {
  const opts = { suite: "trigger", plugins: null, cases: null, runs: 1, threshold: 1, maxCostUsd: 10, model: null, keep: false, out: join(REPO, "evals-results") };
  for (let i = 0; i < argv.length; i++) {
    const [flag, value] = [argv[i], argv[i + 1]];
    const take = () => {
      if (value === undefined || value.startsWith("--")) throw new Error(`${flag} needs a value`);
      i++;
      return value;
    };
    if (flag === "--plugins") opts.plugins = take().split(",").map((s) => s.trim()).filter(Boolean);
    else if (flag === "--cases") opts.cases = take().split(",").map((s) => s.trim()).filter(Boolean);
    else if (flag === "--runs") opts.runs = Number(take());
    else if (flag === "--threshold") opts.threshold = Number(take());
    else if (flag === "--max-cost-usd") opts.maxCostUsd = Number(take());
    else if (flag === "--model") opts.model = take();
    else if (flag === "--out") opts.out = resolve(take());
    else if (flag === "--suite") opts.suite = take();
    else if (flag === "--keep") opts.keep = true;
    else throw new Error(`unknown option ${flag}`);
  }
  if (!Object.hasOwn(SUITES, opts.suite)) throw new Error(`--suite is ${Object.keys(SUITES).join(" or ")}`);
  if (!Number.isInteger(opts.runs) || opts.runs < 1 || opts.runs > 50) throw new Error("--runs must be 1..50");
  if (!(opts.threshold >= 0 && opts.threshold <= 1)) throw new Error("--threshold must be 0..1");
  if (!(opts.maxCostUsd > 0)) throw new Error("--max-cost-usd must be positive");
  if (opts.cases && !opts.cases.length) throw new Error("--cases needs at least one case");
  return opts;
}

/** Plugins with a suite of this kind, in catalog order, optionally limited to `only`. */
export function suites(root, only = null, suite = "trigger") {
  const mp = JSON.parse(readFileSync(join(root, ".claude-plugin", "marketplace.json"), "utf8"));
  const names = mp.plugins.map((p) => p.name).filter((n) => existsSync(join(root, "plugins", n, SUITES[suite])));
  if (!only) return names;
  const unknown = only.filter((n) => !names.includes(n));
  if (unknown.length) throw new Error(`no eval suite for: ${unknown.join(", ")}`);
  return names.filter((n) => only.includes(n));
}

const CASE_NAME = /^[a-z0-9][a-z0-9-]*$/;

/** The eval cases of one plugin: directory name → case name (`name:` in case.yaml, else the directory name). */
export function caseNames(root, plugin, suite = "trigger") {
  const dir = join(root, "plugins", plugin, SUITES[suite]);
  const out = new Map();
  for (const e of readdirSync(dir, { withFileTypes: true })) {
    if (!e.isDirectory() || !existsSync(join(dir, e.name, "prompt.md"))) continue;
    const yaml = join(dir, e.name, "case.yaml");
    const named = existsSync(yaml) ? /^name:\s*["']?([^"'\s#]+)/m.exec(readFileSync(yaml, "utf8"))?.[1] : null;
    out.set(e.name, named ?? e.name);
  }
  return out;
}

/**
 * Resolve --cases against the selected suites: plugin → case names, in catalog order. A bare name must belong to
 * exactly one selected plugin. Names are plain kebab-case, so passing one to `--case` (a glob) matches only itself.
 */
export function selectCases(root, names, cases, suite = "trigger") {
  const byPlugin = new Map(names.map((n) => [n, caseNames(root, n, suite)]));
  const picked = new Map();
  for (const entry of cases) {
    const [plugin, dir] = entry.includes("/") ? entry.split("/", 2) : [null, entry];
    let owners;
    if (plugin) {
      if (!byPlugin.has(plugin)) throw new Error(`--cases ${entry}: ${plugin} is not a selected plugin with an eval suite`);
      owners = byPlugin.get(plugin).has(dir) ? [plugin] : [];
    } else owners = names.filter((n) => byPlugin.get(n).has(dir));
    if (!owners.length) throw new Error(`--cases ${entry}: no such case`);
    if (owners.length > 1) throw new Error(`--cases ${entry}: ambiguous, in ${owners.join(", ")}; write <plugin>/${dir}`);
    const name = byPlugin.get(owners[0]).get(dir);
    if (!CASE_NAME.test(name)) throw new Error(`--cases ${entry}: case name "${name}" is not plain kebab-case`);
    const list = picked.get(owners[0]) ?? [];
    if (!list.includes(name)) list.push(name);
    picked.set(owners[0], list);
  }
  return new Map(names.filter((n) => picked.has(n)).map((n) => [n, picked.get(n)]));
}

// Bash is an operator-gated tool in `claude plugin eval`. Only these commands are granted, and only cases that list
// Bash in their allowed_tools get it (core's pre-pr case runs git and the project's verify script).
export const EVAL_BASH = ["Bash(git:*)", "Bash(node:*)"];
// An output case writes files into its own temporary workspace. It gets no shell.
export const EVAL_WRITE = ["Write", "Edit"];

/** The `claude plugin eval` arguments for one plugin's suite. */
export function evalArgs(name, opts, budget, json, caseName = null) {
  const args = ["plugin", "eval", "plugins", "--eval-dir", `${name}/${SUITES[opts.suite]}`, "--trust-plugin", "--scaffold", "--ablation", "none", "--no-publish", "--allow-tools", ...(opts.suite === "output" ? EVAL_WRITE : EVAL_BASH), "--runs", String(opts.runs), "--threshold", String(opts.threshold), "--max-cost-usd", budget, "--concurrency", "4", "--output-dir", caseName ? join(opts.out, name, caseName) : join(opts.out, name)];
  if (caseName) args.push("--case", caseName);
  if (opts.model) args.push("--model", opts.model);
  if (opts.keep) args.push("--keep-temp");
  args.push("--json", json);
  return args;
}

/** The temporary folder of every run in a result: the trace is at <folder>/out/trace.jsonl. */
export const keptFolders = (result) => (result?.cases ?? []).flatMap((c) => Object.values(c.arms ?? {}).flat()).flatMap((run) => (run?.tracePath ? [dirname(dirname(run.tracePath))] : []));

/** One `claude plugin eval` run per plugin, or one per case with --cases. */
export function jobs(root, opts) {
  const names = suites(root, opts.plugins, opts.suite);
  if (!opts.cases) return names.map((plugin) => ({ plugin, caseName: null, cases: caseNames(root, plugin, opts.suite).size }));
  return [...selectCases(root, names, opts.cases, opts.suite)].flatMap(([plugin, list]) => list.map((caseName) => ({ plugin, caseName, cases: 1 })));
}

function main() {
  const opts = parseArgs(process.argv.slice(2));
  const todo = jobs(REPO, opts);
  mkdirSync(opts.out, { recursive: true });
  // Split the ceiling by case count, so one plugin (or one case) cannot spend the whole budget.
  const total = todo.reduce((a, j) => a + j.cases, 0);
  const rows = new Map();
  let worst = 0;
  for (const { plugin: name, caseName, cases } of todo) {
    const json = join(opts.out, caseName ? `${name}.${caseName}.json` : `${name}.json`);
    const budget = Math.max(0.5, (opts.maxCostUsd * cases) / total).toFixed(2);
    // The target is plugins/, so a case can load its plugin and core ("plugins": ["../..", "../../../core"]):
    // an eval session loads only the listed plugins, and a plugin whose dependency is missing does not load.
    // --scaffold runs a case's own scaffold_script (case.yaml), which builds a small codebase: in an empty folder
    // Claude reasonably answers a feature request without planning, so planning skills need a real project.
    // One arm: trigger graders on Skill only score with the plugin, so a no-plugin baseline would double the cost for nothing.
    const args = evalArgs(name, opts, budget, json, caseName);
    process.stderr.write(`[evals] ${name}${caseName ? `/${caseName}` : ""}: ${cases} case(s), ceiling $${budget}\n`);
    // No shell: --model and --out are user input. On Windows this needs the native claude.exe, not npm's claude.cmd.
    const r = spawnSync("claude", args, { cwd: REPO, encoding: "utf8", stdio: ["ignore", "ignore", "inherit"] });
    if (r.error) throw new Error(`could not start claude: ${r.error.message}${process.platform === "win32" ? " (use the native Claude Code installer or WSL)" : ""}`);
    worst = Math.max(worst, r.status === 2 ? 2 : r.status === 0 ? 0 : 1);
    let result = null;
    try {
      result = JSON.parse(readFileSync(json, "utf8"));
    } catch {
      /* the run failed before it wrote a result */
    }
    const failed = (result?.cases ?? []).filter((c) => (c.aggregates?.score ?? 0) < opts.threshold).map((c) => c.name);
    if (opts.keep) for (const dir of keptFolders(result)) console.log(`kept    ${dir}`);
    // With --cases a plugin has several runs; its row adds them up.
    const row = rows.get(name) ?? { name, exit: 0, passed: 0, cases: 0, cost: 0, failed: [], partial: false };
    row.exit = row.exit || r.status;
    row.passed += result?.aggregates?.casesPassed ?? 0;
    row.cases += result?.aggregates?.casesTotal ?? cases;
    row.cost += result?.costUsd ?? 0;
    row.failed.push(...failed);
    row.partial ||= result?.partial ?? false;
    rows.set(name, row);
  }
  let cost = 0;
  for (const row of rows.values()) {
    cost += row.cost;
    const status = row.exit === 0 ? "pass" : row.partial ? "partial" : "FAIL";
    console.log(`${status.padEnd(7)} ${row.name.padEnd(20)} ${row.passed}/${row.cases}  $${row.cost.toFixed(2)}${row.failed.length ? `  below threshold: ${row.failed.join(", ")}` : ""}`);
  }
  console.log(`total   $${cost.toFixed(2)} (list-price estimate)`);
  process.exitCode = worst;
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  try {
    main();
  } catch (err) {
    console.error(`[evals] ${err.message}`);
    process.exitCode = 1;
  }
}
