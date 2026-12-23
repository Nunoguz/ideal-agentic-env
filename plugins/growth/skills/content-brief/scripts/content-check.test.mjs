import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkContent, fromDir, numbersIn, parseBrief, pathOf } from "./content-check.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(HERE, "content-check.mjs");
const TODAY = "2026-12-23";
// The skill's own example is the brief under test, so the two cannot drift apart.
const BRIEF = /```markdown\n([\s\S]*?)```/.exec(readFileSync(join(HERE, "..", "SKILL.md"), "utf8"))[1];
const PAGE = `<html><head><title>Pause 99%</title><script type="application/ld+json">{"@graph":[{"@type":"Article"},{"@type":["BreadcrumbList"]}]}</script></head>
<body><nav><a href="/">Home</a> 88%</nav><main><h1>How to pause a habit streak</h1><p>By Jane Doe, <time datetime="2026-12-20">20 December 2026</time></p>
<p>In our reviews 14<!-- --> of 90 mention it. <a href="https://www.example.com/help/pause/">A pause keeps the count</a> for 7 days.</p>
<a href="/pricing">what Pro includes</a></main></body></html>`;
const FEATURES = '<html><body><nav><a href="https://habitly.example/blog/pause-a-streak">pausing a streak</a></nav></body></html>';
const site = (over = {}) => {
  const pages = { "/blog/pause-a-streak/": PAGE, "/features": FEATURES, ...over };
  return async (path) => pages[path] ?? null;
};
const run = (brief = BRIEF, over = {}, opts = {}) => checkContent(brief, site(over), { today: TODAY, origins: ["https://habitly.example"], ...opts });
const codes = (found) => found.map((f) => f.code);
const withText = (text) => ({ "/blog/pause-a-streak/": PAGE.replace("<h1>", `<p>${text}</p><h1>`) });

test("a page that follows its brief passes", async () => {
  assert.deepEqual(await run(), []);
});

test("the example in SKILL.md parses into fields, evidence and links", () => {
  const { fields, evidence, links } = parseBrief(BRIEF);
  assert.equal(fields.Page, "/blog/pause-a-streak/");
  assert.equal(evidence.length, 2);
  assert.deepEqual(links.map((l) => l.direction), ["out", "in"]);
});

test("a brief without author, evidence or a link in is an error", async () => {
  assert.deepEqual(codes(await run(BRIEF.replace("Jane Doe", "TBD"))), ["brief-field"]);
  assert.ok(codes(await run(BRIEF.replace(/\| 14 of[^\n]*\n\| A pause[^\n]*\n/, ""))).includes("brief-evidence"));
  assert.ok(codes(await run(BRIEF.replace(/\| in [^\n]*\n/, ""))).includes("brief-link"));
});

test("evidence needs a source and a date that has passed", async () => {
  assert.ok(codes(await run(BRIEF.replace("review export, App Store", ""))).includes("evidence-source"));
  assert.ok(codes(await run(BRIEF.replace("2026-11-30", "last month"))).includes("evidence-date"));
  assert.ok(codes(await run(BRIEF.replace("2026-11-30", "2027-01-01"))).includes("evidence-date"));
  assert.deepEqual(await run(BRIEF.replace("2026-11-30", "2026-11")), []);
});

test("an unsourced percentage, price or multiple is an error, another number a warning", async () => {
  for (const text of ["73% of users", "yüzde olarak %73", "it costs $9", "3x faster", "99 TL", "1,5 kat"]) {
    const found = await run(BRIEF, withText(text));
    assert.deepEqual(found.map((f) => [f.level, f.code]), [["ERROR", "unsourced-number"]], text);
  }
  assert.deepEqual((await run(BRIEF, withText("asked 250 people"))).map((f) => f.level), ["WARN"]);
  assert.deepEqual(await run(BRIEF, withText("in 3 steps, since 2024, <code>--limit 500</code>")), []);
});

