#!/usr/bin/env node
// Proves governance's zap-scan.mjs with the real ZAP on a small application (fixtures/zap): a bad one fails for the right
// reasons, a good one passes, and a second server that the application links to, redirects to and embeds is never asked.
// CI runs it (fixtures.yml): Linux with Docker, about 1.2 GB of image.
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { readFileSync } from "node:fs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const root = mkdtempSync(join(tmpdir(), "iae-zap-"));
const asked = [];
const elsewhere = createServer((req, res) => (asked.push(req.url), res.writeHead(200, { "content-type": "text/html" }).end("<h1>Elsewhere</h1>")));
await new Promise((ok) => elsewhere.listen(4599, "127.0.0.1", ok));
const failures = [];
const expect = (ok, text, detail) => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failures.push(`${text}\n${JSON.stringify(detail, null, 2)}`);
};
try {
  mkdirSync(join(root, "scripts"));
  const script = join(root, "scripts", "zap-scan.mjs");
  writeFileSync(script, readFileSync(join(REPO, "plugins/governance/skills/setup/optional/dast/.github/scripts/zap-scan.mjs.tmpl")));
  const zap = await import(pathToFileURL(script).href);
  const run = (port, mode, more = {}) =>
    zap.scan(zap.settings(JSON.stringify({ governance: { dast: { start: `node "${join(REPO, "fixtures/zap/server.mjs")}" ${port} ${mode} http://127.0.0.1:4599`, url: `http://localhost:${port}`, minutes: 1, ...more } } })), { cwd: root });

  const bad = await run(4501, "bad");
  console.log(zap.summary(bad.result, bad.urls));
  const rules = bad.result.failing.map((f) => f.rule.split("-")[0]);
  expect(bad.urls >= 3, `the spider found the pages (${bad.urls})`, bad);
  expect(rules.includes("10038"), "a missing Content-Security-Policy fails", bad.result);
  expect(rules.includes("90022") || rules.includes("10023"), "a page with a database error fails", bad.result);
  expect(bad.result.reported.some((f) => f.rule.startsWith("10010")), "a cookie without HttpOnly is reported", bad.result);
  const good = await run(4502, "good");
  console.log(zap.summary(good.result, good.urls));
  expect(good.result.failing.length === 0 && good.urls >= 3, "an application with its headers passes", good.result);
  expect(asked.length === 0, "the other server was never asked: not by the link, the redirect or the picture", asked);
  const stopped = await fetch("http://localhost:4501").then(() => false, () => true);
  expect(stopped, "the application is stopped after the scan", {});
} catch (e) {
  expect(false, "the check ran to its end", e.message);
} finally {
  elsewhere.close();
  rmSync(root, { recursive: true, force: true });
}
if (failures.length) console.error(`\n${failures.join("\n\n")}`);
process.exitCode = failures.length ? 1 : 0;
