// Every rule's bad and good Snapshot fixture (fixtures/rules/<rule>/*.json), without a browser. The same rules'
// HTML fixtures run in a real Chromium in the ui-audit-fixtures workflow (browser-fixtures.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "rules");
const { RULES, runRules, inventory, thresholdsFor, withoutTwins } = await load("rules/index.mjs");
const { normalizeSnapshot } = await load("core/snapshot.mjs");
const matches = (rule) => (i) => i.rule === rule || i.rule.startsWith(`${rule}/`); // axe/<id>, atf/<check>

test("every rule has bad and good Snapshot fixtures, and a web rule bad and good HTML fixtures", () => {
  for (const rule of RULES) {
    const dir = join(FIXTURES, rule.id);
    assert.ok(existsSync(dir), `fixtures/rules/${rule.id} is missing`);
    const files = readdirSync(dir);
    // A native-only rule's fixtures are recorded Snapshots (plan §4); there is no page to render.
    const web = rule.platforms.some((p) => p === "web" || p === "mobile-web");
    for (const kind of ["bad", "good"]) {
      assert.ok(files.some((f) => f.startsWith(kind) && f.endsWith(".json")), `${rule.id}: no ${kind}*.json`);
      if (web) assert.ok(files.includes(`${kind}.html`), `${rule.id}: no ${kind}.html`);
      else assert.ok(!files.some((f) => f.endsWith(".html")), `${rule.id}: a native rule has no HTML fixture`);
    }
  }
  assert.deepEqual(readdirSync(FIXTURES).sort(), RULES.map((r) => r.id).sort(), "a fixture folder without a rule");
});

for (const rule of readdirSync(FIXTURES).sort()) {
  for (const file of readdirSync(join(FIXTURES, rule)).filter((f) => f.endsWith(".json")).sort()) {
    const fixture = JSON.parse(readFileSync(join(FIXTURES, rule, file), "utf8"));
    test(`${rule}/${file}: ${fixture.description}`, () => {
      assert.equal(fixture.rule, rule);
      const issues = runRules(normalizeSnapshot({ screen: "fixture", ...fixture.snapshot }), { rules: { override: fixture.override ?? {} } }).filter(matches(rule));
      if (file.startsWith("bad")) {
        assert.ok(issues.length > 0, "the bad fixture must be reported");
        for (const i of issues) {
          assert.ok(i.observation, "an observation");
          assert.ok(i.path, "an element path");
          assert.ok(["error", "warning"].includes(i.gate));
          assert.ok(i.evidence && "image" in i.evidence, "evidence");
        }
      } else assert.deepEqual(issues.map((i) => i.observation), [], "the good fixture must not be reported");
    });
  }
}

test("thresholds: rules.override changes a limit per platform, a bare number or turns a rule off", () => {
  const small = RULES.find((r) => r.id === "small-target");
  assert.equal(thresholdsFor(small, { rules: { override: { "small-target": 44 } } }, "web").web, 44);
  assert.equal(thresholdsFor(small, { rules: { override: { "small-target": { web: 32 } } } }, "web").web, 32);
  assert.equal(thresholdsFor(small, { rules: { override: { "small-target": "off" } } }, "web"), null);
  // Two 30 px buttons side by side: under 44 a target-sized circle around one meets the other (WCAG 2.5.8 spacing).
  const snap = normalizeSnapshot({ nodes: [{ path: "x", interactive: true, role: "button", name: "x", bounds: { x: 0, y: 0, w: 30, h: 30 } }, { path: "y", interactive: true, role: "button", name: "y", bounds: { x: 32, y: 0, w: 30, h: 30 } }] });
  assert.equal(runRules(snap, { rules: { override: {} } }).filter((i) => i.rule === "small-target").length, 0);
  assert.equal(runRules(snap, { rules: { override: { "small-target": 44 } } }).filter((i) => i.rule === "small-target").length, 2);
  assert.equal(runRules(snap, { rules: { override: { "small-target": "off" } } }).filter((i) => i.rule === "small-target").length, 0);
});

