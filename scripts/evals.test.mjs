import { test } from "node:test";
import assert from "node:assert/strict";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { evalArgs, parseArgs, suites } from "./evals.mjs";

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
