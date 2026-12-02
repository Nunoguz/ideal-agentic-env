// The experiment script growth:setup installs, rendered as setup renders it, and growth's ux profile.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
}
function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-growth-exp-"));
  put(root, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] } });
  for (const [rel, content] of Object.entries(files)) put(root, rel, content);
  return root;
}

const EXPERIMENT = (o = {}) => {
  const fm = {
    id: "paywall-annual-first",
    hypothesis: "Showing the annual plan first raises revenue per user without raising refunds",
    segment: "new users on iOS who reach the habit limit",
    variants: "[control, annual-first]",
    primary_metric: "revenue per user at day 14",
    guardrail_metrics: "[refund rate, cancellation within 7 days]",
    baseline: "0.04",
    mde: "10%",
    sample_per_arm: "39500",
    duration_days: "28",
    stop_rule: "both arms reach sample_per_arm, or 28 days, whichever comes later",
    owner: "growth team",
    status: "draft",
    ...o,
  };
  return `---\n${Object.entries(fm).filter(([, v]) => v !== null).map(([k, v]) => `${k}: ${v}`).join("\n")}\n---\n\n# ${fm.id}\n\nNotes.\n`;
};

const withExperiments = project({ "package.json": { dependencies: { next: "16.0.0", react: "19.2.0" } }, "docs/growth/experiments/paywall-annual-first.md": EXPERIMENT() });
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, withExperiments);
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-exp-")), "experiment.mjs");
writeFileSync(SCRIPT, plan.actions.find((a) => a.rel === ".github/scripts/experiment.mjs").content);
const ex = await import(pathToFileURL(SCRIPT).href);

test("setup: UI packages get the ux rule; the experiments step needs an experiment registry", () => {
  assert.deepEqual(plan.profiles, ["site", "ux"]);
  assert.ok(plan.actions.some((a) => a.rel === ".claude/rules/growth/growth-ux.md"));
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.ok(cfg.verify.fast.some((s) => s.name === "experiments" && s.run === "node .github/scripts/experiment.mjs lint"));
  const bare = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ "package.json": { dependencies: { vue: "3.5.0" } } }));
  const bareCfg = JSON.parse(bare.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.ok(!(bareCfg.verify.fast ?? []).some((s) => s.name === "experiments"));
  assert.ok(bare.actions.some((a) => a.rel === ".github/scripts/experiment.mjs"), "the script is there for when the first experiment is written");
});

test("normal distribution helpers match known values", () => {
  assert.ok(Math.abs(ex.normInv(0.975) - 1.959964) < 1e-5);
  assert.ok(Math.abs(ex.normInv(0.8) - 0.841621) < 1e-5);
  assert.ok(Math.abs(ex.normInv(0.01) + 2.326348) < 1e-5);
  assert.ok(Math.abs(ex.normCdf(1.96) - 0.975) < 1e-4);
  assert.ok(Math.abs(ex.normCdf(-1.645) - 0.05) < 1e-4);
  assert.throws(() => ex.normInv(1), /between 0 and 1/);
});

test("sample size matches the standard two-proportion formula (Fleiss, no continuity correction)", () => {
  assert.equal(ex.sampleSize({ baseline: 0.1, mde: 0.02, absolute: true }).perArm, 3841);
  assert.equal(ex.sampleSize({ baseline: 0.2, mde: 0.25 }).perArm, 1094);
  assert.ok(ex.sampleSize({ baseline: 0.1, mde: 0.02, absolute: true, power: 0.9 }).perArm > 3841, "more power needs more users");
  assert.throws(() => ex.sampleSize({ baseline: 0.9, mde: 0.2 }), /between 0 and 1/);
  const r = ex.run(["size", "--baseline", "0.1", "--mde", "0.02", "--absolute", "--daily", "1000"]);
  assert.equal(r.code, 0);
  assert.match(r.lines.join("\n"), /sample per arm: 3841; total for 2 arms: 7682/);
  assert.match(r.lines.join("\n"), /days at 1000 eligible users a day: 8/);
  assert.match(ex.run(["size", "--baseline", "0.1", "--mde", "0.2", "--arms", "3"]).lines.join("\n"), /Bonferroni/);
  assert.equal(ex.run(["size", "--baseline", "0.1"]).code, 2);
});