test("rules carry their platform tags: a web-only rule does not run on a native snapshot", () => {
  const snap = normalizeSnapshot({ combo: { platform: "android", id: "android-x", cls: "android:compact" }, scroll: { overflowX: true, scrollWidth: 2000 } });
  assert.equal(runRules(snap, { rules: { override: {} } }).filter((i) => i.rule === "page-overflow-x").length, 0);
});

test("axe violations become a11y findings with WCAG references", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "axe", "bad.json"), "utf8"));
  const [i] = runRules(normalizeSnapshot(fx.snapshot), { rules: { override: {} } }).filter((x) => x.rule.startsWith("axe/"));
  assert.equal(i.rule, "axe/color-contrast");
  assert.equal(i.source, "a11y-engine");
  assert.equal(i.severity, "high");
  assert.deepEqual(i.references, ["WCAG 1.4.3"]);
});

test("inventory lists the distinct type sizes, colours and radii a screen uses", () => {
  const snap = normalizeSnapshot({
    nodes: [
      { path: "a", text: "A", bounds: { x: 0, y: 0, w: 10, h: 10 }, style: { fontSize: 14, color: "rgb(0, 0, 0)", radius: "4px" } },
      { path: "b", text: "B", bounds: { x: 0, y: 0, w: 10, h: 10 }, style: { fontSize: 16, color: "rgb(0, 0, 0)", radius: "8px" } },
      { path: "c", text: "C", hidden: true, bounds: { x: 0, y: 0, w: 10, h: 10 }, style: { fontSize: 99 } },
    ],
  });
  const inv = inventory(snap);
  assert.deepEqual(inv.fontSizes, [14, 16]);
  assert.deepEqual(inv.colors, ["rgb(0, 0, 0)"]);
  assert.deepEqual(inv.radii, ["4px", "8px"]);
});

test("thresholds: an object override sets named thresholds, for every platform or for one", () => {
  const wrap = RULES.find((r) => r.id === "button-wrap");
  assert.equal(thresholdsFor(wrap, { rules: { override: { "button-wrap": { maxWords: 2 } } } }, "web").maxWords, 2);
  assert.equal(thresholdsFor(wrap, { rules: { override: { "button-wrap": { "mobile-web": { maxWords: 3 } } } } }, "mobile-web").maxWords, 3);
  assert.equal(thresholdsFor(wrap, { rules: { override: { "button-wrap": { "mobile-web": { maxWords: 3 } } } } }, "web").maxWords, 4);
  const failed = RULES.find((r) => r.id === "failed-request");
  assert.deepEqual(thresholdsFor(failed, { rules: { override: { "failed-request": { ignore: ["**/beacon"] } } } }, "web").ignore, ["**/beacon"]);
});

test("axe best practices (rules.axeBestPractice) are warnings; WCAG violations stay errors", () => {
  const snap = normalizeSnapshot({ screen: "s", a11yViolations: [
    { id: "region", impact: "moderate", tags: ["cat.keyboard", "best-practice"], help: "All content in landmarks", helpUrl: "u", nodes: [{ target: "p" }], bestPractice: true },
    { id: "image-alt", impact: "critical", tags: ["wcag2a", "wcag111"], help: "Images need alt", helpUrl: "u", nodes: [{ target: "img" }] },
  ] });
  const issues = runRules(snap, { rules: { override: {} } }).filter((i) => i.rule.startsWith("axe/"));
  assert.equal(issues.find((i) => i.rule === "axe/region").gate, "warning");
  assert.equal(issues.find((i) => i.rule === "axe/image-alt").gate, "error");
});

test("layout findings carry a likely cause when the computed style shows one (Q5)", () => {
  const causes = {};
  for (const rule of ["text-spill", "offscreen-x", "covered", "ancestor-clip", "page-overflow-x", "squeezed"]) {
    const fx = JSON.parse(readFileSync(join(FIXTURES, rule, "bad.json"), "utf8"));
    const issues = runRules(normalizeSnapshot({ screen: "fixture", ...fx.snapshot }), { rules: { override: {} } }).filter((i) => i.rule === rule);
    causes[rule] = issues.map((i) => i.measured.cause).filter(Boolean);
    for (const i of issues) if (i.measured.cause) assert.ok(i.observation.endsWith(`Likely cause: ${i.measured.cause}.`), i.observation);
  }
  const explained = Object.entries(causes).filter(([, c]) => c.length).map(([r]) => r);
  assert.ok(["text-spill", "offscreen-x", "ancestor-clip", "squeezed"].every((r) => explained.includes(r)), `causes for ${explained.join(", ")}: ${JSON.stringify(causes)}`);
});

