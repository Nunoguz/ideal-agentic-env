import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-disclosure-")), "disclosure-check.mjs");
copyFileSync(join(HERE, "../templates/.github/scripts/disclosure-check.mjs.tmpl"), SCRIPT);
const { findSecurityTxt, judgeSecurityTxt } = await import(pathToFileURL(SCRIPT).href);

const TODAY = "2026-12-24";
const GOOD = "# comment\nContact: mailto:security@shop.test\nExpires: 2027-06-20T00:00:00Z\nCanonical: https://shop.test/.well-known/security.txt\nPolicy: https://shop.test/security\n";
const of = (raw) => judgeSecurityTxt(raw, TODAY).map(([level, text]) => `${level} ${text}`);
function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-disclosure-"));
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), body);
  }
  return root;
}
const run = (root, today = TODAY) => spawnSync(process.execPath, [SCRIPT, "--today", today], { cwd: root, encoding: "utf8" });

test("a good file passes, also signed and with CRLF", () => {
  assert.deepEqual(of(GOOD), []);
  assert.deepEqual(of(`-----BEGIN PGP SIGNED MESSAGE-----\nHash: SHA512\n\n${GOOD}-----BEGIN PGP SIGNATURE-----\n\nabc=\n-----END PGP SIGNATURE-----\n`), []);
  assert.equal(run(project({ "public/.well-known/security.txt": GOOD.replaceAll("\n", "\r\n") })).status, 0);
});

test("expired fails from the day after, 30 days before it warns", () => {
  const root = project({ "public/.well-known/security.txt": GOOD });
  assert.equal(run(root, "2027-05-01").status, 0);
  const soon = run(root, "2027-06-01");
  assert.equal(soon.status, 0);
  assert.match(soon.stdout, /warning .*expires in 19 days/);
  const late = run(root, "2027-06-21");
  assert.equal(late.status, 1);
  assert.match(late.stdout, /error .*expired on 2027-06-20/);
});

test("the fields of RFC 9116", () => {
  assert.match(of(GOOD.replace(/Contact.*\n/, "")).join(), /fail no Contact/);
  assert.match(of(GOOD.replace("mailto:", "")).join(), /fail Contact must be/);
  assert.match(of(GOOD.replace("https://shop.test/security\n", "http://shop.test/security\n")).join(), /fail policy must use https/);
  assert.match(of(GOOD.replace(/Expires.*\n/, "")).join(), /appears 0 times/);
  assert.match(of(`${GOOD}Expires: 2027-01-01T00:00:00Z\n`).join(), /appears 2 times/);
  assert.match(of(GOOD.replace("2027-06-20T00:00:00Z", "next summer")).join(), /not a date/);
  assert.match(of(GOOD.replace("2027-06-20", "2029-06-20")).join(), /warn Expires is more than a year/);
  assert.match(of(GOOD.replace(/Policy.*\n/, "")).join(), /warn no Policy/);
});

test("a template that nobody filled in fails", () => {
  const template = (name) => readFileSync(join(HERE, "../../vulnerability-disclosure/templates", name), "utf8");
  const root = project({ "public/.well-known/security.txt": template("security.txt.tmpl"), "SECURITY.md": template("SECURITY.md.tmpl") });
  const r = run(root);
  assert.equal(r.status, 1);
  assert.equal(r.stdout.match(/placeholder/g).length, 2, r.stdout);
});

test("SECURITY.md must say where to report", () => {
  assert.equal(run(project({ "SECURITY.md": "# Security\nWe take security seriously." })).status, 1);
  assert.equal(run(project({ ".github/SECURITY.md": "Write to security@shop.test" })).status, 0);
  assert.equal(run(project({ "SECURITY.md": "Use a private vulnerability report on the Security tab." })).status, 0);
});

test("no file is a note, and build output is not searched", () => {
  const none = run(project({ "README.md": "x", "dist/.well-known/security.txt": "old", "docs/security.txt": "notes" }));
  assert.equal(none.status, 0);
  assert.match(none.stdout, /no SECURITY\.md and no security\.txt/);
  assert.deepEqual(findSecurityTxt(project({ "apps/web/public/.well-known/security.txt": GOOD })), ["apps/web/public/.well-known/security.txt"]);
  assert.equal(run(project({}), "tomorrow").status, 1);
});