test("a number in the facts file is sourced", async () => {
  assert.deepEqual(await run(BRIEF, withText("Pro is $4 a month"), { facts: "- Pricing: Pro $4 a month" }), []);
});

test("numbers compare across separators", () => {
  assert.deepEqual(numbersIn("1.200 and 1,200 and 12,5 and 12.5").map((n) => n.value), ["1200", "1200", "12.5", "12.5"]);
});

test("an open gap fails the page", async () => {
  for (const text of ["[SOURCE NEEDED: churn]", "TODO: example", "Lorem ipsum dolor"]) assert.deepEqual(codes(await run(BRIEF, withText(text))), ["open-gap"], text);
});

test("planned links are checked in both directions", async () => {
  assert.deepEqual(codes(await run(BRIEF, { "/blog/pause-a-streak/": PAGE.replace("/pricing", "/other") })), ["link-out"]);
  assert.deepEqual(codes(await run(BRIEF, { "/features": "<html><body></body></html>" })), ["link-in"]);
  assert.deepEqual(codes(await run(BRIEF, { "/features": null })), ["link-in"]);
});

test("missing markup is an error; author, source link and vague anchor are warnings", async () => {
  assert.deepEqual(codes(await run(BRIEF.replace("Article, BreadcrumbList", "Article, HowTo"))), ["jsonld-missing"]);
  assert.deepEqual(await run(BRIEF.replace("Article, BreadcrumbList", "none")), []);
  assert.deepEqual((await run(BRIEF.replace("Jane Doe", "Ada Roe"))).map((f) => [f.level, f.code]), [["WARN", "author"]]);
  assert.deepEqual(codes(await run(BRIEF.replace("example.com/help/pause", "example.com/other"))), ["source-link"]);
  assert.deepEqual(codes(await run(BRIEF, withText('<a href="/x">Read more →</a>'))), ["vague-anchor"]);
});

test("a missing page is an error", async () => {
  assert.deepEqual(codes(await run(BRIEF, { "/blog/pause-a-streak/": null })), ["page-missing"]);
});

test("only the site's own links count as internal", () => {
  assert.equal(pathOf("https://other.example/pricing", "/blog/a", ["https://habitly.example"]), null);
  assert.equal(pathOf("../pricing/", "/blog/a", []), "/pricing");
  assert.equal(pathOf("https://habitly.example/pricing#x", "/", ["https://habitly.example"]), "/pricing");
});

test("the command reads a static export, stays inside it and sets the exit code", async () => {
  const dir = mkdtempSync(join(tmpdir(), "content-check-"));
  mkdirSync(join(dir, "out/blog/pause-a-streak"), { recursive: true });
  mkdirSync(join(dir, ".claude"));
  writeFileSync(join(dir, ".claude/ideal-agentic-env.json"), JSON.stringify({ growth: { site: { outDir: "out", baseUrl: "https://habitly.example" } } }));
  writeFileSync(join(dir, "secret.html"), "x");
  writeFileSync(join(dir, "brief.md"), BRIEF.replace("2026-12-20", "2026-01-20").replace("2026-11-30", "2026-01-30"));
  writeFileSync(join(dir, "out/blog/pause-a-streak/index.html"), PAGE); // nosemgrep: javascript.lang.security.audit.unknown-value-with-script-tag.unknown-value-with-script-tag -- a constant test page in a temporary folder
  writeFileSync(join(dir, "out/features.html"), FEATURES);
  const cli = (...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: dir, encoding: "utf8" });
  const ok = cli("brief.md");
  assert.equal(ok.status, 0, ok.stdout + ok.stderr);
  writeFileSync(join(dir, "out/features.html"), "<p>nothing</p>");
  const bad = cli("brief.md", "--json");
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.stdout).findings[0].code, "link-in");
  assert.equal(cli("brief.md", "--dir", "missing").status, 2);
  assert.equal(cli().status, 2);
  assert.equal(await fromDir(join(dir, "out"))("/../secret"), null);
});
