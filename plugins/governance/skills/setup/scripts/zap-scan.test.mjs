// The zap-scan script of governance's optional part `dast`, rendered as setup renders it. ZAP itself runs in CI
// (scripts/zap-check.mjs).
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { pathToFileURL } from "node:url";
import { apply } from "./scaffold-lib.mjs";
import { buildPlan } from "./setup.mjs";

const dir = () => mkdtempSync(join(tmpdir(), "iae-zap-"));
const actions = buildPlan(dir(), { parts: ["dast"], defaultBranch: "trunk" }).actions;
const file = join(dir(), "zap-scan.mjs");
writeFileSync(file, actions.find((a) => a.rel === ".github/scripts/zap-scan.mjs").content);
const zap = await import(pathToFileURL(file).href);
const config = (dast) => JSON.stringify({ governance: { dast } });
const OK = { start: "npm run start", url: "http://localhost:3000" };

test("the part is written only when it is named, and updated without being named once it is there", () => {
  assert.deepEqual(actions.map((a) => a.rel).sort(), [".github/scripts/zap-scan.mjs", ".github/workflows/dast.yml"]);
  assert.match(actions.find((a) => a.rel.endsWith("dast.yml")).content, /^# Managed by governance[\s\S]*branches: \[trunk\]/);
  const root = dir();
  assert.ok(!buildPlan(root, { defaultBranch: "main" }).actions.some((a) => /zap|dast/.test(a.rel)));
  apply(root, buildPlan(root, { parts: ["dast"], defaultBranch: "main" }).actions);
  assert.ok(buildPlan(root, { defaultBranch: "main", refresh: true }).actions.some((a) => /zap/.test(a.rel)));
});

test("only an address on this machine is accepted", () => {
  assert.equal(zap.settings(config(OK)).url, "http://localhost:3000/");
  assert.equal(zap.settings(config({ ...OK, url: "http://[::1]:8080/shop" })).origin, "http://[::1]:8080");
  for (const url of ["https://example.com", "http://staging.example.com", "http://192.168.1.5:3000", "http://localhost.example.com", "http://127.0.0.1.example.com", "http://localhost@example.com", "https://localhost:3000", "nonsense", undefined])
    assert.throws(() => zap.settings(config({ ...OK, url })), /not this machine|address on this machine/, String(url));
});

test("ZAP is told to leave out every other address", () => {
  const args = zap.dockerArgs(zap.settings(config(OK)), "/tmp/x");
  const regex = /url\(0\)\.regex=(\S+)/.exec(args.at(-1))[1];
  const left = new RegExp(regex); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- the script's own pattern
  for (const inside of ["http://localhost:3000", "http://localhost:3000/", "http://localhost:3000/a?b=c"]) assert.doesNotMatch(inside, left);
  for (const outside of ["https://example.com/", "http://localhost:30001/", "http://localhost:3000.example.com/", "http://127.0.0.1:4599/x", "https://localhost:3000/"]) assert.match(outside, left);
  assert.ok(args.includes(zap.IMAGE));
  assert.match(zap.IMAGE, /@sha256:[0-9a-f]{64}$/);
  assert.ok(args.at(-1).includes("-silent"));
});

test("settings that would scan nothing or something else are refused", () => {
  for (const [bad, why] of [[undefined, /is missing/], [{ url: OK.url }, /start/], [{ ...OK, minutes: 0 }, /minutes/], [{ ...OK, failAt: "info" }, /failAt/], [{ ...OK, failAt: "never" }, /failAt/], [{ ...OK, prepare: "npm ci" }, /prepare/]]) assert.throws(() => zap.settings(config(bad)), why);
  assert.throws(() => zap.settings(""), /is missing/);
});

const alert = (over) => ({ pluginid: "10038", alertRef: "10038-1", name: "CSP Header Not Set", riskcode: "2", confidence: "3", count: "2", instances: [{ uri: "http://localhost:3000/help?q=ada", method: "GET", evidence: "secret" }], ...over });
const judge = (alerts, over = {}) => zap.judge({ site: [{ alerts }] }, zap.settings(config({ ...OK, ...over })), "2026-12-24");

test("medium and high fail when ZAP is sure; the rest is reported; an unknown risk fails", () => {
  const r = judge([alert(), alert({ riskcode: "1", alertRef: "10010" }), alert({ confidence: "1", alertRef: "10202" }), alert({ riskcode: "9", alertRef: "1" }), alert({ riskcode: "3", alertRef: "2" })]);
  assert.deepEqual(r.failing.map((f) => f.rule), ["2", "10038-1", "1"]);
  assert.deepEqual(r.reported.map((f) => f.rule), ["10202", "10010"]);
  assert.deepEqual(judge([alert()], { failAt: "high" }).failing, []);
  assert.equal(judge([alert({ pluginid: "90022", alertRef: "90022", riskcode: "1" })], { failAt: "high" }).failing.length, 1, "a database error on a page always fails");
  assert.equal(judge([alert({ riskcode: "1" })], { failAt: "low" }).failing.length, 1);
  assert.ok(!JSON.stringify(r).includes("secret") && !JSON.stringify(r).includes("ada"), "no evidence and no query in the report");
});

test("an exception counts with a reason and until its date", () => {
  const e = { rule: "10038", reason: "set by the CDN", until: "2027-01-31" };
  const good = judge([alert()], { exceptions: [e] });
  assert.deepEqual([good.failing.length, good.excepted[0].reason], [0, "set by the CDN"]);
  for (const bad of [{ ...e, until: "2026-12-23" }, { ...e, reason: " " }, { rule: "10038" }]) assert.match(judge([alert()], { exceptions: [bad] }).failing[0].note, /no reason or is over/);
  assert.match(zap.summary(good, 4), /Accepted by the owner \(1\)[\s\S]*set by the CDN \(until 2027-01-31\)/);
});
