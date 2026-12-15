#!/usr/bin/env node
// Runs ui-audit's HTML fixtures in a real Chromium (the ui-audit-fixtures workflow). The repository has no
// dependencies, so Playwright and @axe-core/playwright are installed into a scratch directory and passed in with
// --playwright-root. Checks:
//   - every rule's bad*.html produces that rule's finding and its good*.html does not;
//   - the mutation shield: no write reaches the server, every write is reported as blocked, a neverClick control is
//     not clicked (exit 3), an allowed control is, and a production host is refused before a browser starts;
//   - determinism: two runs give the same results apart from the timestamp;
//   - fixtures (U2): record against the live server (a read-only GraphQL POST passes, a mutation does not), the
//     fixture is anonymized and the raw capture deleted; replay answers the API from the fixture with no API request
//     reaching the server; an edge case changes the page; a request the fixture lacks is a "refresh the fixture"
//     error; safety.mask hides the element in the screenshot (pixels) and its text in the Snapshot.
//
//   node plugins/ui-audit/skills/setup/scripts/browser-fixtures.mjs --playwright-root <dir with node_modules>
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { engineDir, load } from "./engine.mjs";

const FIXTURES = resolve(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const TYPES = { ".html": "text/html; charset=utf-8", ".json": "application/json" };

// The live API of the replay fixture page: personal data to anonymize, a read-only GraphQL query and a mutation.
const ORDERS = { items: [{ id: "ord_84721", title: "Blue shirt", customerName: "Ayşe Yılmaz", email: "ayse.yilmaz@corp.example" }] };
const ME = { data: { me: { name: "Ayşe Yılmaz" } } };

function serve() {
  const writes = [];
  const api = [];
  const server = createServer((req, res) => {
    if (!["GET", "HEAD"].includes(req.method)) writes.push(`${req.method} ${req.url}`);
    const path0 = new URL(req.url, "http://x").pathname;
    if (path0 === "/api/orders" || path0 === "/graphql") {
      let body = "";
      req.on("data", (c) => (body += c));
      req.on("end", () => {
        api.push(`${req.method} ${path0}${/mutation/.test(body) ? " MUTATION" : ""}`);
        res.writeHead(200, { "content-type": "application/json", "set-cookie": "sid=live-session" });
        res.end(JSON.stringify(path0 === "/graphql" ? ME : ORDERS));
      });
      return;
    }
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
  return new Promise((ok) => server.listen(0, "127.0.0.1", () => ok({ server, writes, api, base: `http://127.0.0.1:${server.address().port}` })));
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
  const { recordFixture } = await load("core/record.mjs");
  const { loadFixture } = await load("core/replay.mjs");
  // The same createRequire resolution a project gets, pointed at the scratch install.
  const playwright = resolvePlaywright(pwRoot);
  const axe = resolveAxe(pwRoot);
  check(Boolean(playwright.chromium), `Playwright resolved from the project root with createRequire (${playwright.name} ${playwright.version})`);
  check(Boolean(axe), `@axe-core/playwright resolved (${axe?.version})`);

  const { server, writes, api, base } = await serve();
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

    // ---------- fixtures: record, replay, edge cases, missing requests, masking ----------
    const u2 = { matrix: { web: [{ size: "1024x768", theme: ["light"] }] }, data: { replayUrls: ["**/api/**", "**/graphql"] }, safety: { readOnlyPosts: ["**/graphql"], mask: ["[data-pii]"] } };
    const orders = [{ key: "orders", route: "/replay/orders.html" }];
    const { config: rc } = resolveConfig({ targets: { web: { baseUrl: base } }, screens: orders, ...u2 });
    api.length = 0;
    let rawDir = null;
    const rec = await recordFixture({ root: project, config: rc, driverFactory: (o) => ((rawDir = o.recordHarDir), createWebDriver({ ...o, playwright, axe })) });
    check(api.includes("POST /graphql") && api.includes("GET /api/orders"), `recording reached the live API for reads (${api.join(", ")})`);
    check(!api.some((a) => a.includes("MUTATION")), "the GraphQL mutation was blocked while recording");
    check(rawDir && !existsSync(rawDir), "the raw recording was deleted");
    const fixtureText = readFileSync(join(project, rc.data.replay), "utf8");
    check(rec.entries === 2 && !/Ayşe|Yılmaz|ayse\.yilmaz|ord_84721|live-session|set-cookie/i.test(fixtureText), `the fixture holds 2 anonymized answers and no personal data or cookies (${rec.entries})`);
    check(Boolean(loadFixture(join(project, rc.data.replay))), "the fixture passes replay's own checks (mark, secret scan)");

    const replayRun = async (screens, edges = []) => {
      const { config, missing } = resolveConfig({ targets: { web: { baseUrl: base } }, screens, ...u2 });
      const fixture = loadFixture(join(project, config.data.replay));
      return runAudit({ root: project, config, missing, driver: createWebDriver({ root: project, config, playwright, axe, mode: "replay", fixture }), now: "2026-01-15", generatedAt: "fixed", mode: "replay", edges });
    };
    api.length = 0;
    const replayed = await replayRun(orders, ["empty-list"]);
    check(api.length === 0, `replay sent no API request to the server (${api.join(", ") || "none"})`);
    check(replayed.results.errors.length === 0, `replay ran without audit errors ${JSON.stringify(replayed.results.errors)}`);
    check(replayed.results.blocked.some((b) => b.method === "POST" && b.url.endsWith("/graphql")), "the mutation is blocked by the auditor in replay, not missing from the fixture");
    const snapOf = (combo) => JSON.parse(readFileSync(join(project, "ui-audit/out/snapshots", `orders--${combo}.json`), "utf8"));
    const normal = snapOf("web-1024x768-light");
    const empty = snapOf("web-1024x768-light_empty-list");
    check(normal.nodes.some((n) => /Blue shirt \([a-z]{3}_\d{5}\)/.test(n.text)), "the replayed page shows the recorded (anonymized) order");
    check(empty.nodes.some((n) => n.text === "No orders yet"), "the empty-list edge case reaches the page");
    const customer = normal.nodes.find((n) => n.path === '[data-testid="customer"]');
    check(customer?.masked === true && /^\u2022+ \u2022+$/.test(customer.text) && !normal.nodes.some((n) => /Ayşe/.test(n.fullText)), `a masked element's text is hidden in the Snapshot (${customer?.text})`);
    // The full-page screenshot is painted in the mask colour (Playwright's default #FF00FF) where the element is.
    const png = readFileSync(join(project, normal.screenshot.full)).toString("base64");
    const browser = await playwright.chromium.launch();
    try {
      const page = await browser.newPage();
      await page.setContent(`<img id="i" src="data:image/png;base64,${png}">`);
      const b = customer.bounds;
      const px = await page.evaluate(async ({ x, y }) => {
        const img = document.getElementById("i");
        await img.decode();
        const c = document.createElement("canvas");
        c.width = img.naturalWidth;
        c.height = img.naturalHeight;
        const g = c.getContext("2d");
        g.drawImage(img, 0, 0);
        return [...g.getImageData(Math.round(x), Math.round(y), 1, 1).data];
      }, { x: b.x + b.w / 2, y: b.y + b.h / 2 });
      check(px[0] > 200 && px[1] < 60 && px[2] > 200, `the masked element is painted over in the screenshot (rgba ${px.join(",")})`);
    } finally {
      await browser.close();
    }

    const stale = await replayRun([{ key: "orders-extra", route: "/replay/orders.html?extra=1" }]);
    check(stale.exitCode === EXIT.error && stale.results.errors.some((e) => e.kind === "fixture" && /\/api\/not-recorded is not in the recording .*refresh the fixture/.test(e.message)), "a request missing from the fixture is an audit error that says refresh the fixture");
    check(api.length === 0, "a missing request never reaches the server");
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
