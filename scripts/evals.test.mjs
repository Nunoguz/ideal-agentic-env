import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { caseNames, evalArgs, jobs, keptFolders, parseArgs, selectCases, suites } from "./evals.mjs";

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");

test("evals: options are parsed and bounded", () => {
  const o = parseArgs(["--plugins", "core, governance", "--runs", "3", "--threshold", "0.8", "--max-cost-usd", "4"]);
  assert.deepEqual([o.plugins, o.runs, o.threshold, o.maxCostUsd], [["core", "governance"], 3, 0.8, 4]);
  assert.throws(() => parseArgs(["--runs", "0"]), /--runs/);
  assert.throws(() => parseArgs(["--threshold", "2"]), /--threshold/);
  assert.throws(() => parseArgs(["--max-cost-usd", "-1"]), /--max-cost-usd/);
  assert.throws(() => parseArgs(["--plugins"]), /needs a value/);
  assert.throws(() => parseArgs(["--bogus", "1"]), /unknown option/);
});

test("evals: every catalog plugin has a suite, and unknown names are refused", () => {
  const all = suites(REPO_ROOT);
  assert.ok(all.includes("core") && all.includes("stack-web"));
  assert.deepEqual(suites(REPO_ROOT, ["governance", "core"]), ["core", "governance"]);
  assert.throws(() => suites(REPO_ROOT, ["nope"]), /no eval suite for: nope/);
});

test("evals: Bash is granted for git and node only, and the flags that follow are not swallowed", () => {
  const args = evalArgs("core", parseArgs([]), "1.00", "/tmp/core.json");
  const i = args.indexOf("--allow-tools");
  assert.deepEqual(args.slice(i, i + 4), ["--allow-tools", "Bash(git:*)", "Bash(node:*)", "--runs"]);
  assert.ok(!args.includes("Bash"), "never all of Bash");
  assert.deepEqual(args.slice(-2), ["--json", "/tmp/core.json"]);
  assert.deepEqual(evalArgs("core", parseArgs(["--model", "m"]), "1.00", "j").slice(-4), ["--model", "m", "--json", "j"]);
});

test("evals: --keep keeps the temporary folders and says where they are", () => {
  assert.ok(!evalArgs("core", parseArgs([]), "1.00", "j").includes("--keep-temp"));
  assert.ok(evalArgs("core", parseArgs(["--keep"]), "1.00", "j").includes("--keep-temp"));
  assert.deepEqual(keptFolders({ cases: [{ arms: { with: [{ tracePath: "/tmp/e-1/out/trace.jsonl" }, { error: "x" }] } }, {}] }), ["/tmp/e-1"]);
  assert.deepEqual(keptFolders(null), []);
});

test("evals: --cases is parsed, and an empty list is refused", () => {
  assert.deepEqual(parseArgs(["--cases", "creative/webgl-trigger, off-topic"]).cases, ["creative/webgl-trigger", "off-topic"]);
  assert.equal(parseArgs([]).cases, null);
  assert.throws(() => parseArgs(["--cases", " , "]), /at least one case/);
  assert.throws(() => parseArgs(["--cases"]), /needs a value/);
});

test("evals: --cases resolves plugin/case and unique bare names, and refuses the rest", () => {
  const all = suites(REPO_ROOT);
  assert.deepEqual([...selectCases(REPO_ROOT, all, ["creative/webgl-trigger", "experience-verify-trigger"])], [["creative", ["webgl-trigger", "experience-verify-trigger"]]]);
  assert.deepEqual([...selectCases(REPO_ROOT, all, ["design/off-topic", "creative/off-topic"])].map(([p]) => p), ["design", "creative"], "catalog order");
  assert.deepEqual([...selectCases(REPO_ROOT, ["creative"], ["off-topic"])], [["creative", ["off-topic"]]], "unique within --plugins");
  assert.deepEqual([...selectCases(REPO_ROOT, all, ["creative/motion-trigger", "motion-trigger"])], [["creative", ["motion-trigger"]]], "no duplicate runs");
  assert.throws(() => selectCases(REPO_ROOT, all, ["off-topic"]), /ambiguous, in core, .*write <plugin>\/off-topic/);
  assert.throws(() => selectCases(REPO_ROOT, all, ["creative/nope"]), /no such case/);
  assert.throws(() => selectCases(REPO_ROOT, ["core"], ["creative/webgl-trigger"]), /creative is not a selected plugin/);
});

test("evals: a case's name comes from case.yaml, else its directory, and must be plain kebab-case for --case", () => {
  const root = mkdtempSync(join(tmpdir(), "evals-"));
  const kase = (dir, yaml) => {
    mkdirSync(join(root, "plugins", "p", "evals", dir), { recursive: true });
    writeFileSync(join(root, "plugins", "p", "evals", dir, "prompt.md"), "x\n");
    if (yaml) writeFileSync(join(root, "plugins", "p", "evals", dir, "case.yaml"), yaml);
  };
  kase("plain");
  kase("renamed", 'schema_version: "1.1"\nname: "other-name"\n');
  kase("globby", "name: glob*\n");
  mkdirSync(join(root, "plugins", "p", "evals", "not-a-case"), { recursive: true });
  assert.deepEqual(Object.fromEntries(caseNames(root, "p")), { plain: "plain", renamed: "other-name", globby: "glob*" });
  assert.deepEqual([...selectCases(root, ["p"], ["renamed"])], [["p", ["other-name"]]]);
  assert.throws(() => selectCases(root, ["p"], ["globby"]), /not plain kebab-case/);
});

test("evals: one run per plugin, or one run per case with --cases and its own --case and output folder", () => {
  const plain = jobs(REPO_ROOT, parseArgs(["--plugins", "creative"]));
  assert.equal(plain.length, 1);
  assert.equal(plain[0].caseName, null);
  assert.ok(plain[0].cases >= 8);
  const picked = jobs(REPO_ROOT, parseArgs(["--cases", "creative/experience-verify-trigger,creative/off-topic"]));
  assert.deepEqual(picked, [
    { plugin: "creative", caseName: "experience-verify-trigger", cases: 1 },
    { plugin: "creative", caseName: "off-topic", cases: 1 },
  ]);
  const opts = parseArgs(["--out", "/tmp/ev"]);
  const args = evalArgs("creative", opts, "0.50", "j.json", "off-topic");
  assert.deepEqual(args.slice(args.indexOf("--output-dir"), args.indexOf("--output-dir") + 4), ["--output-dir", join(opts.out, "creative", "off-topic"), "--case", "off-topic"]);
  assert.ok(!evalArgs("creative", opts, "0.50", "j.json").includes("--case"));
});