test("result: z-test, confidence interval, and a warning before the planned sample", () => {
  const r = ex.twoProportion({ conversions: 120, n: 2400 }, { conversions: 150, n: 2410 });
  assert.ok(Math.abs(r.z - 1.844) < 0.001);
  assert.ok(Math.abs(r.p - 0.0652) < 0.001);
  assert.equal(r.significant, false);
  assert.ok(r.ci[0] < 0 && r.ci[1] > 0, "the interval crosses zero when the test is not significant");
  const big = ex.twoProportion({ conversions: 400, n: 8000 }, { conversions: 500, n: 8000 });
  assert.equal(big.significant, true);
  assert.ok(big.ci[0] > 0);
  const cli = ex.run(["result", "--a", "120/2400", "--b", "150/2410", "--planned", "3841"]);
  assert.match(cli.lines.join("\n"), /not significant at alpha 0.05/);
  assert.match(cli.lines.join("\n"), /warning: the planned sample/);
  assert.throws(() => ex.run(["result", "--a", "12", "--b", "1/2"]), /--a must be/);
});

function lintOf(files) {
  const root = project(Object.fromEntries(Object.entries(files).map(([name, text]) => [`docs/growth/experiments/${name}`, text])));
  return ex.run(["lint"], root);
}

test("lint: a complete draft and a properly decided experiment pass", () => {
  assert.equal(lintOf({ "paywall-annual-first.md": EXPERIMENT() }).code, 0);
  const decided = EXPERIMENT({ status: "decided", started_on: "2026-10-01", decided_on: "2026-10-29", actual_sample_per_arm: "39800", result: "B +6% revenue per user, CI [1%, 11%]", decision: "ship annual-first" });
  const r = lintOf({ "paywall-annual-first.md": decided, "README.md": "# Experiments\n" });
  assert.deepEqual(r.lines.slice(1), []);
  assert.equal(r.code, 0);
});

test("lint: missing fields, two primary metrics, one variant, bad numbers and statuses are errors", () => {
  const r = lintOf({ "x.md": EXPERIMENT({ id: "x", owner: null, primary_metric: "revenue, retention", variants: "[control]", mde: "big", status: "live" }), "y.md": "# no frontmatter\n" });
  const text = r.lines.join("\n");
  for (const m of [/owner is missing/, /one primary metric only/, /at least two entries/, /mde must be a positive/, /status must be one of/, /no frontmatter/]) assert.match(text, m);
  assert.equal(r.code, 1);
});

test("lint: an experiment decided before its stop rule was met is an error unless the early stop is recorded", () => {
  const early = EXPERIMENT({ status: "decided", started_on: "2026-10-01", decided_on: "2026-10-08", actual_sample_per_arm: "9000", result: "B looked better", decision: "ship" });
  assert.match(lintOf({ "paywall-annual-first.md": early }).lines.join("\n"), /decided before the stop rule was met \(actual_sample_per_arm 9000 of 39500, 7 of 28 days\)/);
  const reasoned = early.replace("status: decided", "status: decided\nearly_stop_reason: the guardrail refund rate doubled in arm B");
  assert.equal(lintOf({ "paywall-annual-first.md": reasoned }).code, 0);
  const longEnough = EXPERIMENT({ status: "decided", started_on: "2026-10-01", decided_on: "2026-10-30", actual_sample_per_arm: "20000", result: "no difference", decision: "keep control" });
  assert.equal(lintOf({ "paywall-annual-first.md": longEnough }).code, 0, "the planned duration was reached");
  assert.match(lintOf({ "paywall-annual-first.md": EXPERIMENT({ status: "running" }) }).lines.join("\n"), /needs started_on/);
  assert.match(lintOf({ "paywall-annual-first.md": EXPERIMENT({ status: "stopped", started_on: "2026-10-01" }) }).lines.join("\n"), /early_stop_reason/);
});

test("lint: ids are unique and match the file name; list syntax and quotes are read", () => {
  const r = lintOf({ "a.md": EXPERIMENT({ id: "a" }), "b.md": EXPERIMENT({ id: "a" }) });
  assert.match(r.lines.join("\n"), /id a is also used by a\.md/);
  assert.match(r.lines.join("\n"), /the file name should be a\.md/);
  const fm = ex.frontmatter('---\nid: "q"\nvariants:\n  - control\n  - "fast onboarding"\nprimary_metric: activation # day 1\n---\n');
  assert.deepEqual(fm, { id: "q", variants: ["control", "fast onboarding"], primary_metric: "activation" });
  assert.match(ex.run(["lint", "missing-dir"], project({})).lines.join("\n"), /does not exist/);
  assert.equal(ex.run(["nope"]).code, 2);
});
