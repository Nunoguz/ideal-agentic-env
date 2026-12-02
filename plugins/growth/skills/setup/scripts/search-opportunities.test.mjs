// The search-opportunities script growth:setup installs, rendered as setup renders it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const project = mkdtempSync(join(tmpdir(), "iae-growth-so-"));
put(project, "package.json", JSON.stringify({ dependencies: { next: "16.0.0" } }));
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project);
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-so-")), "search-opportunities.mjs");
writeFileSync(SCRIPT, plan.actions.find((a) => a.rel === ".github/scripts/search-opportunities.mjs").content);
const so = await import(pathToFileURL(SCRIPT).href);

const csv = (rows) => rows.map((r) => r.map((c) => (/[",\n]/.test(String(c)) ? `"${String(c).replace(/"/g, '""')}"` : c)).join(",")).join("\r\n");

// Six queries at position 5 (one with a far lower CTR), two striking-distance queries, one beyond page two.
const QUERIES = [
  ["Top queries", "Clicks", "Impressions", "CTR", "Position"],
  ["habit tracker", 50, 1000, "5%", "5.1"],
  ["streak app", 52, 1000, "5.2%", "4.9"],
  ["daily habits", 48, 1000, "4.8%", "5.2"],
  ["habit app free", 50, 1000, "5%", "5.0"],
  ["routine planner", 51, "1,000", "5.1%", "5.3"],
  ["best habit tracker", 10, 1000, "1%", "5.0"],
  ["habit tracker with streak freeze", 3, 400, "0.75%", "12.4"],
  ["tiny note", 0, 20, "0%", "8.0"],
  ["how to build a habit", 1, 900, "0.1%", "27.0"],
];
const PAGES = [
  ["Top pages", "Clicks", "Impressions", "CTR", "Position"],
  ["https://example.com/", 200, 5000, "4%", "4.0"],
  ["https://example.com/blog/streaks/", 40, 2000, "2%", "9.0"],
];

function exportDir(files) {
  const dir = mkdtempSync(join(tmpdir(), "iae-gsc-"));
  for (const [name, content] of Object.entries(files)) put(dir, name, content);
  return dir;
}

test("parseCsv handles quotes, doubled quotes, CRLF, a BOM and tabs", () => {
  assert.deepEqual(so.parseCsv('﻿a,b\r\n"x, y","say ""hi"""\r\n\r\n3,4'), [["a", "b"], ["x, y", 'say "hi"'], ["3", "4"]]);
  assert.deepEqual(so.parseCsv("a\tb\n1,5\t2"), [["a", "b"], ["1,5", "2"]]);
});

test("numbers in English and Turkish conventions", () => {
  assert.equal(so.count("1,234"), 1234);
  assert.equal(so.count("1.234"), 1234);
  assert.equal(so.decimal("4.2"), 4.2);
  assert.equal(so.decimal("4,2"), 4.2);
  assert.equal(so.decimal("1.234,5"), 1234.5);
  assert.equal(so.decimal("12.5%"), 12.5);
});

test("columns are found in English, Turkish and compare exports", () => {
  assert.deepEqual(so.mapColumns(["Top queries", "Clicks", "Impressions", "CTR", "Position"]), { query: 0, clicks: 1, impressions: 2, ctr: 3, position: 4 });
  assert.deepEqual(so.mapColumns(["En çok yapılan sorgular", "Tıklamalar", "Gösterimler", "TO", "Konum"]), { query: 0, clicks: 1, impressions: 2, ctr: 3, position: 4 });
  const cmp = so.mapColumns(["Top pages", "Last 28 days Clicks", "Previous 28 days Clicks", "Last 28 days Impressions", "Previous 28 days Impressions"]);
  assert.deepEqual(cmp, { page: 0, clicks: 1, prevClicks: 2, impressions: 3, prevImpressions: 4 });
});

test("an unzipped export folder gives striking distance, low CTR and unmet intent, and cites its files", () => {
  const dir = exportDir({ "Queries.csv": csv(QUERIES), "Pages.csv": csv(PAGES), "Dates.csv": csv([["Date", "Clicks", "Impressions"], ["2026-11-01", 1, 2]]), "Filters.csv": csv([["Filter", "Value"], ["Search type", "Web"]]) });
  const tables = so.loadExports(dir);
  assert.deepEqual(tables.map((t) => `${t.file}:${t.kind}`), ["Pages.csv:page", "Queries.csv:query"]);
  const r = so.analyse(tables);
  assert.equal(r.striking.length, 7);
  assert.equal(r.striking.at(-1).key, "habit tracker with streak freeze", "sorted by impressions");
  assert.ok(r.striking.some((x) => x.key === "habit tracker with streak freeze"));
  assert.ok(!r.striking.some((x) => x.key === "tiny note"), "below the impression floor");
  assert.ok(!r.striking.some((x) => x.key === "how to build a habit"));
  assert.deepEqual(r.lowCtr.map((x) => x.key), ["best habit tracker"]);
  assert.equal(r.lowCtr[0].source, "Queries.csv");
  assert.deepEqual(r.unmet.map((x) => x.key), ["how to build a habit"]);
  assert.ok(r.notes.some((n) => n.startsWith("cannibalization: skipped")));
  assert.ok(r.notes.some((n) => n.startsWith("decay: skipped")));
});

test("a query + page export finds cannibalization", () => {
  const dir = exportDir({
    "query-page.csv": csv([
      ["Query", "Landing Page", "Clicks", "Impressions", "Position"],
      ["habit tracker", "https://example.com/", 30, 600, "6.0"],
      ["habit tracker", "https://example.com/blog/habit-trackers/", 10, 500, "9.5"],
      ["habit tracker", "https://example.com/about/", 0, 20, "40"],
      ["streak app", "https://example.com/", 40, 900, "3.0"],
    ]),
  });
  const r = so.analyse(so.loadExports(dir));
  assert.equal(r.cannibalization.length, 1);
  assert.equal(r.cannibalization[0].query, "habit tracker");
  assert.deepEqual(r.cannibalization[0].pages.map((p) => p.page), ["https://example.com/", "https://example.com/blog/habit-trackers/"]);
  assert.ok(!r.notes.some((n) => n.startsWith("cannibalization")));
});

test("decay compares two periods, from --previous or from a compare export", () => {
  const before = exportDir({ "Queries.csv": csv([["Top queries", "Clicks", "Impressions", "Position"], ["habit tracker", 100, 2000, "3"], ["streak app", 40, 800, "5"], ["old feature", 30, 500, "4"]]) });
  const after = exportDir({ "Queries.csv": csv([["Top queries", "Clicks", "Impressions", "Position"], ["habit tracker", 50, 1900, "4"], ["streak app", 38, 800, "5"]]) });
  const r = so.analyse(so.loadExports(after), so.loadExports(before));
  assert.deepEqual(r.decay.map((d) => `${d.key}:${d.before}->${d.after}`), ["habit tracker:100->50", "old feature:30->0"]);
  const cmp = exportDir({ "Pages.csv": csv([["Top pages", "Last 3 months Clicks", "Previous 3 months Clicks", "Last 3 months Impressions", "Previous 3 months Impressions"], ["https://example.com/a/", 10, 80, 900, 1000], ["https://example.com/b/", 50, 52, 900, 900]]) });
  const c = so.analyse(so.loadExports(cmp));
  assert.deepEqual(c.decay.map((d) => d.key), ["https://example.com/a/"]);
  assert.ok(!c.notes.some((n) => n.startsWith("decay")));
});

test("JSON exports are read; API responses with keys arrays are not guessed at", () => {
  const dir = exportDir({ "rows.json": JSON.stringify({ rows: [{ query: "habit tracker", clicks: 5, impressions: 300, position: 7 }] }), "api.json": JSON.stringify({ rows: [{ keys: ["x"], clicks: 1, impressions: 2 }] }) });
  const tables = so.loadExports(dir);
  assert.deepEqual(tables.map((t) => t.file), ["rows.json"]);
  assert.equal(so.analyse(tables).striking[0].key, "habit tracker");
});

test("the CLI writes a dated report with every section, its sources and no volume estimates", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-so-cli-"));
  put(root, "exports/Queries.csv", csv(QUERIES));
  put(root, "exports/Pages.csv", csv(PAGES));
  const r = so.run(["--current", "exports", "--date", "2026-12-02"], root);
  assert.equal(r.code, 0);
  assert.equal(r.file, join(root, "docs/growth/opportunities-2026-12-02.md"));
  const md = readFileSync(r.file, "utf8");
  for (const h of ["## Sources", "## Striking distance", "## Low CTR for the position", "## Cannibalization", "## Decay", "## Unmet intent", "## Notes"]) assert.ok(md.includes(h), h);
  assert.match(md, /\| Queries\.csv \| current \| query \| 9 \|/);
  assert.match(md, /\| best habit tracker \| 5\.0 \| 1\.0% \| 5\.0% \|/);
  assert.match(md, /No search volume is estimated/);
  assert.doesNotMatch(md, /search volume: \d|monthly searches/i);
});

test("absolute paths for the export folder and the report are used as given", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-so-abs-"));
  const exports = exportDir({ "Queries.csv": csv(QUERIES) });
  const out = join(mkdtempSync(join(tmpdir(), "iae-so-out-")), "report.md");
  const r = so.run(["--current", exports, "--out", out, "--date", "2026-12-02"], root);
  assert.equal(r.file, out);
  assert.match(readFileSync(out, "utf8"), /## Striking distance/);
});

test("usage problems exit 2", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-so-usage-"));
  assert.equal(so.run([], root).code, 2);
  put(root, "empty/Filters.csv", csv([["Filter", "Value"]]));
  assert.match(so.run(["--current", "empty"], root).lines[0], /no query or page table/);
  assert.equal(so.run(["--current", "empty", "--date", "02.12.2026"], root).code, 2);
  assert.throws(() => so.run(["--current", "missing"], root), /does not exist/);
  assert.throws(() => so.run(["--nope"], root), /unknown argument/);
});
