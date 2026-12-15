// Recording fails closed: the raw capture lives outside the project, is deleted after success and after every failure,
// and nothing is written when anonymization fails, a secret is found or nothing matches data.replayUrls.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { load } from "./engine.mjs";

const { recordFixture } = await load("core/record.mjs");
const { resolveConfig, ConfigError } = await load("core/config.mjs");
const { ANONYMIZED_MARK } = await load("core/privacy.mjs");
const { SafetyError } = await load("core/safety.mjs");
const { main } = await load("cli.mjs");

const TOKEN = ["eyJ", "hbGciOiJIUzI1NiJ9", ".eyJ", "zdWIiOiIxMjM0NTY3ODkwIn0", ".", "dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"].join("");
const entry = (url, v, headers = []) => ({ request: { method: "GET", url, headers }, response: { status: 200, headers: [{ name: "content-type", value: "application/json" }], content: { mimeType: "application/json", text: JSON.stringify(v) } } });

/** A driver that, like Playwright's recordHar, writes one HAR per opened context into recordHarDir when it closes. */
function recorder(entries, seen = {}) {
  return ({ recordHarDir, mode }) => {
    seen.mode = mode;
    seen.dir = recordHarDir;
    let combo = null;
    const flush = () => {
      if (combo) writeFileSync(join(recordHarDir, `${combo}.har`), JSON.stringify({ log: { entries } }));
    };
    return {
      async open(_t, c) {
        flush();
        combo = c.id;
      },
      async navigate() {},
      async settle() {},
      async applyState() {},
      async close() {
        flush();
        combo = null;
      },
      blocked: () => [{ method: "POST", url: "http://localhost:3000/api/orders", blocked: "blocked by the auditor" }],
    };
  };
}

const project = () => {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-rec-"));
  return root;
};
const configFor = () => resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "1280x800", theme: ["light", "dark"] }] }, screens: [{ key: "orders", route: "/orders" }] }, {}).config;
const tmpRoot = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-tmp-"));

test("record: writes the anonymized fixture into the project and deletes the raw capture", async () => {
  const root = project();
  const t = tmpRoot();
  const seen = {};
  const r = await recordFixture({ root, config: configFor(), driverFactory: recorder([entry("http://localhost:3000/api/orders", [{ id: "ord_77123", customerName: "Can Demir" }], [{ name: "Authorization", value: "Token x" }]), entry("http://localhost:3000/app.js", {})], seen), tmpRoot: t });
  assert.equal(seen.mode, "record");
  assert.ok(!seen.dir.startsWith(root), "the raw capture is outside the project");
  assert.equal(existsSync(seen.dir), false, "the raw capture is deleted");
  assert.deepEqual(readdirSync(t), []);
  assert.equal(r.path, "ui-audit/fixtures/app.har");
  assert.equal(r.entries, 1, "only data.replayUrls, deduplicated across combinations");
  const fixture = readFileSync(join(root, "ui-audit/fixtures/app.har"), "utf8");
  assert.ok(fixture.includes(ANONYMIZED_MARK));
  for (const pii of ["Can Demir", "ord_77123", "Authorization", "Token x"]) assert.ok(!fixture.includes(pii), pii);
});

test("record: a secret stops it; nothing is written and the raw capture is deleted", async () => {
  const root = project();
  const seen = {};
  await assert.rejects(recordFixture({ root, config: configFor(), driverFactory: recorder([entry("http://localhost:3000/api/session", { accessToken: TOKEN })], seen), tmpRoot: tmpRoot() }), (e) => e instanceof SafetyError && /JWT/.test(e.message) && !e.message.includes(TOKEN));
  assert.equal(existsSync(join(root, "ui-audit/fixtures/app.har")), false);
  assert.equal(existsSync(seen.dir), false);
});

test("record: when anonymization fails, nothing is written and the raw capture is deleted", async () => {
  const root = project();
  const seen = {};
  const broken = () => {
    throw new SafetyError("entry 0 could not be anonymized");
  };
  await assert.rejects(recordFixture({ root, config: configFor(), driverFactory: recorder([entry("http://localhost:3000/api/x", {})], seen), anonymize: broken, tmpRoot: tmpRoot() }), /could not be anonymized/);
  assert.equal(existsSync(join(root, "ui-audit/fixtures/app.har")), false);
  assert.equal(existsSync(seen.dir), false);
});

test("record: nothing matching data.replayUrls, or a driver that fails, writes nothing and deletes the raw capture", async () => {
  const root = project();
  const seen = {};
  await assert.rejects(recordFixture({ root, config: configFor(), driverFactory: recorder([entry("http://localhost:3000/app.js", {})], seen), tmpRoot: tmpRoot() }), (e) => e instanceof ConfigError && /nothing was written/.test(e.message));
  assert.equal(existsSync(seen.dir), false);
  const failing = ({ recordHarDir }) => {
    seen.dir = recordHarDir;
    writeFileSync(join(recordHarDir, "partial.har"), "{}");
    return { open: async () => { throw new Error("browser crashed"); }, close: async () => {} };
  };
  await assert.rejects(recordFixture({ root, config: configFor(), driverFactory: failing, tmpRoot: tmpRoot() }), /browser crashed/);
  assert.equal(existsSync(seen.dir), false);
  assert.equal(existsSync(join(root, "ui-audit/fixtures")), false);
});

test("record: a production host is refused before anything starts", async () => {
  const config = resolveConfig({ targets: { web: { baseUrl: "https://www.shop.example" } }, screens: [{ key: "a", route: "/" }], safety: { allowHosts: ["www.shop.example"] } }, {}).config;
  let started = false;
  await assert.rejects(recordFixture({ root: project(), config, driverFactory: () => { started = true; }, tmpRoot: tmpRoot() }), SafetyError);
  assert.equal(started, false);
});

test("cli: record reports the fixture; a secret exits 3", async () => {
  const root = project();
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "a", route: "/" }] }));
  const lines = [];
  const ok = await main(["record", "--root", root], { driverFactory: recorder([entry("http://localhost:3000/api/a", { ok: true })]), out: (m) => lines.push(m), err: () => {} });
  assert.equal(ok, 0);
  assert.match(lines.join("\n"), /wrote ui-audit\/fixtures\/app.har: 1 anonymized answer/);
  const bad = await main(["record", "--root", root], { driverFactory: recorder([entry("http://localhost:3000/api/a", { t: TOKEN })]), out: () => {}, err: () => {} });
  assert.equal(bad, 3);
});
