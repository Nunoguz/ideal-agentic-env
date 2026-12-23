// shared/load-test: which targets the runner refuses, and, where k6 is installed, real runs against a small server.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawn, spawnSync } from "node:child_process";
import { once } from "node:events";
import { cpSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkScenario, checkTarget, k6Env, main, plan, seconds } from "../shared/load-test/load-test.mjs";

const SHARED = join(dirname(fileURLToPath(import.meta.url)), "../shared/load-test");
const project = (config) => {
  const root = mkdtempSync(join(tmpdir(), "iae-load-"));
  mkdirSync(join(root, "load"));
  mkdirSync(join(root, ".claude"));
  cpSync(join(SHARED, "scenario.js.tmpl"), join(root, "load/scenario.js"));
  if (config !== undefined) writeFileSync(join(root, ".claude/ideal-agentic-env.json"), typeof config === "string" ? config : JSON.stringify(config));
  return root;
};

test("this machine is a target", () => {
  for (const url of ["http://localhost:3000", "http://127.0.0.1:8080/", "http://[::1]:5000", "https://LOCALHOST", "http://127.1"]) assert.equal(checkTarget(url).kind, "local", url);
  assert.equal(checkTarget("http://localhost:3000/base/").base, "http://localhost:3000/base");
});

test("everything else is refused unless it is listed, named as a test environment, and confirmed", () => {
  const hosts = ["api.staging.example.com", "api-test2.example.com", "api.example.com", "www.example.dev", "live-staging.example.com", "production.staging.example.com"];
  const check = (url, confirmed) => checkTarget(url, { stagingHosts: hosts, confirmed });
  for (const url of [
    "https://api.example.org", "http://10.0.0.5", "http://169.254.169.254", "http://0.0.0.0:3000", "http://[::]:3000", "http://[::ffff:127.0.0.1]",
    "https://localhost.example.com", "https://127.0.0.1.example.com", "https://staging.example.com", "https://localhost@api.example.com", "ftp://localhost", "localhost:3000", "", "http://localhost?x=1",
  ]) assert.ok(checkTarget(url, { stagingHosts: hosts }).error, url);
  assert.match(check("https://api.example.com", "api.example.com").error, /nothing in its name/);
  assert.match(check("https://www.example.dev", "www.example.dev").error, /nothing in its name/, "a top-level domain says nothing");
  assert.match(check("https://live-staging.example.com", "live-staging.example.com").error, /production name/);
  assert.match(check("https://production.staging.example.com", "production.staging.example.com").error, /production name/);
  assert.match(check("http://api.staging.example.com", "api.staging.example.com").error, /https/);
  assert.match(check("https://api.staging.example.com").error, /--confirm-staging api\.staging\.example\.com/);
  assert.match(check("https://api.staging.example.com", "api-test2.example.com").error, /--confirm-staging/, "a yes for another host");
  assert.equal(check("https://api.staging.example.com", "api.staging.example.com").kind, "staging");
  assert.equal(check("https://api-test2.example.com./", "api-test2.example.com").kind, "staging");
  assert.ok(checkTarget("https://api.staging.example.com", { stagingHosts: "api.staging.example.com", confirmed: "api.staging.example.com" }).error, "not a list");
});

test("a scenario cannot leave the target", () => {
  const ok = 'import http from "k6/http";\nimport { check } from "k6";\n// see https://k6.io\nhttp.get(`${__ENV.BASE_URL}/x`);';
  assert.deepEqual(checkScenario(ok), []);
  for (const line of ['http.get("https://api.example.com");', 'import x from "https://jslib.example/x.js";', 'import x from "./other.js";', 'const x = require("./x.js");', "const p = { redirects: 5 };", 'const u = "wss://x";'])
    assert.equal(checkScenario(`${ok}\n${line}`).length > 0, true, line);
  assert.equal(checkScenario("http.get(x)").length, 1);
});

