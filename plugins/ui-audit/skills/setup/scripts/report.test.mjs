// The decision report and decisions (U4): rendering in both forms, evidence crops, scores, the first-use choice, and
// the round trip of do / later / won't from the page to ui-audit/decisions.json and back into the report.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "./engine.mjs";

const { encodePng, decodePng } = await load("core/png.mjs");
const { nodeCropper } = await load("core/crop.mjs");
const { runAudit } = await load("core/run.mjs");
const { resolveConfig } = await load("core/config.mjs");
const report = await load("core/decision-report.mjs");
const dec = await load("core/decisions.mjs");
const { main } = await load("cli.mjs");

const FP = "0123456789abcdef";
const d = (o = {}) => ({ value: "do", at: "2026-01-15T10:00:00.000Z", ...o });

test("decisions: the file, a bare map and artifact rows normalize alike; a won't needs a reason", () => {
  const want = { [FP]: d() };
  assert.deepEqual(dec.normalizeDecisions({ schemaVersion: "1", decisions: want }), want);
  assert.deepEqual(dec.normalizeDecisions(want), want);
  assert.deepEqual(dec.normalizeDecisions([{ id: FP, data: d() }]), want);
  assert.deepEqual(dec.normalizeDecisions([{ fingerprint: FP, ...d() }]), want);
  assert.throws(() => dec.normalizeDecisions({ [FP]: d({ value: "wont" }) }), /needs a reason/);
  assert.throws(() => dec.normalizeDecisions({ [FP]: d({ value: "maybe" }) }), /must be one of/);
  assert.throws(() => dec.normalizeDecisions({ "not-a-fingerprint": d() }), /not a finding fingerprint/);
  assert.throws(() => dec.normalizeDecisions({ [FP]: d({ at: "yesterday" }) }), /not a date/);
});

test("decisions: the later decision wins; the file is sorted for small diffs", () => {
  const other = "fedcba9876543210";
  const known = { [FP]: d({ value: "later", at: "2026-01-16T00:00:00.000Z" }) };
  const { decisions, changed } = dec.mergeDecisions(known, { [FP]: d(), [other]: d({ value: "wont", reason: "by-design" }) });
  assert.equal(decisions[FP].value, "later", "an older decision does not overwrite a newer one");
  assert.equal(changed, 1);
  const text = dec.decisionsFile({ [other]: decisions[other], [FP]: decisions[FP] });
  assert.ok(text.indexOf(FP) < text.indexOf(other));
});

test("scores: 100 minus weighted open findings per screen; a won't does not count", () => {
  const f = (severity, screen, fingerprint) => ({ severity, screens: [screen], status: "new", fingerprint });
  const s = report.screenScores([f("high", "a", "1"), f("low", "a", "2"), f("medium", "b", "3")], ["a", "b", "c"], { 1: { value: "wont" } });
  assert.deepEqual(s.map((x) => [x.key, x.score]), [["a", 98], ["b", 95], ["c", 100]]);
});

// ---------- a recorded run with screenshots ----------

