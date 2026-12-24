import { test } from "node:test";
import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { API10, main, MAP, parseList, readRecord, risksOf, summary, TOP10 } from "../../asvs/scripts/asvs.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-asvs-")), "asvs-check.mjs");
copyFileSync(join(HERE, "../templates/.github/scripts/asvs-check.mjs.tmpl"), SCRIPT);

// Invented requirements: the official text is not ours to ship.
const LIST = [["V1.2.1", "Injection Prevention", "Encoding", 1], ["V8.2.2", "General Authorization Design", "Authorization", 1], ["V8.2.3", "General Authorization Design", "Authorization", 2], ["V16.5.1", "Error Handling", "Logging", 3]]
  .map(([id, section, chapter, level]) => ({ id, section, chapter, level, text: `Verify ${id}.` }));
const RECORD = "docs/security/asvs.md";
const root = () => {
  const dir = mkdtempSync(join(tmpdir(), "iae-asvs-"));
  mkdirSync(join(dir, "src"));
  writeFileSync(join(dir, "src/orders.ts"), "one\ntwo\nthree");
  return dir;
};
const run = async (dir, ...argv) => {
  const out = [];
  await main(argv, { root: dir, today: "2026-12-24", get: async () => LIST, log: (l) => out.push(l) });
  return out.join("\n");
};
const check = (dir) => spawnSync(process.execPath, [SCRIPT], { cwd: dir, encoding: "utf8" });
const answer = (dir, id, status, evidence, note = "") => {
  const file = join(dir, RECORD);
  const lines = readFileSync(file, "utf8").split("\n");
  writeFileSync(file, lines.map((l) => (l.startsWith(`| ${id} |`) ? `${l.split("|").slice(0, 3).join("|")}| ${status} | ${evidence} | ${note} |` : l)).join("\n"));
};

test("a new record is all open, and passes", async () => {
  const dir = root();
  assert.match(check(dir).stdout, /no record/);
  await run(dir, "start", "--level", "1");
  const r = check(dir);
  assert.equal(r.status, 0, r.stdout);
  assert.match(r.stdout, /level 1: 0 met with evidence, 0 not met, 0 n\/a, 2 open/);
  await assert.rejects(run(dir, "start", "--level", "1"), /exists/);
});

test("met needs a file that exists; a reason is needed for the rest", async () => {
  const dir = root();
  await run(dir, "start", "--level", "1");
  for (const [status, evidence, note, error] of [
    ["met", "", "we do this", /V8\.2\.2: it says met without evidence/],
    ["met", "src/gone.ts:3", "", /src\/gone\.ts does not exist/],
    ["met", "src/orders.ts:99", "", /has only 3 lines/],
    ["met", "src", "", /src does not exist/],
    ["met", "../other/a.ts", "", /not a file of this repository/],
    ["met", "src/orders.ts, src/gone.ts", "", /gone/],
    ["not met", "", "", /"not met" needs a note/],
    ["n/a", "", "", /"n\/a" needs a note/],
    ["compliant", "src/orders.ts", "", /the status "compliant"/],
  ]) {
    answer(dir, "V8.2.2", status, evidence, note);
    const r = check(dir);
    assert.equal(r.status, 1, `${status} ${evidence}`);
    assert.match(r.stdout, error);
  }
  for (const [status, evidence, note] of [["met", "`src/orders.ts:2`", ""], ["met", "[orders](src/orders.ts:1-3), src/orders.ts", "a \\| b"], ["n/a", "", "no sign-in"], ["not met", "src/orders.ts:1", "issue 12"]]) {
    answer(dir, "V8.2.2", status, evidence, note);
    assert.equal(check(dir).status, 0, check(dir).stdout);
  }
});

test("a requirement cannot disappear from the record", async () => {
  const dir = root();
  await run(dir, "start", "--level", "1");
  const file = join(dir, RECORD);
  const raw = readFileSync(file, "utf8");
  writeFileSync(file, raw.replace(/\| V8\.2\.2 .*\n/, ""));
  assert.match(check(dir).stdout, /has 1 requirements, its first line says 2/);
  writeFileSync(file, raw.replace(/(\| V8\.2\.2 .*\n)/, "$1$1"));
  assert.match(check(dir).stdout, /appears twice/);
  writeFileSync(file, raw.replace("· level 1 ·", "·"));
  assert.equal(check(dir).status, 1);
});

test("raise keeps the answers, summary counts them", async () => {
  const dir = root();
  await run(dir, "start", "--level", "1");
  answer(dir, "V8.2.2", "met", "src/orders.ts:2", "a \\| b");
  await assert.rejects(run(dir, "raise", "--level", "1"), /level 1/);
  await run(dir, "raise", "--level", "3");
  const { answers, level } = readRecord(readFileSync(join(dir, RECORD), "utf8"));
  assert.deepEqual([level, answers.size, answers.get("V8.2.2").evidence, answers.get("V8.2.2").note, answers.get("V8.2.3").status], [3, 4, "src/orders.ts:2", "a \\| b", "open"]);
  assert.equal(check(dir).status, 0);
  const text = await run(dir, "summary");
  assert.match(text, /A01 Broken Access Control +1 +0 +0 +1\n/);
  assert.match(text, /3 of 4 requirements are open or not met/);
  assert.doesNotMatch(summary({ level: 1, answers: new Map([["V8.2.2", { status: "met" }]]) }), /compliant|secure\b/);
});

test("show prints up to the record's level", async () => {
  const dir = root();
  assert.match(await run(dir, "show", "V8"), /V8\.2\.2[\s\S]*V8\.2\.3/);
  await run(dir, "start", "--level", "1");
  assert.doesNotMatch(await run(dir, "show", "V8"), /V8\.2\.3/);
  await assert.rejects(run(dir, "show", "V9"), /no requirement/);
  await assert.rejects(run(dir, "show", "access"), /needs an id/);
});

test("a changed list is refused", () => {
  const bytes = Buffer.from(JSON.stringify({ requirements: [{ req_id: "V1.1.1", section_name: "s", chapter_name: "c", L: "2", req_description: "t" }] }));
  assert.throws(() => parseList(bytes), /not the published one/);
  assert.deepEqual(parseList(bytes, createHash("sha256").update(bytes).digest("hex")), [{ id: "V1.1.1", section: "s", chapter: "c", level: 2, text: "t" }]);
});

test("the mapping names every risk, and the longest id wins", () => {
  const used = new Set(Object.values(MAP).flat());
  assert.deepEqual([...Object.keys(TOP10), ...Object.keys(API10)].filter((k) => !used.has(k)), []);
  assert.deepEqual([...used].filter((k) => !TOP10[k] && !API10[k]), []);
  assert.deepEqual([risksOf("V8.2.3"), risksOf("V8.2.2"), risksOf("V16.5.1"), risksOf("V99.1.1")], [["A01", "API3"], ["A01", "API1", "API5"], ["A10"], []]);
});
