// The audit run and the CLI with a recorded driver (fixture Snapshots): outputs, exit codes, baseline, diff and
// determinism. The same run in a real Chromium is browser-fixtures.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const FIXTURES = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures", "rules");
const { runAudit, EXIT } = await load("core/run.mjs");
const { resolveConfig, ConfigError } = await load("core/config.mjs");
const { SafetyError } = await load("core/safety.mjs");
const { main } = await load("cli.mjs");

const fixture = (rule, name) => JSON.parse(readFileSync(join(FIXTURES, rule, `${name}.json`), "utf8")).snapshot;

/** A driver that replays recorded Snapshots: screen key "<rule>--<fixture>" plays that fixture. */
function recorded({ failOn = null, safetyOn = null } = {}) {
  let screen = null;
  const calls = [];
  return {
    calls,
    async open(_t, combo) {
      calls.push(`open ${combo.id}`);
    },
    async navigate(s) {
      screen = s;
      if (s.key === failOn) throw new Error("navigation failed");
    },
    async settle() {},
    async applyState() {
      if (screen.key === safetyOn) throw new SafetyError('"Delete" matches safety.neverClick');
    },
    async snapshot() {
      const [rule, name] = screen.key.split("--");
      const { a11yViolations, ...snap } = fixture(rule, name);
      return { ...snap, screenshot: { full: `ui-audit/out/shots/${screen.key}.png`, firstScreen: "" } };
    },
    async runA11yEngine() {
      const [rule, name] = screen.key.split("--");
      return fixture(rule, name).a11yViolations ?? [];
    },
    async close() {
      calls.push("close");
    },
    blocked: () => [{ method: "POST", url: "http://localhost:3000/api/orders", blocked: "blocked by the auditor: POST request" }],
    engines: () => ({ playwright: "recorded" }),
  };
}

const SCREENS = [{ key: "text-spill--bad", route: "/a" }, { key: "small-text--good", route: "/b" }, { key: "first-screen--bad", route: "/c", primary: "[data-testid=main-action]" }];
const configFor = (extra = {}) => resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "1280x800", theme: ["light", "dark"] }] }, screens: SCREENS, ...extra }, {});
const project = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-run-"));

test("a run writes results.json, findings.md and the snapshots, and fails the gate on new errors", async () => {
  const root = project();
  const { config, missing } = configFor();
  const driver = recorded();
  const { results, exitCode } = await runAudit({ root, config, missing, driver, now: "2026-01-15", generatedAt: "t" });
  assert.equal(exitCode, EXIT.gate);
  assert.deepEqual(driver.calls, ["open web-1280x800-light", "open web-1280x800-dark", "close"]);
  assert.deepEqual(results.findings.map((f) => f.rule).sort(), ["first-screen", "text-spill"]);
  assert.equal(results.findings.find((f) => f.rule === "text-spill").combos.length, 2);
  assert.equal(results.summary.gate, "fail");
  assert.equal(results.blocked.length, 1);
  assert.ok(existsSync(join(root, "ui-audit/out/results.json")));
  const md = readFileSync(join(root, "ui-audit/out/findings.md"), "utf8");
  assert.match(md, /## New/);
  assert.match(md, /Requests blocked by the auditor/);
  assert.equal(readdirSync(join(root, "ui-audit/out/snapshots")).length, 6);
});

test("determinism: two runs give identical output apart from the timestamp", async () => {
  const root = project();
  const { config, missing } = configFor();
  const one = await runAudit({ root, config, missing, driver: recorded(), now: "2026-01-15", generatedAt: "2026-01-15T10:00:00.000Z" });
  const md1 = readFileSync(join(root, "ui-audit/out/findings.md"), "utf8");
  const two = await runAudit({ root, config, missing, driver: recorded(), now: "2026-01-15", generatedAt: "2026-01-15T11:30:00.000Z" });
  const md2 = readFileSync(join(root, "ui-audit/out/findings.md"), "utf8");
  const strip = (r) => ({ ...r, generatedAt: undefined });
  assert.deepEqual(strip(two.results), strip(one.results));
  assert.equal(md2, md1);
});

test("after baseline update the same findings are open and the gate passes; a fix shows as resolved", async () => {
  const root = project();
  const { config, missing } = configFor();
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify({ targets: config.targets, screens: SCREENS }));
  await runAudit({ root, config, missing, driver: recorded(), now: "2026-01-01" });
  const out = [];
  assert.equal(await main(["baseline", "update", "--root", root], { out: (m) => out.push(m), err: () => {} }), EXIT.ok);
  assert.match(out[0], /2 finding/);
  const again = await runAudit({ root, config, missing, driver: recorded(), now: "2026-01-15" });
  assert.equal(again.exitCode, EXIT.ok);
  assert.equal(again.results.summary.open, 2);
  assert.equal(again.results.findings[0].firstSeen, "2026-01-01");
  // The text-spill screen is fixed: under the same key it now plays the good fixture.
  const fixedDriver = recorded();
  const play = fixedDriver.snapshot;
  let current = null;
  const nav = fixedDriver.navigate;
  fixedDriver.navigate = async (sc) => {
    current = sc.key;
    return nav(sc);
  };
  fixedDriver.snapshot = async () => (current === "text-spill--bad" ? { ...fixture("text-spill", "good"), screenshot: { full: "x", firstScreen: "" } } : play());
  const run3 = await runAudit({ root, config, missing, driver: fixedDriver, now: "2026-01-20" });
  assert.ok(run3.results.resolved.some((r) => r.rule === "text-spill"), "the fixed text-spill is resolved");
  const diff = [];
  await main(["diff", "--root", root], { out: (m) => diff.push(m), err: () => {} });
  assert.match(diff.join("\n"), /- text-spill/);
});