test("the numbers have limits, and the project can change them", () => {
  assert.deepEqual([seconds("90s"), seconds("3m"), seconds("0s"), seconds("1h"), seconds("3"), seconds(undefined)], [90, 180, null, null, null, null]);
  const root = project();
  const run = (args, config) => plan(["--url", "http://localhost", ...args], config, root).errors;
  assert.deepEqual(run(["--profile", "smoke"]), []);
  assert.deepEqual(run(["--profile", "load", "--rate", "50", "--duration", "3m"]), []);
  assert.match(run(["--profile", "load", "--rate", "500", "--duration", "3m"])[0], /maxRate/);
  assert.match(run(["--profile", "load", "--rate", "5", "--duration", "30m"])[0], /maxMinutes/);
  assert.deepEqual(run(["--profile", "load", "--rate", "500", "--duration", "30m"], { loadTest: { maxRate: 1000, maxMinutes: 60 } }), []);
  for (const args of [["--profile", "load"], ["--profile", "load", "--rate", "x", "--duration", "1m"], ["--profile", "soak"], ["--profile", "smoke", "--scenario", "../x.js"], ["--profile", "smoke", "--scenario", "load/none.js"]])
    assert.ok(run(args).length > 0, args.join(" "));
});

test("a refused or broken call runs nothing and ends with 2", () => {
  const lines = [];
  const call = (root, ...args) => main(args, { root, log: (l) => lines.push(l) });
  assert.equal(call(project(), "--url", "https://api.example.com", "--profile", "smoke"), 2);
  assert.match(lines.join("\n"), /never runs against production/);
  assert.equal(call(project("{"), "--url", "http://localhost", "--profile", "smoke"), 2, "broken settings");
  assert.equal(call(project(), "--url", "http://localhost", "--unknown"), 2);
  assert.equal(call(project(), "--url", "http://localhost", "--profile", "smoke", "--dry-run"), 0);
});

test("k6 does not see the variables of the shell", () => {
  assert.deepEqual(k6Env({ PATH: "p", K6_MAX_REDIRECTS: "10", K6_CLOUD_TOKEN: "x", AWS_SECRET_ACCESS_KEY: "x", LOAD_TOKEN: "t" }, { BASE_URL: "b" }), { PATH: "p", LOAD_TOKEN: "t", BASE_URL: "b" });
});

const hasK6 = spawnSync("k6", ["version"], { windowsHide: true }).status === 0;
if (process.env.K6_REQUIRED && !hasK6) throw new Error("K6_REQUIRED is set, but k6 is not on PATH");

test("real runs: held, crossed, and a redirect that is not followed", { skip: hasK6 ? false : "needs k6" }, async () => {
  let elsewhere = 0;
  const other = createServer((_, response) => { elsewhere++; response.end("{}"); }).listen(0, "127.0.0.1");
  await once(other, "listening");
  let mode = "fast";
  const seen = new Set();
  const service = createServer((request, response) => {
    seen.add(request.method);
    if (mode === "redirect") return response.writeHead(302, { location: `http://127.0.0.1:${other.address().port}/` }).end();
    setTimeout(() => response.writeHead(request.method === "POST" ? 201 : 200).end("{}"), mode === "slow" ? 500 : 0);
  }).listen(0, "127.0.0.1");
  await once(service, "listening");
  const root = project();
  // A process of its own: the server runs in this one.
  const run = async (...args) => {
    const child = spawn(process.execPath, [join(SHARED, "load-test.mjs"), "--url", `http://127.0.0.1:${service.address().port}`, ...args], { cwd: root, stdio: ["ignore", "pipe", "inherit"] });
    let out = "";
    child.stdout.on("data", (d) => (out += d));
    const [code] = await once(child, "close");
    return { code, out };
  };
  const held = await run("--profile", "load", "--rate", "50", "--duration", "5s");
  assert.equal(held.code, 0, held.out);
  assert.match(held.out, /requests 2[45]\d .*failed 0\.00 %, dropped 0/);
  assert.match(held.out, /read +p50 .*p95/);
  assert.deepEqual([...seen].sort(), ["GET", "POST"]);
  mode = "slow";
  const crossed = await run("--profile", "smoke");
  assert.equal(crossed.code, 1, crossed.out);
  assert.match(crossed.out, /crossed: http_req_duration\{kind:read\}: p\(95\)<300/);
  mode = "redirect";
  assert.equal((await run("--profile", "smoke")).code, 1);
  assert.equal(elsewhere, 0);
  service.close();
  other.close();
});