test("a likely cause never fails a screen: a node without style or metrics gives none (Q5)", async () => {
  const { causeOf } = await load("rules/explain.mjs");
  const snap = normalizeSnapshot({ screen: "s", viewport: { w: 400, h: 800 }, nodes: [] });
  for (const rule of ["text-spill", "offscreen-x", "covered", "ancestor-clip", "text-overlap", "squeezed"]) {
    assert.equal(causeOf({ rule, measured: {} }, { path: "x", bounds: { x: 0, y: 0, w: 10, h: 10 } }, snap), null, rule);
    assert.doesNotThrow(() => causeOf({ rule, measured: {} }, null, snap), rule);
  }
});

test("one defect is one finding: axe's report of an element a rule already reported is dropped", () => {
  const box = { x: 10, y: 10, w: 20, h: 20 };
  const issue = (rule, extra = {}) => ({ rule, bounds: box, confidence: 1, measured: {}, ...extra });
  const rules = (list, nodes) => withoutTwins(list, nodes).map((i) => i.rule);
  assert.deepEqual(rules([issue("small-target"), issue("axe/target-size")]), ["small-target"]);
  assert.deepEqual(rules([issue("sr-text", { measured: { missing: "name" } }), issue("axe/link-name")]), ["sr-text"]);
  // sr-text about a missing role says nothing about the name; another element, or a less sure rule, drops nothing.
  assert.equal(rules([issue("sr-text", { measured: { missing: "role" } }), issue("axe/link-name")]).length, 2);
  assert.equal(rules([issue("small-target", { bounds: { ...box, x: 90 } }), issue("axe/target-size")]).length, 2);
  assert.equal(rules([issue("small-target", { confidence: 0.5 }), issue("axe/target-size")]).length, 2);
  // A collapsed container leaves a sliver of the control: axe measured the sliver.
  assert.deepEqual(rules([issue("axe/target-size")], [{ interactive: true, bounds: box, visibleBounds: { ...box, h: 3 }, clippedBy: "nav" }]), []);
});

test("repeats of one component are one finding with a count (format, offscreen-x)", () => {
  const cell = (id, y, text) => ({ id, parent: -1, path: `td-${id}`, signature: "table>td", tag: "td", text, bounds: { x: 10, y, w: 120, h: 24 } });
  const dates = runRules(normalizeSnapshot({ nodes: [cell(0, 10, "2011/04/25"), cell(1, 40, "2011/07/25"), cell(2, 70, "2009/01/12")] }), { rules: { override: {} } }).filter((i) => i.rule === "format");
  assert.equal(dates.length, 1);
  assert.equal(dates[0].measured.alike, 2);
  const cards = [0, 1, 2].map((i) => ({ id: i, parent: -1, path: `card-${i}`, signature: "card", text: "Card", bounds: { x: 1200, y: i * 100, w: 200, h: 40 } }));
  const off = runRules(normalizeSnapshot({ nodes: cards }), { rules: { override: {} } }).filter((i) => i.rule === "offscreen-x");
  assert.equal(off.length, 1);
  assert.equal(off[0].measured.alike, 2);
});

test("pseudo-loc: an error for an app with two locales, a warning for one that ships a single language", () => {
  const fx = JSON.parse(readFileSync(join(FIXTURES, "pseudo-loc", "bad.json"), "utf8"));
  const gates = (oneLocale) => runRules(Object.assign(normalizeSnapshot(fx.snapshot), { oneLocale }), { rules: { override: {} } }).filter((i) => i.rule === "pseudo-loc").map((i) => i.gate);
  assert.ok(gates(true).length > 0);
  assert.deepEqual([...new Set(gates(true))], ["warning"]);
  assert.deepEqual([...new Set(gates(false))], ["error"]);
});