test("an audit error exits 2, a safety refusal exits 3, and the run still writes its results", async () => {
  const { config, missing } = configFor();
  const r1 = await runAudit({ root: project(), config, missing, driver: recorded({ failOn: "small-text--good" }), now: "2026-01-15" });
  assert.equal(r1.exitCode, EXIT.error);
  assert.match(r1.results.errors[0].message, /navigation failed/);
  const withState = configFor({ screens: [{ key: "small-text--good", route: "/b", state: { click: "[data-testid=delete]" } }] });
  const r2 = await runAudit({ root: project(), config: withState.config, missing: [], driver: recorded({ safetyOn: "small-text--good" }), now: "2026-01-15" });
  assert.equal(r2.exitCode, EXIT.safety);
  assert.equal(r2.results.errors[0].kind, "safety");
});

test("a production or unlisted base URL is refused before the driver opens anything", async () => {
  const driver = recorded();
  const { config, missing } = configFor({ targets: { web: { baseUrl: "https://shop.example.com" } }, safety: { allowHosts: ["shop.example.com"] } });
  await assert.rejects(runAudit({ root: project(), config, missing, driver }), SafetyError);
  assert.deepEqual(driver.calls, []);
});

test("an unset base URL variable is a config error naming the variable", async () => {
  const { config, missing } = resolveConfig({ targets: { web: { baseUrl: "${UI_AUDIT_BASE_URL}" } }, screens: SCREENS }, {});
  await assert.rejects(runAudit({ root: project(), config, missing, driver: recorded() }), (e) => e instanceof ConfigError && /UI_AUDIT_BASE_URL/.test(e.message));
});

test("cli: init writes the schema and a config draft once; run uses the driver; bad usage exits 2", async () => {
  const root = project();
  const out = [];
  assert.equal(await main(["init", "--root", root], { out: (m) => out.push(m), err: () => {} }), EXIT.ok);
  assert.ok(existsSync(join(root, "ui-audit/ui-audit.schema.json")));
  const cfg = JSON.parse(readFileSync(join(root, "ui-audit/config.json"), "utf8"));
  cfg.screens = SCREENS;
  cfg.matrix = { web: [{ size: "1280x800", theme: ["light"] }] };
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify(cfg));
  await main(["init", "--root", root], { out: () => {}, err: () => {} });
  assert.deepEqual(JSON.parse(readFileSync(join(root, "ui-audit/config.json"), "utf8")).screens, SCREENS, "init keeps an existing config");
  const code = await main(["run", "--root", root, "--screens", "text-spill--bad"], { driverFactory: () => recorded(), out: (m) => out.push(m), err: () => {}, env: {} });
  assert.equal(code, EXIT.gate);
  assert.match(out.join("\n"), /1 findings/);
  const err = [];
  assert.equal(await main(["nope"], { out: () => {}, err: (m) => err.push(m) }), EXIT.error);
  assert.equal(await main(["run", "--bogus"], { out: () => {}, err: (m) => err.push(m) }), EXIT.error);
  mkdirSync(join(root, "empty"));
  assert.equal(await main(["run", "--root", join(root, "empty")], { out: () => {}, err: (m) => err.push(m) }), EXIT.error);
  assert.match(err.join("\n"), /not found; run \/ui-audit:setup/);
});