const SNAP = {
  viewport: { w: 400, h: 300, dpr: 1 },
  nodes: [
    { path: "body", id: 0, parent: -1, tag: "body", bounds: { x: 0, y: 0, w: 400, h: 300 } },
    { path: "[data-testid=\"price-note\"]", id: 1, parent: 0, text: "Prices include VAT </script><img src=x onerror=alert(1)>", bounds: { x: 20, y: 20, w: 120, h: 20 }, metrics: { scrollW: 120, clientW: 120, scrollH: 60, clientH: 20 } },
  ],
};
const img = (w, h) => {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([(i * 13) % 256, (i * 29) % 256, 90, 255], i * 4);
  return encodePng({ w, h, data });
};
function driver(root) {
  let screen;
  let combo;
  return {
    async open(_t, c) {
      combo = c;
    },
    async navigate(s) {
      screen = s;
    },
    async settle() {},
    async applyState() {},
    async snapshot() {
      const base = `ui-audit/out/shots/${screen.key}--${combo.id}`;
      mkdirSync(join(root, "ui-audit/out/shots"), { recursive: true });
      writeFileSync(join(root, `${base}-full.png`), img(400, 300));
      writeFileSync(join(root, `${base}-first.png`), img(400, 300));
      return { ...structuredClone(SNAP), screenshot: { full: `${base}-full.png`, firstScreen: `${base}-first.png` } };
    },
    async runA11yEngine() {
      return [];
    },
    async close() {},
  };
}
async function audited(extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-report-"));
  const raw = { targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "400x300", theme: ["light"] }] }, screens: [{ key: "orders", route: "/o" }, { key: "account", route: "/a" }], ...extra };
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify(raw, null, 2));
  const { config, missing } = resolveConfig(raw, {});
  const { results } = await runAudit({ root, config, missing, driver: driver(root), now: "2026-01-15", generatedAt: "2026-01-15T10:00:00.000Z" });
  return { root, config, results };
}
const io = (lines) => ({ out: (l) => lines.push(l), err: (l) => lines.push(l), cropper: nodeCropper() });

