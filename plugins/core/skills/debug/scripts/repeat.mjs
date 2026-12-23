#!/usr/bin/env node
// Runs a command many times and says how often it fails: for flaky tests, before and after the fix.
//
//   node repeat.mjs [--times 50] [--parallel 1] [--stop] -- <command> [arguments]
//
// --stop ends at the first failure. The command runs without a shell (on Windows: -- cmd /c npm test).
// Exit: 0 no failure, 1 at least one, 2 not run.
import { spawn } from "node:child_process";
import { mkdtempSync, realpathSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

/** The highest failure rate (95 % certainty) that `passes` runs without a failure still allow. */
export const upperBound = (passes) => 1 - 0.05 ** (1 / passes);

const once = ([command, ...args], number) =>
  new Promise((resolve) => {
    let output = "";
    // REPEAT_RUN lets a test choose its own port or database.
    const child = spawn(command, args, { stdio: ["ignore", "pipe", "pipe"], windowsHide: true, env: { ...process.env, REPEAT_RUN: String(number) } });
    const keep = (d) => (output = (output + d).slice(-200_000));
    child.stdout.on("data", keep);
    child.stderr.on("data", keep);
    child.on("error", (error) => resolve({ error }));
    child.on("close", (code, signal) => resolve({ ok: code === 0, end: signal ?? `exit code ${code}`, output }));
  });

export async function repeat(command, { times = 50, parallel = 1, stop = false } = {}) {
  let next = 0;
  let passed = 0;
  const failed = [];
  let error = null;
  const lane = async () => {
    while (next < times && !error && !(stop && failed.length)) {
      const number = ++next;
      const r = await once(command, number);
      if (r.error) error = r.error;
      else if (r.ok) passed++;
      else failed.push({ number, end: r.end, output: r.output });
    }
  };
  await Promise.all(Array.from({ length: Math.min(parallel, times) }, lane));
  return { passed, failed, error };
}

async function main() {
  const argv = process.argv.slice(2);
  const cut = argv.indexOf("--");
  const command = cut < 0 ? [] : argv.slice(cut + 1);
  const { values } = parseArgs({ args: cut < 0 ? argv : argv.slice(0, cut), options: { times: { type: "string", default: "50" }, parallel: { type: "string", default: "1" }, stop: { type: "boolean", default: false } } });
  const [times, parallel] = [Number(values.times), Number(values.parallel)];
  if (!command.length || ![times, parallel].every((n) => Number.isInteger(n) && n > 0 && n <= 10_000)) throw new Error("usage: repeat.mjs [--times 50] [--parallel 1] [--stop] -- <command> [arguments]");
  const { passed, failed, error } = await repeat(command, { times, parallel, stop: values.stop });
  if (error) throw error;
  const runs = passed + failed.length;
  if (!failed.length) {
    console.log(`${runs} runs, no failure. The failure rate is below ${(100 * upperBound(runs)).toFixed(1)} % (95 % certainty).`);
    return 0;
  }
  const file = join(mkdtempSync(join(tmpdir(), "repeat-")), "first-failure.log");
  writeFileSync(file, failed[0].output);
  console.log(`${runs} runs, ${failed.length} failed (${((100 * failed.length) / runs).toFixed(1)} %). First: run ${failed[0].number}, ${failed[0].end}. Its output: ${file}`);
  return 1;
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = await main();
  } catch (e) {
    console.error(`repeat: ${e.message}`);
    process.exitCode = 2;
  }
}