test("cli: readiness reports what the project has", async () => {
  const root = project();
  mkdirSync(join(root, "src"));
  writeFileSync(join(root, "src/App.tsx"), '<button data-testid="buy" className="line-clamp-2">Buy</button>');
  writeFileSync(join(root, "src/tokens.css"), ":root { --space-2: 8px; }");
  const out = [];
  await main(["readiness", "--root", root], { out: (m) => out.push(m), err: () => {} });
  const text = out.join("\n");
  assert.match(text, /ok +test-ids: src\/App.tsx/);
  assert.match(text, /ok +token-source/);
  assert.match(text, /missing pii-markers/);
  assert.match(text, /check +mock-build/);
});

// ---------- U2: replay, edge cases, suppressions, the CI summary ----------

const { ANONYMIZED_MARK } = await load("core/privacy.mjs");
const FIXTURE = { log: { comment: ANONYMIZED_MARK, entries: [{ request: { method: "GET", url: "http://localhost:3000/api/me", headers: [] }, response: { status: 200, headers: [], content: { mimeType: "application/json", text: "{}" } } }] } };

/** A project with a config and a fixture, for the CLI. */
function replayProject(extra = {}) {
  const root = project();
  mkdirSync(join(root, "ui-audit/fixtures"), { recursive: true });
  writeFileSync(join(root, "ui-audit/fixtures/app.har"), JSON.stringify(FIXTURE));
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "1280x800", theme: ["light", "dark"] }] }, screens: SCREENS, ...extra }));
  return root;
}

test("replay: a request missing from the fixture is an audit error that says refresh the fixture (exit 2)", async () => {
  const root = project();
  const { config, missing } = configFor();
  const driver = { ...recorded(), takeMissing: () => [{ method: "GET", url: "http://localhost:3000/api/new-endpoint" }] };
  const { results, exitCode } = await runAudit({ root, config, missing, driver, now: "2026-12-16", mode: "replay" });
  assert.equal(exitCode, EXIT.error);
  const e = results.errors.find((x) => x.kind === "fixture");
  assert.match(e.message, /GET http:\/\/localhost:3000\/api\/new-endpoint is not in the recording ui-audit\/fixtures\/app.har; refresh the fixture/);
  assert.equal(results.errors.filter((x) => x.kind === "fixture").length, 1, "one error per missing request");
  assert.equal(results.summary.mode, "replay");
});

test("edge cases: each adds one combination per size with its own identity; only in replay mode", async () => {
  const { config, missing } = configFor();
  await assert.rejects(runAudit({ root: project(), config, missing, driver: recorded(), edges: ["empty-list"] }), (e) => e instanceof ConfigError && /replay/.test(e.message));
  const driver = recorded();
  const { results } = await runAudit({ root: project(), config, missing, driver, now: "2026-12-16", mode: "replay", edges: ["long-text", "empty-list"] });
  assert.deepEqual(results.combos, ["web-1280x800-light", "web-1280x800-dark", "web-1280x800-light+long-text", "web-1280x800-light+empty-list"]);
  const spill = results.findings.filter((f) => f.rule === "text-spill");
  assert.equal(new Set(spill.map((f) => f.fingerprint)).size, 3, "an edge-case finding is not merged into the normal one");
  assert.deepEqual(results.summary.edgeCases, ["long-text", "empty-list"]);
});

