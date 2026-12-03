// The gsc-fetch script growth:setup installs for websites (ADR-0023), rendered as setup renders it. Google is never
// called: every test passes its own fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createVerify, generateKeyPairSync } from "node:crypto";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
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
function render(rel) {
  const project = mkdtempSync(join(tmpdir(), "iae-growth-gsc-"));
  put(project, "package.json", JSON.stringify({ dependencies: { next: "16.0.0" } }));
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project);
  const action = plan.actions.find((a) => a.rel === rel);
  assert.ok(action, `${rel} is installed for a website`);
  const file = join(mkdtempSync(join(tmpdir(), "iae-gsc-")), rel.split("/").pop());
  writeFileSync(file, action.content);
  return { plan, file };
}
const { plan, file } = render(".github/scripts/gsc-fetch.mjs");
const gsc = await import(pathToFileURL(file).href);
const so = await import(pathToFileURL(render(".github/scripts/search-opportunities.mjs").file).href);

const { privateKey, publicKey } = generateKeyPairSync("rsa", { modulusLength: 2048, privateKeyEncoding: { type: "pkcs8", format: "pem" }, publicKeyEncoding: { type: "spki", format: "pem" } });
const SA = JSON.stringify({ type: "service_account", client_email: "reader@demo.iam.gserviceaccount.com", private_key: privateKey });
const TOKEN = "fake-test-access-token-0001";
const NOW = new Date("2026-12-03T10:00:00Z");

const json = (status, body) => ({ ok: status >= 200 && status < 300, status, json: async () => body });
const row = (keys, i = 0) => ({ keys, clicks: 10 - (i % 10), impressions: 100 + i, ctr: 0.05, position: 3.25 + (i % 7) });

/** A fake Google: the token endpoint and Search Analytics, with a scripted response per dimension set. */
function fakeGoogle(byDims, { tokenStatus = 200 } = {}) {
  const calls = [];
  const fetch = async (url, init) => {
    calls.push({ url, init });
    if (url === gsc.TOKEN_URL) return tokenStatus === 200 ? json(200, { access_token: TOKEN, expires_in: 3600 }) : json(tokenStatus, { error: "invalid_grant" });
    const body = JSON.parse(init.body);
    const handler = byDims[body.dimensions.join("+")];
    return handler(body, init);
  };
  return { fetch, calls };
}
const pageOf = (all) => (body) => json(200, { rows: all.slice(body.startRow, body.startRow + body.rowLimit) });

test("gsc-fetch is installed for websites only, and setup adds the property setting", () => {
  assert.ok(plan.actions.some((a) => a.rel === ".github/scripts/gsc-fetch.mjs"));
  const app = mkdtempSync(join(tmpdir(), "iae-growth-gsc-app-"));
  put(app, "package.json", JSON.stringify({ dependencies: { expo: "54.0.0", "react-native": "0.81.0" } }));
  assert.ok(!buildStackPlan(PLUGIN_ROOT, plugin, contract, app).actions.some((a) => a.rel === ".github/scripts/gsc-fetch.mjs"));
  assert.deepEqual(contract.profiles.site.config.growth.searchConsole, { property: "" });
});

test("the period is the last complete month, a --month or --start/--end", () => {
  assert.deepEqual(gsc.resolvePeriod({}, NOW), { startDate: "2026-11-01", endDate: "2026-11-30" });
  assert.deepEqual(gsc.resolvePeriod({}, new Date("2027-01-02T00:00:00Z")), { startDate: "2026-12-01", endDate: "2026-12-31" });
  assert.deepEqual(gsc.resolvePeriod({ month: "2024-02" }, NOW), { startDate: "2024-02-01", endDate: "2024-02-29" });
  assert.deepEqual(gsc.resolvePeriod({ start: "2026-11-03", end: "2026-11-30" }, NOW), { startDate: "2026-11-03", endDate: "2026-11-30" });
  assert.throws(() => gsc.resolvePeriod({ month: "2026-13" }), /YYYY-MM/);
  assert.throws(() => gsc.resolvePeriod({ start: "2026-11-30", end: "2026-11-01" }), /after/);
  assert.throws(() => gsc.resolvePeriod({ start: "2026-11-01" }), /both/);
  assert.throws(() => gsc.resolvePeriod({ month: "2026-11", end: "2026-11-30" }), /not both/);
});