test("html report: one self-contained file with filters, decisions, scores, a gallery and checked evidence crops", async () => {
  const { root, config, results } = await audited();
  const r = await report.buildReport({ root, config, results, mode: "html", cropper: nodeCropper() });
  const html = readFileSync(r.path, "utf8");
  assert.match(html, /^<!DOCTYPE html>/);
  for (const id of ["fClass", "fSev", "fScreen", "fDec", "scores", "gal", "download"]) assert.match(html, new RegExp(`id="${id}"`)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- constant ids of this test
  assert.doesNotMatch(html, /\b(src|href)="https?:/, "nothing loads from the network");
  assert.doesNotMatch(html, /<script[^>]*\ssrc=/);
  const data = report.readReportData(html);
  assert.equal(data.mode, "html");
  assert.deepEqual(data.screens.map((s) => s.key), ["orders", "account"]);
  const spill = data.findings.find((f) => f.rule === "text-spill");
  assert.ok(spill.img, "the rule finding has an evidence crop");
  const crop = decodePng(Buffer.from(data.urls[spill.img].split(",")[1], "base64"));
  assert.deepEqual([crop.w, crop.h], [152, 52], "the box (120×20) padded by 16 px and clamped");
  assert.equal(data.gallery.length, 2);
  // Page text is data, never markup: the closing tag in a finding's text cannot end the data element.
  assert.equal((html.match(/<\/script>/g) ?? []).length, 2);
});

test("artifact report: index.html with relative images; screens kept from the AI get no images there", async () => {
  const { root, config, results } = await audited({ safety: { aiExcludeScreens: ["account"] } });
  const r = await report.buildReport({ root, config, results, mode: "artifact", cropper: nodeCropper() });
  const html = readFileSync(r.path, "utf8");
  const data = report.readReportData(html);
  assert.equal(data.mode, "artifact");
  assert.match(html, /claude\.use\("db"\)/);
  assert.match(html, /db\.doc\("decisions\/" \+ fp\)/);
  assert.ok(Object.values(data.urls).every((u) => /^img\/[eg]\d+\.png$/.test(u)));
  assert.deepEqual(readdirSync(join(r.dir, "img")).sort(), Object.values(data.urls).map((u) => u.slice(4)).sort());
  assert.deepEqual(data.gallery.map((g) => g.screen), ["orders"]);
  assert.ok(data.findings.filter((f) => f.screens.includes("account")).every((f) => !f.img));
  assert.ok(!Object.values(data.urls).some((u) => u.startsWith("data:")));
});

test("first use: no report type asks the user; --type --remember records the answer in ui-audit/config.json", async () => {
  const { root } = await audited();
  const lines = [];
  assert.equal(await main(["report", "--root", root], io(lines)), 2);
  assert.match(lines.join("\n"), /output.report.type is not set: ask the user/);
  assert.equal(await main(["report", "--root", root, "--type", "html", "--remember"], io(lines)), 0);
  const cfg = JSON.parse(readFileSync(join(root, "ui-audit/config.json"), "utf8"));
  assert.equal(cfg.output.report.type, "html");
  assert.deepEqual(cfg.screens.map((s) => s.key), ["orders", "account"], "the rest of the file is kept");
  assert.equal(await main(["report", "--root", root], io(lines)), 0);
  assert.ok(existsSync(join(root, "ui-audit/out/report/report.html")));
});

test("round trip: decisions from the page go to ui-audit/decisions.json and back into the next report", async () => {
  const { root } = await audited({ output: { report: { type: "html" } } });
  const lines = [];
  assert.equal(await main(["report", "--root", root], io(lines)), 0);
  const data = report.readReportData(readFileSync(join(root, "ui-audit/out/report/report.html"), "utf8"));
  const [a, b] = data.findings;
  // What the page's Copy or Download gives: the decisions file format.
  const fromPage = { schemaVersion: "1", decisions: { [a.fp]: { value: "do", note: "next sprint", by: "ayse", at: "2026-01-16T09:00:00.000Z", title: a.title }, [b.fp]: { value: "wont", reason: "false-positive", at: "2026-01-16T09:01:00.000Z" } } };
  writeFileSync(join(root, "ui-audit/decisions-import.json"), JSON.stringify(fromPage));
  assert.equal(await main(["decisions", "import", "ui-audit/decisions-import.json", "--root", root], io(lines)), 0);
  assert.match(lines.at(-1), /2 changed, 2 in ui-audit\/decisions.json/);
  const saved = JSON.parse(readFileSync(join(root, "ui-audit/decisions.json"), "utf8"));
  assert.deepEqual(saved.decisions[a.fp], fromPage.decisions[a.fp]);
  assert.equal(await main(["report", "--root", root], io(lines)), 0);
  const again = report.readReportData(readFileSync(join(root, "ui-audit/out/report/report.html"), "utf8"));
  assert.deepEqual(again.decisions, saved.decisions);
  assert.equal(again.findings.find((f) => f.fp === a.fp).fp, a.fp);
  // A bad file changes nothing.
  writeFileSync(join(root, "ui-audit/bad.json"), JSON.stringify({ [a.fp]: { value: "wont", at: "2026-01-17T00:00:00Z" } }));
  assert.equal(await main(["decisions", "import", "ui-audit/bad.json", "--root", root], io(lines)), 2);
  assert.deepEqual(JSON.parse(readFileSync(join(root, "ui-audit/decisions.json"), "utf8")), saved);
});

test("artifact decisions are read back from its data rows into a git-ignored copy", async () => {
  const { root, results } = await audited({ output: { report: { type: "artifact" } } });
  const fp = results.findings[0].fingerprint;
  writeFileSync(join(root, "rows.json"), JSON.stringify([{ id: fp, data: { value: "later", note: "after launch", at: "2026-01-16T09:00:00.000Z" } }]));
  const lines = [];
  assert.equal(await main(["decisions", "import", "rows.json", "--root", root], io(lines)), 0);
  assert.ok(existsSync(join(root, "ui-audit/out/decisions.json")));
  assert.ok(!existsSync(join(root, "ui-audit/decisions.json")));
});

test("rules stats: decisions per rule and the false-positive rate (Q1)", () => {
  const at = "2026-01-16T09:00:00.000Z";
  const d = {
    "0000000000000001": { value: "wont", reason: "false-positive", at, rule: "covered" },
    "0000000000000002": { value: "do", at, rule: "covered" },
    "0000000000000003": { value: "wont", reason: "by-design", at },
    "0000000000000004": { value: "later", at },
  };
  const stats = dec.ruleStats(d, [{ fingerprint: "0000000000000003", rule: "page-length" }]);
  assert.deepEqual(stats.map((s) => [s.rule, s.decided, s.falsePositive, s.falsePositiveRate]), [["covered", 2, 1, 0.5], ["(unknown rule)", 1, 0, 0], ["page-length", 1, 0, 0]]);
  assert.deepEqual(dec.ruleStats({}), []);
});