test("suppressions in a run: an active one passes the gate, an expired one fails it, an invalid file is an error", async () => {
  const root = project();
  const { config, missing } = configFor();
  const first = await runAudit({ root, config, missing, driver: recorded(), now: "2026-12-16" });
  const supp = (expires) => writeFileSync(join(root, "ui-audit/suppressions.json"), JSON.stringify({ suppressions: first.results.findings.map((f) => ({ fingerprint: f.fingerprint, reason: "known", owner: "@web", expires })) }));
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  supp("2027-01-31");
  const active = await runAudit({ root, config, missing, driver: recorded(), now: "2026-12-16" });
  assert.equal(active.exitCode, EXIT.ok);
  assert.equal(active.results.summary.suppressed, first.results.findings.length);
  assert.match(readFileSync(join(root, "ui-audit/out/findings.md"), "utf8"), /## Suppressed[\s\S]*owner @web, until 2027-01-31/);
  const expired = await runAudit({ root, config, missing, driver: recorded(), now: "2027-02-01" });
  assert.equal(expired.exitCode, EXIT.gate);
  assert.ok(expired.results.summary.expiredSuppressions.length > 0);
  writeFileSync(join(root, "ui-audit/suppressions.json"), JSON.stringify({ suppressions: [{ rule: "small-text" }] }));
  await assert.rejects(runAudit({ root, config, missing, driver: recorded(), now: "2026-12-16" }), (e) => e instanceof ConfigError && /reason is required/.test(e.message));
});

test("cli: run --replay loads the fixture, passes it to the driver and writes the job summary", async () => {
  const root = replayProject();
  const seen = {};
  const summary = join(root, "summary.md");
  const code = await main(["run", "--root", root, "--replay", "--edge", "empty-list", "--summary", summary], { driverFactory: (o) => (Object.assign(seen, o), recorded()), out: () => {}, err: () => {}, env: {} });
  assert.equal(code, EXIT.gate);
  assert.equal(seen.mode, "replay");
  assert.equal(seen.fixture.log.comment, ANONYMIZED_MARK);
  const md = readFileSync(summary, "utf8");
  assert.match(md, /^## ui-audit gate: fail/);
  assert.match(md, /Mode replay \(ui-audit\/fixtures\/app.har\), edge cases empty-list/);
  assert.match(md, /### New findings/);
});

test("cli: --edge needs --replay, a fixture must exist, and --start stops the app afterwards", async () => {
  const root = replayProject();
  const err = [];
  assert.equal(await main(["run", "--root", root, "--edge", "slow"], { driverFactory: () => recorded(), out: () => {}, err: (m) => err.push(m), env: {} }), EXIT.error);
  assert.match(err.join("\n"), /--edge needs --replay/);
  assert.equal(await main(["run", "--root", root, "--replay", "--edge", "nope"], { driverFactory: () => recorded(), out: () => {}, err: (m) => err.push(m), env: {} }), EXIT.error);
  const bare = project();
  mkdirSync(join(bare, "ui-audit"));
  writeFileSync(join(bare, "ui-audit/config.json"), JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: SCREENS }));
  assert.equal(await main(["run", "--root", bare, "--replay"], { driverFactory: () => recorded(), out: () => {}, err: (m) => err.push(m), env: {} }), EXIT.error);
  assert.match(err.join("\n"), /no fixture at .*record one/);
  let stopped = 0;
  const start = async () => ({ stop: () => stopped++ });
  await main(["run", "--root", root, "--replay", "--start"], { driverFactory: () => recorded(), start, out: () => {}, err: () => {}, env: {} });
  assert.equal(stopped, 1);
  const failing = () => ({ ...recorded(), open: async () => { throw new Error("browser crashed"); } });
  await main(["run", "--root", root, "--replay", "--start"], { driverFactory: failing, start, out: () => {}, err: () => {}, env: {} });
  assert.equal(stopped, 2, "the app is stopped after a failed run too");
});

test("app start: waits for the base URL, stops the app; a command that exits is an error", async () => {
  const { startApp } = await load("core/app.mjs");
  const root = project();
  writeFileSync(join(root, "server.mjs"), "import { createServer } from 'node:http'; createServer((q, s) => s.end('ok')).listen(Number(process.argv[2]), '127.0.0.1');");
  const net = await import("node:net");
  const port = await new Promise((ok) => {
    const s = net.createServer().listen(0, "127.0.0.1", () => {
      const p = s.address().port;
      s.close(() => ok(p));
    });
  });
  const app = await startApp({ root, target: { baseUrl: `http://127.0.0.1:${port}/`, start: `"${process.execPath}" server.mjs ${port}` }, timeoutMs: 15000 });
  assert.equal(await (await fetch(`http://127.0.0.1:${port}/`)).text(), "ok");
  app.stop();
  await assert.rejects(startApp({ root, target: { baseUrl: "http://127.0.0.1:9/", start: `"${process.execPath}" -e "process.exit(4)"` }, timeoutMs: 10000 }), /exited \(4\)/);
  await assert.rejects(startApp({ root, target: { baseUrl: "http://127.0.0.1:9/" } }), /targets.web.start is not set/);
});