test("credentials come from the environment in a fixed order and never echo a key", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-gsc-creds-"));
  assert.equal(gsc.readCredentials({ GSC_ACCESS_TOKEN: ` ${TOKEN} `, GSC_SERVICE_ACCOUNT_JSON: SA }).token, TOKEN);
  assert.equal(gsc.readCredentials({ GSC_SERVICE_ACCOUNT_JSON: SA }).kind, "service_account");
  put(root, "keys/user.json", JSON.stringify({ type: "authorized_user", client_id: "id", client_secret: "secret", refresh_token: "refresh" }));
  assert.equal(gsc.readCredentials({ GOOGLE_APPLICATION_CREDENTIALS: "keys/user.json" }, root).kind, "authorized_user");
  assert.throws(() => gsc.readCredentials({}), /set GSC_ACCESS_TOKEN, GSC_SERVICE_ACCOUNT_JSON or GOOGLE_APPLICATION_CREDENTIALS/);
  assert.throws(() => gsc.readCredentials({ GOOGLE_APPLICATION_CREDENTIALS: "missing.json" }, root), /does not exist/);
  const broken = `{"private_key": "${privateKey.slice(0, 60)}`;
  assert.throws(() => gsc.readCredentials({ GSC_SERVICE_ACCOUNT_JSON: broken }), (e) => /not valid JSON/.test(e.message) && !e.message.includes("PRIVATE KEY"));
  assert.throws(() => gsc.readCredentials({ GSC_SERVICE_ACCOUNT_JSON: JSON.stringify({ type: "external_account" }) }), /neither a service account/);
});

test("a service account JWT is RS256-signed with the read-only scope and a one-hour lifetime", () => {
  const jwt = gsc.signJwt({ clientEmail: "reader@demo.iam.gserviceaccount.com", privateKey }, 1_800_000_000);
  const [h, c, sig] = jwt.split(".");
  assert.deepEqual(JSON.parse(Buffer.from(h, "base64url")), { alg: "RS256", typ: "JWT" });
  assert.deepEqual(JSON.parse(Buffer.from(c, "base64url")), { iss: "reader@demo.iam.gserviceaccount.com", scope: "https://www.googleapis.com/auth/webmasters.readonly", aud: "https://oauth2.googleapis.com/token", iat: 1_800_000_000, exp: 1_800_003_600 });
  const v = createVerify("RSA-SHA256");
  v.update(`${h}.${c}`);
  assert.ok(v.verify(publicKey, Buffer.from(sig, "base64url")));
});

test("queries page by 25,000 rows, stop at a short page or --max-rows, and retry 429 and 5xx", async () => {
  const all = Array.from({ length: 25003 }, (_, i) => row([`q${i}`], i));
  const g = fakeGoogle({ query: pageOf(all) });
  const period = { startDate: "2026-11-01", endDate: "2026-11-30" };
  const r = await gsc.queryAll({ site: "sc-domain:example.com", token: TOKEN, period, dimensions: ["query"], fetch: g.fetch });
  assert.equal(r.rows.length, 25003);
  assert.equal(r.truncated, false);
  assert.deepEqual(g.calls.map((c) => JSON.parse(c.init.body).startRow), [0, 25000]);
  assert.equal(g.calls[0].url, "https://www.googleapis.com/webmasters/v3/sites/sc-domain%3Aexample.com/searchAnalytics/query");
  assert.equal(g.calls[0].init.headers.authorization, `Bearer ${TOKEN}`);
  assert.equal(JSON.parse(g.calls[0].init.body).dataState, "final");

  const capped = await gsc.queryAll({ site: "sc-domain:example.com", token: TOKEN, period, dimensions: ["query"], maxRows: 100, fetch: fakeGoogle({ query: pageOf(all) }).fetch });
  assert.equal(capped.rows.length, 100);
  assert.equal(capped.truncated, true);

  let n = 0;
  const waits = [];
  const flaky = fakeGoogle({ query: (body) => (++n < 3 ? json(n === 1 ? 429 : 503, {}) : pageOf(all.slice(0, 5))(body)) });
  const ok = await gsc.queryAll({ site: "x", token: TOKEN, period, dimensions: ["query"], fetch: flaky.fetch, sleep: async (ms) => waits.push(ms) });
  assert.equal(ok.rows.length, 5);
  assert.deepEqual(waits, [2000, 4000]);
});

