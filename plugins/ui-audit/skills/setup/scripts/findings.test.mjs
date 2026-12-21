// Fingerprints, grouping, short ids, clusters, baseline and diff.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./engine.mjs";

const { fingerprint, buildFindings, resolvedFindings, clusters, baselineOf, gateFailures, toConfirm, minConfidence } = await load("core/findings.mjs");
const { resolveConfig, ConfigError } = await load("core/config.mjs");

const issue = (o = {}) => ({
  rule: "small-target", class: "a11y", source: "rule", gate: "error", severity: "medium", confidence: 1, platform: "web",
  screen: "home", combo: "web-1440x900-light", comboClass: "web:expanded", path: "role=button[name=\"Close\"]", signature: "role=button[name=\"Close\"]",
  bounds: { x: 0, y: 0, w: 18, h: 18 }, measured: {}, title: "Touch target too small", observation: "18×18", recommendation: "", references: [],
  evidence: { image: "ui-audit/out/shots/home.png", box: null }, ...o,
});

test("fingerprint: rule + screen + stable path + combination class; theme and position do not change it", () => {
  const a = fingerprint(issue());
  assert.equal(a, fingerprint(issue({ combo: "web-1440x900-dark", bounds: { x: 5, y: 5, w: 18, h: 18 } })));
  assert.notEqual(a, fingerprint(issue({ comboClass: "web:compact" })));
  assert.notEqual(a, fingerprint(issue({ screen: "cart" })));
  assert.notEqual(a, fingerprint(issue({ path: "role=button[name=\"Open\"]" })));
  assert.notEqual(a, fingerprint(issue({ rule: "covered" })));
  assert.match(a, /^[0-9a-f]{16}$/);
});

test("one defect in light and dark is one finding with two combinations", () => {
  const f = buildFindings([issue(), issue({ combo: "web-1440x900-dark" })], { now: "2026-01-15" });
  assert.equal(f.length, 1);
  assert.deepEqual(f[0].combos, ["web-1440x900-dark", "web-1440x900-light"]);
  assert.equal(f[0].instances.length, 2);
  assert.equal(f[0].status, "new");
  assert.equal(f[0].schemaVersion, "1");
});

test("short ids: class letter and rank, most severe first", () => {
  const f = buildFindings([issue(), issue({ rule: "text-spill", class: "bug", severity: "high", path: "p" }), issue({ rule: "raw-key", class: "content", severity: "high", path: "h1" }), issue({ path: "x" })], { now: "2026-01-15" });
  assert.deepEqual(f.map((x) => x.id), ["C1", "B1", "A1", "A2"]);
});

test("baseline: known findings are open and keep firstSeen; missing ones on audited screens are resolved", () => {
  const first = buildFindings([issue(), issue({ path: "gone" }), issue({ screen: "cart", path: "elsewhere" })], { now: "2026-01-01" });
  const baseline = baselineOf(first, "2026-01-01");
  assert.equal(baseline.findings.length, 3);
  const second = buildFindings([issue(), issue({ path: "fresh" })], { baseline, now: "2026-01-15" });
  assert.deepEqual(second.map((f) => [f.instances[0].path, f.status]).sort(), [["fresh", "new"], ["role=button[name=\"Close\"]", "open"]]);
  assert.equal(second.find((f) => f.status === "open").firstSeen, "2026-01-01");
  const resolved = resolvedFindings(second, baseline, ["home"]);
  assert.deepEqual(resolved.map((r) => r.path), ["gone"], "a screen this run did not audit resolves nothing");
});

test("gate: only new findings whose rule is an error fail it", () => {
  const f = buildFindings([issue(), issue({ rule: "first-screen", class: "visual", gate: "warning", path: "p" })], { now: "2026-01-15" });
  assert.deepEqual(gateFailures(f).map((x) => x.rule), ["small-target"]);
  const open = buildFindings([issue()], { baseline: baselineOf(f, "x"), now: "2026-01-15" });
  assert.deepEqual(gateFailures(open), []);
});

test("gate: an error finding below gate.minConfidence is to confirm and does not fail it (Q1)", () => {
  const f = buildFindings([issue(), issue({ rule: "keyboard-cover", class: "bug", path: "input", confidence: 0.2 })], { now: "2026-01-15" });
  assert.deepEqual(gateFailures(f, 0.8).map((x) => x.rule), ["small-target"]);
  assert.deepEqual(toConfirm(f, 0.8).map((x) => x.rule), ["keyboard-cover"]);
  assert.deepEqual(gateFailures(f, 0).map((x) => x.rule).sort(), ["keyboard-cover", "small-target"], "minConfidence 0 gates every error finding");
  // A finding's confidence is its surest instance.
  const two = buildFindings([issue({ confidence: 0.5 }), issue({ combo: "web-1440x900-dark", confidence: 0.9 })], { now: "2026-01-15" });
  assert.equal(two[0].confidence, 0.9);
  const { config } = resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }] });
  assert.equal(minConfidence(config), 0.8, "the default");
  assert.equal(minConfidence(resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }], gate: { minConfidence: 0.5 } }).config), 0.5);
  assert.throws(() => resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }], gate: { minConfidence: 1.5 } }), ConfigError);
});

test("clusters: the same rule on the same component across screens", () => {
  const f = buildFindings([issue(), issue({ screen: "cart" }), issue({ screen: "cart", rule: "covered", class: "bug" })], { now: "2026-01-15" });
  const c = clusters(f);
  assert.equal(c.length, 1);
  assert.equal(c[0].rule, "small-target");
  assert.deepEqual(c[0].screens.sort(), ["cart", "home"]);
});
