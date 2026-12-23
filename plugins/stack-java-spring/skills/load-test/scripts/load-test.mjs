#!/usr/bin/env node
// Runs a k6 scenario against this machine or a staging host the project has listed. It refuses everything else, and it fails
// closed: what it cannot understand is not a target.
//
//   node load-test.mjs --url <base url> --profile smoke|load|stress [--rate <per second>] [--duration <n>s|<n>m]
//                      [--scenario load/scenario.js] [--confirm-staging <host>] [--dry-run]
//
// .claude/ideal-agentic-env.json: { "loadTest": { "stagingHosts": ["api.staging.example.com"], "maxRate": 200, "maxMinutes": 10 } }
// Exit: 0 thresholds held, 1 thresholds crossed, 2 refused or not run.
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, realpathSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const TEST_WORDS = new Set(["staging", "stage", "stg", "test", "testing", "qa", "uat", "dev", "sandbox", "preview", "perf", "load", "loadtest"]);
const PRODUCTION_WORDS = new Set(["prod", "production", "prd", "live"]);
const words = (host) => host.split(/[.-]/).map((w) => w.replace(/\d+$/, ""));

/** { kind: "local" | "staging", base, host } or { error } */
export function checkTarget(url, { stagingHosts = [], confirmed } = {}) {
  let u;
  try {
    u = new URL(url);
  } catch {
    return { error: `not a URL: ${url}` };
  }
  if (u.protocol !== "http:" && u.protocol !== "https:") return { error: "only http and https" };
  if (u.username || u.password) return { error: "no user or password in the URL; pass a test account's token in LOAD_TOKEN" };
  if (u.search || u.hash) return { error: "the URL is the base address, without ? and #" };
  const host = u.hostname.toLowerCase().replace(/\.$/, "");
  const base = `${u.origin}${u.pathname.replace(/\/+$/, "")}`;
  // The URL parser has already turned 2130706433, 0x7f.1 and 127.1 into 127.0.0.1.
  if (host === "localhost" || host === "[::1]" || /^127\.\d+\.\d+\.\d+$/.test(host)) return { kind: "local", base, host };
  const known = Array.isArray(stagingHosts) && stagingHosts.some((h) => typeof h === "string" && h.toLowerCase() === host);
  if (!known) return { error: `${host} is not this machine and not in loadTest.stagingHosts of .claude/ideal-agentic-env.json. A load test never runs against production` };
  if (words(host).some((w) => PRODUCTION_WORDS.has(w))) return { error: `${host} has a production name. A load test never runs against production` };
  // The last label is the top-level domain: example.dev is not a test host.
  if (!words(host.split(".").slice(0, -1).join(".")).some((w) => TEST_WORDS.has(w))) return { error: `${host} is listed, but nothing in its name says that it is a test environment (staging, test, qa, ...). Give staging such a name` };
  if (u.protocol !== "https:") return { error: "staging needs https" };
  if (confirmed !== host) return { error: `a load test disturbs everybody on ${host}. Ask the user, and after a yes for this run add --confirm-staging ${host}` };
  return { kind: "staging", base, host };
}

/** Seconds, or null. */
export function seconds(text) {
  const m = /^(\d{1,4})(s|m)$/.exec(text ?? "");
  return m && Number(m[1]) > 0 ? Number(m[1]) * (m[2] === "m" ? 60 : 1) : null;
}

