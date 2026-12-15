#!/usr/bin/env node
// Runs ui-audit's HTML fixtures in a real Chromium (the ui-audit-fixtures workflow). The repository has no
// dependencies, so Playwright and @axe-core/playwright are installed into a scratch directory and passed in with
// --playwright-root. Checks:
//   - every rule's bad*.html produces that rule's finding and its good*.html does not;
//   - the mutation shield: no write reaches the server, every write is reported as blocked, a neverClick control is
//     not clicked (exit 3), an allowed control is, and a production host is refused before a browser starts;
//   - determinism: two runs give the same results apart from the timestamp.
//
//   node plugins/ui-audit/skills/setup/scripts/browser-fixtures.mjs --playwright-root <dir with node_modules>
import { createServer } from "node:http";
import { mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { engineDir, load } from "./engine.mjs";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json" };

function serve() {
  const writes = [];
  const server = createServer((req, res) => {
    if (!["GET", "HEAD"].includes(req.method)) writes.push(`${req.method} ${req.url}`);
    const path = normalize(decodeURIComponent(new URL(req.url, "http://x").pathname)).replace(/^(\.\.[/\\])+/, "");
    const file = join(FIXTURES, path);
    if (file.startsWith(FIXTURES) && statSync(file, { throwIfNoEntry: false })?.isFile()) {
      res.writeHead(200, { "content-type": TYPES[extname(file)] ?? "text/plain" });
      res.end(readFileSync(file));
    } else {
      res.writeHead(path.startsWith("/api/") ? 200 : 404, { "content-type": "application/json" });
      res.end("{}");
    }
  });
  server.on("upgrade", (req, socket) => {
    writes.push(`WEBSOCKET ${req.url}`);
    socket.destroy();
  });
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, writes, base: `http://127.0.0.1:${server.address().port}` })));
}

function args() {
  const i = process.argv.indexOf("--playwright-root");
  if (i < 0 || !process.argv[i + 1]) throw new Error("--playwright-root <dir> is required");
  return resolve(process.argv[i + 1]);
}

const failures = [];
const check = (ok, message) => {
  if (!ok) failures.push(message);
  console.log(`${ok ? "ok  " : "FAIL"} ${message}`);
};

async function main() {
  const pwRoot = args();
  engineDir();
  const { resolveConfig } = await load("core/config.mjs");
  const { runAudit, EXIT } = await load("core/run.mjs");
  const { createWebDriver, resolvePlaywright, resolveAxe } = await load("drivers/web.mjs");
  const { SafetyError } = await load("core/safety.mjs");
  // The same createRequire resolution a project gets, pointed at the scratch install.
  const playwright = resolvePlaywright(pwRoot);
  const axe = resolveAxe(pwRoot);
  check(Boolean(playwright.chromium), `Playwright resolved from the project root with createRequire (${playwright.name} ${playwright.version})`);
  check(Boolean(axe), `@axe-core/playwright resolved (${axe?.version})`);

  const { server, writes, base } = await serve();
  const project = mkdtempSync(join(tmpdir(), "iae-ui-audit-browser-"));
  const audit = async (screens, extra = {}) => {
    const { config, missing } = resolveConfig({ targets: { web: { baseUrl: base } }, matrix: { web: [{ size: "1280x800", theme: ["light"] }] }, screens, ...extra });
    return runAudit({ root: project, config, missing, driver: createWebDriver({ root: project, config, playwright, axe }), now: "2026-01-15", generatedAt: "fixed" });
  };
  try {
    // ---------- rules ----------
    const screens = [];
    for (const rule of readdirSync(join(FIXTURES, "rules")).sort()) {
      for (const f of readdirSync(join(FIXTURES, "rules", rule)).filter((x) => x.endsWith(".html")).sort()) {
        const html = readFileSync(join(FIXTURES, "rules", rule, f), "utf8");
        const primary = /<meta name="ui-audit-primary" content="([^"]+)">/.exec(html)?.[1];
        screens.push({ key: `${rule}--${f.replace(/\.html$/, "")}`, route: `/rules/${rule}/${f}`, ...(primary ? { primary } : {}) });
      }
    }
    const { results } = await audit(screens);
    check(results.errors.length === 0, `rule fixtures ran without audit errors ${JSON.stringify(results.errors)}`);
    for (const s of screens) {
      const [rule, name] = s.key.split("--");
      const hits = results.findings.filter((f) => f.screens.includes(s.key) && (f.rule === rule || (rule === "axe" && f.rule.startsWith("axe/"))));
      if (name.startsWith("bad")) check(hits.length > 0, `${rule}/${name}.html is reported by ${rule}`);
      else check(hits.length === 0, `${rule}/${name}.html is not reported by ${rule}${hits.length ? `: ${hits.map((h) => h.observation).join("; ")}` : ""}`);
    }

    // ---------- determinism ----------
    const again = await audit(screens);
    check(JSON.stringify(again.results) === JSON.stringify(results), "two runs give identical results");

    // ---------- mutation shield ----------
    writes.length = 0;
    const shield = await audit([{ key: "write", route: "/shield/write.html" }, { key: "form", route: "/shield/form-submit.html" }]);
    check(writes.length === 0, `no write reached the server (${writes.join(", ") || "none"})`);
    const blocked = shield.results.blocked.map((b) => `${b.method} ${new URL(b.url).pathname}`);
    for (const w of ["POST /api/orders", "DELETE /api/orders/1", "POST /api/beacon", "POST /api/checkout", "WEBSOCKET /api/ws"]) check(blocked.includes(w), `${w} is reported as blocked by the auditor`);
    check(!blocked.some((b) => b.startsWith("GET")), "reads are not blocked");

    const never = await audit([{ key: "delete", route: "/shield/write.html", state: { click: "[data-testid=delete]" } }]);
    check(never.exitCode === EXIT.safety && never.results.errors.some((e) => e.kind === "safety" && /neverClick/.test(e.message)), "a neverClick control is not clicked and the run exits 3");
    check(!writes.includes("POST /api/delete"), "the refused control sent nothing");
    const allowed = await audit([{ key: "filters", route: "/shield/write.html", state: { click: "[data-testid=filters]" } }]);
    check(allowed.results.errors.length === 0, "an allowed control is clicked");

    let refused = null;
    try {
      const { config, missing } = resolveConfig({ targets: { web: { baseUrl: "https://www.example.com" } }, screens: [{ key: "home", route: "/" }], safety: { allowHosts: ["www.example.com"] } });
      await runAudit({ root: project, config, missing, driver: { open: () => { throw new Error("the driver must not start"); }, close: async () => {} } });
    } catch (err) {
      refused = err;
    }
    check(refused instanceof SafetyError, `a production host is refused before the browser starts (${refused?.message})`);
  } finally {
    server.close();
  }
  console.log(failures.length ? `\n${failures.length} check(s) failed` : "\nall browser fixture checks passed");
  process.exitCode = failures.length ? 1 : 0;
}

main().catch((err) => {
  console.error(err);
  process.exitCode = 1;
});
