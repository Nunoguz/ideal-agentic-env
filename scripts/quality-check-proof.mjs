#!/usr/bin/env node
// Proof of core's quality limits on a real project: fixture-run.mjs runs it in the copy of fixtures/nest (fixture.json, "after").
// It installs the limits with the shipped setup, lets Node write a real coverage report, and plants one bad change at a time.
import { spawnSync } from "node:child_process";
import { mkdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const SETUP = join(dirname(fileURLToPath(import.meta.url)), "../plugins/core/skills/quality/scripts/setup.mjs");
const CONFIG = ".claude/ideal-agentic-env.json";
const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GITHUB_/.test(k)));
const sh = (cmd, args) => {
  const r = spawnSync(cmd, args, { encoding: "utf8", env: ENV });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")} failed (exit ${r.status})\n${r.stdout}${r.stderr}`);
};
sh(process.execPath, [SETUP, "--target", "."]);
const config = JSON.parse(readFileSync(CONFIG, "utf8"));
if (config.verify.full.at(-1).name !== "quality limits") throw new Error("the step is not the last one");
config.quality = { coverage: { reports: ["coverage/lcov.info"] }, duplication: { lines: 12 } };
writeFileSync(CONFIG, JSON.stringify(config, null, 2));
writeFileSync(".gitignore", `${readFileSync(".gitignore", "utf8")}\ncoverage/\n`);
sh("git", ["add", "-A"]);
sh("git", ["-c", "user.name=fixture", "-c", "user.email=fixture@example.invalid", "-c", "commit.gpgsign=false", "commit", "-q", "-m", "limits"]);

const FILE = "src/shipping.ts";
const TEST = "test/shipping.test.ts";
const source = `export function shipping(country: string, weight: number) {
  const base = country === "TR" ? 40 : 90;
  const perKilo = country === "TR" ? 5 : 12;
  const extra = Math.max(0, weight - 1) * perKilo;
  let total = base + extra;
  if (weight > 30) {
    total += 100;
  }
  if (country === "US") {
    total *= 1.2;
  }
  if (total > 900) {
    total = 900;
  }
  return Math.round(total);
}
`;
const tested = 'import assert from "node:assert/strict";\nimport { test } from "node:test";\nimport { shipping } from "../src/shipping.js";\n\ntest("shipping", () => {\n  assert.deepEqual([shipping("TR", 1), shipping("US", 40), shipping("US", 90)], [40, 790, 900]);\n});\n';
const service = readFileSync("src/items/items.service.ts", "utf8");
const CASES = [
  ["nothing changed", {}, 0, /0 changed line/],
  ["a new file without a test", { [FILE]: source }, 1, /coverage: 0% of 1\d changed line[\s\S]*src\/shipping\.ts: in no report/],
  ["the same file with a test", { [FILE]: source, [TEST]: tested }, 0, /coverage: 100% of 1\d changed line/],
  ["a copied service, tested or not", { "src/items/copy.ts": service }, 1, /duplication: src\/items\/copy\.ts:\d+-\d+ repeats src\/items\/items\.service\.ts:\d+/],
];
let failed = 0;
for (const [name, files, status, pattern] of CASES) {
  for (const [path, body] of Object.entries(files)) writeFileSync(path, body);
  rmSync("dist", { recursive: true, force: true });
  mkdirSync("coverage", { recursive: true });
  sh("npx", ["tsc", "--sourceMap"]);
  sh(process.execPath, ["--enable-source-maps", "--test", "--experimental-test-coverage", "--test-reporter=lcov", "--test-reporter-destination=coverage/lcov.info", "dist/test/app.test.js", ...(files[TEST] ? ["dist/test/shipping.test.js"] : [])]);
  const r = spawnSync(process.execPath, [".github/scripts/quality-check.mjs"], { encoding: "utf8", env: ENV });
  const ok = r.status === status && pattern.test(r.stdout);
  console.log(`${ok ? "ok  " : "FAIL"} quality-check: ${name}`);
  if (!ok) {
    failed++;
    console.log(`exit ${r.status}\n${r.stdout}${r.stderr}`);
  }
  for (const path of Object.keys(files)) rmSync(path);
}
process.exitCode = failed ? 1 : 0;
