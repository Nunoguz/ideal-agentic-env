// Suppressions: reason, owner and expiry are required (fail closed); an active one keeps a finding out of the gate and
// the baseline; an expired one is a new finding again.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./engine.mjs";

const { checkSuppressions, applySuppressions } = await load("core/suppressions.mjs");
const { gateFailures, baselineOf } = await load("core/findings.mjs");
const { ConfigError } = await load("core/config.mjs");

const finding = (over = {}) => ({ id: "B1", fingerprint: "fp1", rule: "small-target", gate: "error", status: "new", screens: ["checkout"], instances: [{ path: '[data-testid="promo"]' }], title: "t", firstSeen: "2026-12-01", ...over });
const s = (over = {}) => ({ fingerprint: "fp1", reason: "third-party widget", owner: "@web", expires: "2027-01-31", ...over });

test("an invalid suppression is a config error and suppresses nothing", () => {
  for (const [bad, why] of [
    [{ reason: "r", owner: "o", expires: "2027-01-01" }, /fingerprint or a rule/],
    [s({ reason: "" }), /reason is required/],
    [s({ owner: undefined }), /owner is required/],
    [s({ expires: undefined }), /expires is required/],
    [s({ expires: "2027-02-30" }), /expires is required/],
    [s({ expires: "next year" }), /expires is required/],
  ]) assert.throws(() => checkSuppressions({ suppressions: [bad] }), (e) => e instanceof ConfigError && why.test(e.message) && /none was applied/.test(e.message));
  assert.throws(() => checkSuppressions({}), ConfigError);
  assert.equal(checkSuppressions({ suppressions: [s()] }).length, 1);
});

test("an active suppression keeps the finding out of the gate and the baseline", () => {
  const f = [finding()];
  const r = applySuppressions(f, [s()], "2027-01-31");
  assert.deepEqual(r, { suppressed: ["B1"], expired: [] });
  assert.equal(f[0].status, "suppressed");
  assert.deepEqual(f[0].suppression, { reason: "third-party widget", owner: "@web", expires: "2027-01-31" });
  assert.deepEqual(gateFailures(f), []);
  assert.deepEqual(baselineOf(f, "2027-01-31").findings, []);
});

test("an expired suppression makes the finding new again, and the gate fails on it", () => {
  const f = [finding({ status: "open" })];
  const r = applySuppressions(f, [s()], "2027-02-01");
  assert.deepEqual(r, { suppressed: [], expired: ["B1"] });
  assert.equal(f[0].status, "new");
  assert.equal(f[0].suppression.expired, true);
  assert.deepEqual(gateFailures(f).map((x) => x.id), ["B1"]);
});

test("a suppression by rule matches only its screen and path; a renewed one wins over an expired one", () => {
  const other = finding({ id: "B2", fingerprint: "fp2", screens: ["home"] });
  const f = [finding(), other];
  applySuppressions(f, [s({ fingerprint: undefined, rule: "small-target", screen: "checkout", path: '[data-testid="promo"]' })], "2027-01-01");
  assert.equal(f[0].status, "suppressed");
  assert.equal(other.status, "new");
  const g = [finding()];
  applySuppressions(g, [s({ expires: "2026-01-01" }), s({ expires: "2027-06-30", reason: "renewed" })], "2027-02-01");
  assert.equal(g[0].status, "suppressed");
  assert.equal(g[0].suppression.reason, "renewed");
});