test("a refused query explains the likely cause and never shows the token", async () => {
  const g = fakeGoogle({ query: () => json(403, { error: { message: `User does not have sufficient permission for site 'sc-domain:example.com'. ${TOKEN}` } }) });
  const period = { startDate: "2026-11-01", endDate: "2026-11-30" };
  await assert.rejects(gsc.queryAll({ site: "sc-domain:example.com", token: TOKEN, period, dimensions: ["query"], fetch: g.fetch }), (e) => /\(403\)/.test(e.message) && /add the service account's email/.test(e.message) && !e.message.includes(TOKEN));
});

test("the CLI writes an export folder that search-opportunities reads, with no credentials in it", async () => {
  const root = mkdtempSync(join(tmpdir(), "iae-gsc-cli-"));
  put(root, ".claude/ideal-agentic-env.json", JSON.stringify({ growth: { searchConsole: { property: "sc-domain:example.com" } } }));
  const g = fakeGoogle({
    query: pageOf([row(["habit tracker"], 0), row(["habit tracker, with streak \"freeze\""], 1), row([""], 2)]),
    page: pageOf([row(["https://example.com/"], 0)]),
    "query+page": pageOf([row(["habit tracker", "https://example.com/"], 0), row(["habit tracker", "https://example.com/blog/"], 1)]),
  });
  const r = await gsc.run([], { cwd: root, env: { GSC_SERVICE_ACCOUNT_JSON: SA }, fetch: g.fetch, now: NOW });
  assert.equal(r.code, 0, r.lines.join("\n"));
  assert.equal(r.dir, join(root, "exports/search-console/2026-11-30"));
  assert.deepEqual(readdirSync(r.dir).sort(), ["Pages.csv", "Queries.csv", "QueryPages.csv", "fetch.json"]);
  assert.equal(g.calls[0].url, gsc.TOKEN_URL);
  assert.equal(new URLSearchParams(g.calls[0].init.body).get("grant_type"), "urn:ietf:params:oauth:grant-type:jwt-bearer");
  const tables = so.loadExports(r.dir);
  assert.deepEqual(tables.map((t) => `${t.file}:${t.kind}:${t.rows.length}`), ["Pages.csv:page:1", "Queries.csv:query:2", "QueryPages.csv:query-page:2"]);
  assert.equal(tables[1].rows[1].query, 'habit tracker, with streak "freeze"', "commas and quotes survive; the anonymized empty query is dropped");
  assert.equal(tables[1].rows[0].position, 3.25);
  const tracked = so.track([{ query: "habit tracker", cluster: "", page: "/blog" }], [{ label: "2026-11-30", tables }]);
  assert.equal(tracked.rows[0].rankingPage, null, "the top page by impressions is /blog/");
  const meta = JSON.parse(readFileSync(join(r.dir, "fetch.json"), "utf8"));
  assert.deepEqual(meta.counts, { queries: 3, pages: 1, queryPages: 2 });
  for (const f of readdirSync(r.dir)) {
    const text = readFileSync(join(r.dir, f), "utf8");
    assert.ok(!text.includes(TOKEN) && !text.includes("PRIVATE KEY") && !text.includes("client_email"), f);
  }
  assert.ok(!r.lines.join("\n").includes(TOKEN));

  const again = await gsc.run([], { cwd: root, env: { GSC_ACCESS_TOKEN: TOKEN }, fetch: g.fetch, now: NOW });
  assert.equal(again.code, 2);
  assert.match(again.lines[0], /--force/);
  const forced = await gsc.run(["--force", "--no-pairs"], { cwd: root, env: { GSC_ACCESS_TOKEN: TOKEN }, fetch: g.fetch, now: NOW });
  assert.equal(forced.code, 0);
});

test("usage, missing credentials and refused credentials", async () => {
  const root = mkdtempSync(join(tmpdir(), "iae-gsc-usage-"));
  const none = async () => assert.fail("no network call expected");
  assert.match((await gsc.run([], { cwd: root, env: { GSC_ACCESS_TOKEN: TOKEN }, fetch: none, now: NOW })).lines[0], /no Search Console property/);
  assert.equal((await gsc.run(["--site", "x", "--type", "shopping"], { cwd: root, env: {}, fetch: none, now: NOW })).code, 2);
  assert.equal((await gsc.run(["--site", "x", "--max-rows", "0"], { cwd: root, env: {}, fetch: none, now: NOW })).code, 2);
  assert.equal((await gsc.run(["--nope"], { cwd: root, env: {}, fetch: none, now: NOW })).code, 2);
  const noCreds = await gsc.run(["--site", "sc-domain:example.com"], { cwd: root, env: {}, fetch: none, now: NOW });
  assert.equal(noCreds.code, 2);
  assert.match(noCreds.lines[0], /no credentials/);
  const dry = await gsc.run(["--site", "sc-domain:example.com", "--month", "2026-10", "--dry-run"], { cwd: root, env: { GSC_SERVICE_ACCOUNT_JSON: SA }, fetch: none, now: NOW });
  assert.equal(dry.code, 0);
  assert.match(dry.lines[0], /would fetch sc-domain:example\.com, 2026-10-01 to 2026-10-31, web, up to 50000 rows per table, credentials from GSC_SERVICE_ACCOUNT_JSON/);
  assert.ok(!existsSync(join(root, "exports")));
  const refused = await gsc.run(["--site", "sc-domain:example.com"], { cwd: root, env: { GSC_SERVICE_ACCOUNT_JSON: SA }, fetch: fakeGoogle({}, { tokenStatus: 400 }).fetch, now: NOW });
  assert.equal(refused.code, 1);
  assert.match(refused.lines[0], /token endpoint refused the service_account credentials from GSC_SERVICE_ACCOUNT_JSON \(400 invalid_grant\)/);
});
