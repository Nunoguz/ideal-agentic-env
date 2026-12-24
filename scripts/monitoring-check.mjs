#!/usr/bin/env node
// Proves devops-selfhosted's monitoring stack with its real containers: the alert rules pass their tests, every part starts,
// a trace, a log line and metrics sent to the collector can be found again without the personal data that was in them, the site
// check works, Grafana reaches its sources and lets nobody in without a password, and an alert arrives at the webhook.
// CI runs it (fixtures.yml): Linux with Docker, about 700 MB of images. It uses the project name `monitoring-check`.
import { spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { randomBytes } from "node:crypto";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const STACK = join(dirname(fileURLToPath(import.meta.url)), "../plugins/devops-selfhosted/skills/observability/assets/monitoring");
const work = mkdtempSync(join(tmpdir(), "iae-monitoring-"));
cpSync(STACK, work, { recursive: true });
// The shipped file publishes Grafana only. The check looks into the other parts too.
writeFileSync(join(work, "check.yaml"), `services:
  otel-collector: { ports: ["127.0.0.1:14318:4318"] }
  prometheus: { ports: ["127.0.0.1:19090:9090"] }
  loki: { ports: ["127.0.0.1:13100:3100"] }
  tempo: { ports: ["127.0.0.1:13200:3200"] }
  alertmanager: { ports: ["127.0.0.1:19093:9093"], extra_hosts: ["host.docker.internal:host-gateway"] }
`);
const password = randomBytes(12).toString("hex");
chmodSync(work, 0o755); // the containers' users read the files below it
writeFileSync(join(work, "secrets/grafana_password"), `${password}\n`, { mode: 0o644 });
writeFileSync(join(work, "secrets/alert_webhook_url"), "http://host.docker.internal:4610/alerts\n", { mode: 0o644 });
chmodSync(join(work, "secrets"), 0o700);
const env = { ...process.env, SITE_URL: "https://github.com/" };
const docker = (args, options = {}) => spawnSync("docker", args, { cwd: work, env, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, ...options });
const compose = (...args) => docker(["compose", "-p", "monitoring-check", "-f", "compose.yaml", "-f", "check.yaml", ...args]);
const image = (name) => compose("config", "--images").stdout.split("\n").find((l) => l.includes(name));

const failures = [];
const expect = (ok, text, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failures.push(`${text}\n${String(typeof detail === "string" ? detail : JSON.stringify(detail)).slice(0, 6000)}`);
  return ok;
};
const get = async (url, headers = {}) => {
  const r = await fetch(url, { headers, signal: AbortSignal.timeout(10_000) }).catch((e) => ({ status: 0, text: async () => e.message }));
  const text = await r.text();
  try {
    return { status: r.status, text, json: JSON.parse(text) };
  } catch {
    return { status: r.status, text, json: null };
  }
};
/** Asks again until `test` is true; returns the last answer. */
const until = async (ask, test, seconds = 90) => {
  let answer;
  for (const end = Date.now() + seconds * 1000; Date.now() < end; await new Promise((r) => setTimeout(r, 2000))) if (test((answer = await ask()))) break;
  return answer;
};
const prom = (query) => get(`http://127.0.0.1:19090/api/v1/query?query=${encodeURIComponent(query)}`);
const found = (r) => r.json?.data?.result?.length > 0;

/** The last lines of each part that complain, so that one noisy container does not hide another. */
const troubles = () => ["otel-collector", "prometheus", "alertmanager", "loki", "tempo", "grafana"].map((s) => compose("logs", "--no-log-prefix", "--tail", "60", s).stdout.split("\n").filter((l) => /error|fatal|panic|invalid|denied|failed/i.test(l)).slice(-4).map((l) => `${s}: ${l.slice(0, 300)}`).join("\n")).filter(Boolean).join("\n");

const alerts = [];
const hook = createServer((req, res) => {
  let body = "";
  req.on("data", (c) => (body += c)).on("end", () => (alerts.push(body), res.end()));
});
await new Promise((ok) => hook.listen(4610, "0.0.0.0", ok));
try {
  const tool = (entry, name, dir, ...args) => docker(["run", "--rm", "-v", `${join(work, dir)}:/check:ro`, "-w", "/check", "--entrypoint", entry, image(name), ...args]);
  const rules = tool("promtool", "prometheus:", "prometheus", "test", "rules", "rules.test.yaml");
  expect(rules.status === 0, "the alert rules pass their tests", rules.stdout + rules.stderr);
  const am = tool("amtool", "alertmanager:", ".", "check-config", "alertmanager.yaml");
  expect(am.status === 0, "Alertmanager accepts its file", am.stdout + am.stderr);

  const pulled = compose("pull", "-q");
  if (pulled.status !== 0) throw new Error(`the images could not be pulled: ${pulled.stderr.slice(-1500)}`);
  const up = compose("up", "-d", "--wait", "--wait-timeout", "180");
  if (!expect(up.status === 0, "every container starts", `${up.stderr.slice(-1200)}\n${compose("ps", "-a", "--format", "{{.Service}} {{.State}} {{.Status}}").stdout}\n${troubles()}`)) throw new Error("the stack did not start");

  const now = BigInt(Date.now()) * 1_000_000n;
  const traceId = randomBytes(16).toString("hex");
  const s = (key, value) => ({ key, value: typeof value === "number" ? { intValue: String(value) } : { stringValue: value } });
  const resource = { attributes: [s("service.name", "shop-api"), s("service.version", "abc123")] };
  const send = async (path, body) => {
    const r = await until(() => fetch(`http://127.0.0.1:14318${path}`, { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify(body) }).then((x) => x.status, () => 0), (x) => x === 200, 60);
    expect(r === 200, `the collector takes ${path}`, r);
  };
  const secret = ["ada", "example.com"].join("@");
  await send("/v1/traces", { resourceSpans: [{ resource, scopeSpans: [{ spans: [{ traceId, spanId: randomBytes(8).toString("hex"), name: "GET /orders", kind: 2, startTimeUnixNano: String(now - 50_000_000n), endTimeUnixNano: String(now), attributes: [s("url.full", `https://shop.example/orders?customer=lovelace`), s("url.query", "customer=lovelace"), s("user.email", "someone"), s("note", `asked by ${secret}`), s("http.request.header.authorization", "Bearer abcdef"), s("http.route", "/orders")] }] }] }] });
  await send("/v1/logs", { resourceLogs: [{ resource, scopeLogs: [{ logRecords: [{ timeUnixNano: String(now), severityText: "ERROR", traceId, spanId: randomBytes(8).toString("hex"), body: { stringValue: `mail to ${secret} failed` }, attributes: [s("api_key", "k-123456")] }] }] }] });
  // Two points, so that a rate exists.
  for (const [i, count] of [[0, 10], [1, 40]]) {
    if (i) await new Promise((r) => setTimeout(r, 20_000));
    const at = String(BigInt(Date.now()) * 1_000_000n);
    await send("/v1/metrics", { resourceMetrics: [{ resource, scopeMetrics: [{ metrics: [{ name: "http.server.request.duration", unit: "s", histogram: { aggregationTemporality: 2, dataPoints: [{ startTimeUnixNano: String(now), timeUnixNano: at, count: String(count), sum: count * 0.2, bucketCounts: [String(count), "0"], explicitBounds: [1], attributes: [s("http.response.status_code", 500), s("http.route", "/orders")] }] } }] }] }] });
  }

  const trace = await until(() => get(`http://127.0.0.1:13200/api/v2/traces/${traceId}`), (r) => r.text.includes("GET /orders"));
  expect(trace.text.includes("GET /orders") && trace.text.includes("shop-api"), "the trace is in Tempo", trace.text);
  expect(!/lovelace|ada@|someone|abcdef/.test(trace.text) && trace.text.includes("/orders"), "without the address, the query, the person and the token", trace.text);
  const logs = await until(() => get(`http://127.0.0.1:13100/loki/api/v1/query_range?query=${encodeURIComponent('{service_name="shop-api"}')}`), (r) => r.text.includes("failed"));
  expect(/mail to \*\*\*\* failed/.test(logs.text) && logs.text.includes(traceId), "the log line is in Loki, masked, with its trace", logs.text);
  expect(!/ada@|k-123456/.test(logs.text), "and without the key", logs.text);
  const metric = await until(() => prom('http_server_request_duration_seconds_count{job="shop-api",http_response_status_code="500"}'), found);
  expect(found(metric), "the metric has the name and labels the rules use", metric.text);
  expect(found(await prom('target_info{job="shop-api",service_version="abc123"}')), "and the service its version");
  const ratio = await until(() => prom('job:http_errors:ratio5m{job="shop-api"} == 1'), found);
  expect(found(ratio), "the recorded error ratio is computed from it", ratio.text);

  const site = await until(() => prom('httpcheck_status{http_url="https://github.com/",http_status_class="2xx"} == 1'), found, 120);
  expect(found(site), "the site check works", site.text);
  const certificate = await prom('min by (http_url) (httpcheck_tls_cert_remaining_seconds) > 0');
  expect(found(certificate), "and knows how long the certificate lasts", certificate.text);
  const down = await until(() => prom('up{job="monitoring"} == 0'), (r) => r.json && !found(r), 90);
  expect(!found(down) && (await prom('up{job="monitoring"}')).json?.data?.result?.length === 6, "Prometheus reaches all six parts", down.text);
  const state = (await get("http://127.0.0.1:19090/api/v1/rules")).json?.data?.groups?.flatMap((g) => g.rules) ?? [];
  expect(state.length === 11 && state.every((r) => r.health === "ok"), "every rule runs without an error", state.map((r) => `${r.name} ${r.health} ${r.lastError ?? ""}`).join("\n"));

  const grafana = "http://127.0.0.1:3300";
  const login = { authorization: `Basic ${Buffer.from(`admin:${password}`).toString("base64")}` };
  expect((await get(`${grafana}/api/datasources`)).status === 401, "Grafana lets nobody in without a password");
  for (const uid of ["prometheus", "loki", "tempo"]) {
    const health = await until(() => get(`${grafana}/api/datasources/uid/${uid}/health`, login), (r) => r.json?.status === "OK", 40);
    expect(health.json?.status === "OK", `Grafana reaches ${uid}`, health.text);
  }
  expect((await get(`${grafana}/api/dashboards/uid/services`, login)).json?.dashboard?.panels?.length === 5, "the dashboard is there");

  await fetch("http://127.0.0.1:19093/api/v2/alerts", { method: "POST", headers: { "content-type": "application/json" }, body: JSON.stringify([{ labels: { alertname: "ManyRequestsFail", job: "shop-api", severity: "page" }, annotations: { summary: "a test" } }]) }); // nosemgrep: typescript.react.security.react-insecure-request.react-insecure-request -- this machine, a port of the check's own container
  await until(async () => alerts.join("\n"), (t) => t.includes("shop-api"), 60);
  expect(alerts.some((a) => a.includes('"ManyRequestsFail"')) && !alerts.some((a) => a.includes('"Heartbeat"')), "an alert arrives at the webhook, the heartbeat does not", alerts.join("\n"));

  const restarts = compose("ps", "-aq").stdout.trim().split("\n").map((id) => docker(["inspect", "-f", "{{.Name}} {{.RestartCount}} {{.State.Status}}", id]).stdout.trim());
  expect(restarts.length === 6 && restarts.every((r) => / 0 running$/.test(r)), "nothing had to restart", restarts.join("\n"));
} catch (e) {
  expect(false, "the check ran to its end", `${e.message}\n${troubles()}`);
} finally {
  compose("down", "-v", "--remove-orphans");
  hook.close();
  rmSync(work, { recursive: true, force: true });
}
if (failures.length) console.error(`\n${failures.join("\n\n")}`);
process.exitCode = failures.length ? 1 : 0;
