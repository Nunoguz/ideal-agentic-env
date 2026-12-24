// Tests for the seed-check script data-sql:setup installs, rendered as setup renders it, next to migration-check, whose git functions it uses.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const empty = mkdtempSync(join(tmpdir(), "iae-seed-empty-"));
writeFileSync(join(empty, "package.json"), JSON.stringify({ dependencies: { pg: "8.16.3" } }));
const out = mkdtempSync(join(tmpdir(), "iae-seed-check-"));
for (const name of ["migration-check.mjs", "seed-check.mjs"]) {
  const action = buildStackPlan(PLUGIN_ROOT, plugin, contract, empty).actions.find((a) => a.rel === `.github/scripts/${name}`);
  writeFileSync(join(out, name), action.content);
}
const { check, isSeed, run } = await import(pathToFileURL(join(out, "seed-check.mjs")).href);
const rules = (text) => [...new Set(check(text).map((f) => f.rule))].sort();
// Built here, so that this file itself holds no such value.
const j = (...parts) => parts.join("");

test("values that can belong to somebody are found, and never shown in full", () => {
  const card = j("4539", "5787", "6362", "1486");
  for (const [rule, text] of [
    ["email", j("('ada', 'ada.l@", "gmail.com')")],
    ["email", j("- mail: info@", "company.com.tr")],
    ["phone", j('"phone": "+90 532 ', '123 45 67"')],
    ["phone", j("+14155", "552671")],
    ["card", card],
    ["card", card.replace(/(\d{4})(?=\d)/g, "$1 ")],
    ["iban", j("DE75", " 5121 0800 1245 1261 99")],
    ["turkish-id", j("'123456", "78950'")],
    ["dump", "--\n-- PostgreSQL database dump\n--"],
    ["dump", "COPY public.customers (id, email) FROM stdin;"],
    ["dump", "-- MySQL dump 10.13  Distrib 8.4"],
  ]) {
    assert.deepEqual(rules(text), [rule], text);
    if (rule !== "dump") assert.ok(!text.includes(check(text)[0].shown.split(" ")[0]), "masked");
  }
  assert.equal(check(j("a\nb\nx@", "gmail.com"))[0].line, 3);
  assert.equal(check(Array(50).fill(j("x@", "gmail.com")).join("\n")).length, 5);
});

test("invented and published values pass", () => {
  const text = `
    anna@example.com b+c@mail.example.org admin@shop.test x@y.invalid root@localhost logo@2x.png @scope/package@1.2.3
    +1 202 555 0142, +12025550142, +44 7700 900123, 2026-01-01T00:00:00+03:00, 1767225600000, +90
    4242 4242 4242 4242, 4242-4242-4242-4242, 5555555555554444, 378282246310005, 4539578763621487
    GB82 WEST 1234 5698 7654 32, TR330006100519786457841326, 10000000146, 12345678901, 0.12345678950
    '9780000000002', '3f2504e0-4f89-41d3-9a0c-0305e82c3301', price 12345678950.75`;
  assert.deepEqual(check(text), []);
});

test("which files are seed files", () => {
  for (const p of ["db/seeds/a.sql", "prisma/seed.ts", "src/seed-demo.mjs", "test/fixtures/users.json", "R__seed_countries.sql", "Data/DbSeeder.cs", "Data/OrderSeed.cs", "database/seeders/UserSeeder.php", "supabase/seed.sql", "testdata/x.csv"]) assert.ok(isSeed(p), p);
  for (const p of ["src/users.ts", "src/proceed.ts", "node_modules/x/seed.js", "fixtures/logo.png", "fixtures/package-lock.json", "docs/seeding.md", "src/linseed.ts", "demo/data/a.csv"]) assert.ok(!isSeed(p), p);
  assert.ok(isSeed("demo/data/a.csv", ["demo/data"]) && isSeed("demo/data/a.csv", ["demo/data/"]));
  assert.ok(!isSeed("demo/database/a.csv", ["demo/data"]));
});

test("only new and changed files are checked, --all checks everything, and a finding is accepted with a reason", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-seed-"));
  const put = (rel, text) => (mkdirSync(dirname(join(root, rel)), { recursive: true }), writeFileSync(join(root, rel), text));
  const git = (...args) => {
    const r = spawnSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", ...args], { encoding: "utf8" });
    assert.equal(r.status, 0, r.stderr);
  };
  git("init", "-q", "-b", "main");
  put("seeds/old.sql", j("insert 'x@", "gmail.com'"));
  git("add", "-A");
  git("commit", "-q", "-m", "base");
  git("switch", "-q", "-c", "feat/x");
  const go = (options) => run(root, { env: {}, ...options });
  assert.equal(go().code, 0);
  assert.equal(go({ all: true }).code, 1);
  put("seeds/new.csv", j("name,mail\nx,y@", "gmail.com\n"));
  const r = go();
  assert.equal(r.code, 1);
  assert.match(r.lines[0], /^error {3}seeds\/new\.csv:2: \[email\] y@…/);
  const accept = (entry) => put(".claude/ideal-agentic-env.json", JSON.stringify({ dataSql: { seedAccept: [entry] } }));
  accept({ path: "seeds/new.csv", rule: "email" });
  assert.equal(go().code, 1, "without a reason");
  accept({ path: "seeds/new.csv", rule: "phone", reason: "public addresses of our shops" });
  assert.equal(go().code, 1, "another rule");
  accept({ path: "seeds/new.csv", rule: "email", reason: "public addresses of our shops" });
  assert.equal(go().code, 0);
  assert.equal(go({ base: "nowhere" }).code, 2);
  assert.equal(go({ env: { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push" } }).code, 0);
});

test("the volume data of this plugin passes its own check", () => {
  const dir = join(PLUGIN_ROOT, "skills/seed-data/sql");
  for (const f of readdirSync(dir)) assert.deepEqual(check(readFileSync(join(dir, f), "utf8")), [], f);
});