/** Problems that would let a scenario leave the checked target. */
export function checkScenario(text) {
  const errors = [];
  const code = text.replace(/^\s*\/\/.*$/gm, "");
  if (/\b(?:https?|wss?|grpcs?):\/\//i.test(code)) errors.push("it contains an address of its own; use BASE_URL");
  if (/^\s*(?:import|export)\b[^;]*?\bfrom\s*["'](?!k6["'/])/m.test(code) || /\b(?:require|import)\s*\(/.test(code)) errors.push("it imports something that is not part of k6; keep it in one file");
  if (/\bredirects\s*:|\bmaxRedirects\b/.test(code)) errors.push("it changes the redirect limit; a redirect can lead to another host");
  if (!/\bBASE_URL\b/.test(code)) errors.push("it does not use BASE_URL");
  return errors;
}

/** k6 sees only this. A K6_* variable of the shell could change the target's limits or send results somewhere. */
export function k6Env(env, values) {
  const kept = ["PATH", "Path", "HOME", "USERPROFILE", "SystemRoot", "TEMP", "TMP", "TMPDIR", "LOAD_TOKEN"];
  return { ...Object.fromEntries(kept.filter((k) => env[k] !== undefined).map((k) => [k, env[k]])), ...values };
}

export function plan(args, config = {}, root = process.cwd()) {
  const { values: o } = parseArgs({
    args,
    options: { url: { type: "string" }, profile: { type: "string" }, rate: { type: "string" }, duration: { type: "string" }, scenario: { type: "string", default: "load/scenario.js" }, "confirm-staging": { type: "string" }, "dry-run": { type: "boolean", default: false } },
  });
  const errors = [];
  const settings = config.loadTest ?? {};
  const target = checkTarget(o.url ?? "", { stagingHosts: settings.stagingHosts, confirmed: o["confirm-staging"]?.toLowerCase() });
  if (target.error) errors.push(target.error);
  if (!["smoke", "load", "stress"].includes(o.profile)) errors.push("--profile is smoke, load or stress");
  const smoke = o.profile === "smoke";
  const rate = smoke ? 2 : Number(o.rate);
  const duration = smoke ? 10 : seconds(o.duration);
  const maxRate = settings.maxRate ?? 200;
  const maxMinutes = settings.maxMinutes ?? 10;
  if (!smoke && (!Number.isInteger(rate) || rate < 1)) errors.push("--rate is a whole number of requests per second");
  else if (!(rate <= maxRate)) errors.push(`--rate is above loadTest.maxRate (${maxRate})`);
  if (duration === null) errors.push("--duration is a number with s or m, for example 90s or 3m");
  else if (!(duration <= maxMinutes * 60)) errors.push(`--duration is above loadTest.maxMinutes (${maxMinutes})`);
  const scenario = resolve(root, o.scenario);
  if (relative(root, scenario).startsWith("..")) errors.push("the scenario is outside the project");
  else {
    try {
      errors.push(...checkScenario(readFileSync(scenario, "utf8")).map((e) => `${o.scenario}: ${e}`));
    } catch {
      errors.push(`${o.scenario} not found; copy the skill's templates/scenario.js.tmpl there`);
    }
  }
  return { errors, target, profile: o.profile, rate, duration, scenario, dryRun: o["dry-run"] };
}

function readConfig(root) {
  const file = join(root, ".claude/ideal-agentic-env.json");
  let text;
  try {
    text = readFileSync(file, "utf8");
  } catch {
    return {}; // no file: only this machine
  }
  return JSON.parse(text); // a broken file is an error
}

const ms = (n) => (n === null ? "-" : `${n.toFixed(0)} ms`);

export function main(args, { root = process.cwd(), env = process.env, log = console.log } = {}) {
  let p;
  try {
    p = plan(args, readConfig(root), root);
  } catch (e) {
    log(`load-test: ${e.message}`);
    return 2;
  }
  if (p.errors.length) {
    for (const e of p.errors) log(`load-test: ${e}`);
    return 2;
  }
  const summary = join(mkdtempSync(join(tmpdir(), "load-test-")), "summary.json");
  const run = ["run", "--quiet", "--no-usage-report", "--max-redirects", "0", p.scenario];
  log(`load-test: ${p.profile}, ${p.rate} requests/s for ${p.duration} s against ${p.target.base} (${p.target.kind})`);
  if (p.dryRun) return 0;
  const r = spawnSync("k6", run, {
    cwd: root,
    stdio: ["ignore", "inherit", "inherit"],
    env: k6Env(env, { BASE_URL: p.target.base, LOAD_PROFILE: p.profile, LOAD_RATE: String(p.rate), LOAD_DURATION: `${p.duration}s`, LOAD_SUMMARY: summary }),
  });
  if (r.error) {
    log(r.error.code === "ENOENT" ? "load-test: k6 is not installed (https://grafana.com/docs/k6/latest/set-up/install-k6/)" : `load-test: ${r.error.message}`);
    return 2;
  }
  let result = null;
  try {
    result = JSON.parse(readFileSync(summary, "utf8"));
  } catch {
    // the scenario did not start, or has no handleSummary
  }
  if (result) {
    log(`requests ${result.requests} (${(result.perSecond ?? 0).toFixed(1)}/s), failed ${((result.failed ?? 0) * 100).toFixed(2)} %, dropped ${result.dropped}`);
    for (const kind of ["read", "write"]) {
      const t = result[`${kind}Ms`];
      if (t?.p95 != null) log(`${kind.padEnd(5)} p50 ${ms(t.p50)}, p95 ${ms(t.p95)}, p99 ${ms(t.p99)}, max ${ms(t.max)}`);
    }
    for (const c of result.crossed) log(`crossed: ${c}`);
  }
  if (r.status === 0) return 0;
  return r.status === 99 ? 1 : 2; // 99: k6's code for crossed thresholds
}

const isMain = process.argv[1] && realpathSync(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) process.exitCode = main(process.argv.slice(2));
