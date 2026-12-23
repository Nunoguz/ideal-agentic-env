import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { repeat, upperBound } from "./repeat.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "repeat.mjs");
const run = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { encoding: "utf8" });
// Fails in every fourth run.
const flaky = [process.execPath, "-e", "if (process.env.REPEAT_RUN % 4 === 0) { console.error('boom', process.env.REPEAT_RUN); process.exit(3); }"];

test("counts the failures and keeps the first failing output", () => {
  const r = run("--times", "8", "--parallel", "2", "--", ...flaky);
  assert.equal(r.status, 1, r.stderr);
  assert.match(r.stdout, /^8 runs, 2 failed \(25\.0 %\)\. First: run 4, exit code 3\./);
  assert.match(readFileSync(/Its output: (.+)$/m.exec(r.stdout)[1].trim(), "utf8"), /boom 4/);
});

test("no failure: says what that proves", () => {
  const r = run("--times", "3", "--", process.execPath, "-e", "0");
  assert.equal(r.status, 0);
  assert.match(r.stdout, /^3 runs, no failure\. The failure rate is below 63\.2 %/);
  assert.ok(upperBound(60) < 0.05 && upperBound(58) > 0.05);
});

test("--stop ends at the first failure", async () => {
  const r = await repeat(flaky, { times: 100, stop: true });
  assert.deepEqual([r.passed, r.failed.length], [3, 1]);
});

test("a wrong call or an unknown command is not a result", () => {
  for (const args of [[], ["--times", "0", "--", "x"], ["--times", "5"], ["--", "no-such-command-iae"]]) assert.equal(run(...args).status, 2, args.join(" "));
});
