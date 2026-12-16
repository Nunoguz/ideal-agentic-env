#!/usr/bin/env node
// Runs ui-audit's HTML fixtures in real browsers (the ui-audit-fixtures workflow): Chromium, WebKit and Firefox. The
// repository has no dependencies, so Playwright and @axe-core/playwright are installed into a scratch directory and
// passed in with --playwright-root. Checks:
//   - every rule's bad*.html produces that rule's finding and its good*.html does not. A fixture's
//     <meta name="ui-audit-run"> picks its combination: none is web 1280x800 light on Chromium, "dark" the same in the
//     dark theme, "mobile-web" an emulated iPhone 15 on Chromium and WebKit (<meta name="ui-audit-engines"> narrows
//     the engines); <meta name="ui-audit-state"> is a state click. The U1 and U2 fixtures run on WebKit and Firefox too,
//     and the focus-* fixtures on Firefox (WebKit moves Tab only between form fields, as Safari does by default);
//   - acceptance (U3): an iOS-Safari-only bug (fixtures/ios-safari/) is found on WebKit and not on Chromium;
//   - acceptance (U5): pseudo-loc overflows are reported, on desktop and in an emulated iPhone on WebKit and Chromium,
//     with the lengthened page's elements keeping the real page's paths;
//   - on every engine (U3):
//     the mutation shield: no write reaches the server, every write is reported as blocked, a neverClick control is
//     not clicked (exit 3), an allowed control is, and a production host is refused before a browser starts;
//   - determinism: two runs give the same results apart from the timestamp;
//   - the AI review without a model (U4): the trial pages (fixtures/review/) audited, a review prepared with page
//     sections cut by a real canvas and checked against the screenshot, a recorded answer collected (its evidence crop
//     cut and checked), merged with the rule findings, and the HTML decision report built with canvas crops;
//   - fixtures (U2): record against the live server (a read-only GraphQL POST passes, a mutation does not), the
//     fixture is anonymized and the raw capture deleted; replay answers the API from the fixture with no API request
//     reaching the server; an edge case changes the page; a request the fixture lacks is a "refresh the fixture"
//     error; safety.mask hides the element in the screenshot (pixels) and its text in the Snapshot.
//
//   node plugins/ui-audit/skills/setup/scripts/browser-fixtures.mjs --playwright-root <dir with node_modules>
import { createServer } from "node:http";
import { existsSync, mkdtempSync, readdirSync, readFileSync, statSync, writeFileSync, mkdirSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { engineDir, load } from "./engine.mjs";

// Rules whose fixtures measure something only Chromium reports or that differs by design across engines.
const U3_RULES = new Set(["safe-area", "keyboard-cover", "sticky-stack", "page-length", "target-spacing", "focus-visible", "focus-order", "focus-trap", "hover-only", "font-scale", "dark-parity", "layout-shift"]);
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
let prefix = "";
const check = (ok, message) => {
  if (!ok) failures.push(`${prefix}${message}`);
  console.log(`${ok ? "ok  " : "FAIL"} ${prefix}${message}`);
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
  const review = await load("core/review.mjs");
  const { toImage } = await load("core/crop.mjs");
  const { buildReport } = await load("core/decision-report.mjs");
  const { createBrowserCropper } = await load("drivers/web-crop.mjs");
  // The same createRequire resolution a project gets, pointed at the scratch install.
  const playwright = resolvePlaywright(pwRoot);
  const axe = resolveAxe(pwRoot);
  check(Boolean(playwright.chromium), `Playwright resolved from the project root with createRequire (${playwright.name} ${playwright.version})`);
  check(Boolean(axe), `@axe-core/playwright resolved (${axe?.version})`);

  const { server, writes, api, base } = await serve();
  const project = mkdtempSync(join(tmpdir(), "iae-ui-audit-browser-"));
  const WEB = (engine = "chromium", theme = "light") => ({ web: [{ size: "1280x800", theme: [theme], engine: [engine] }] });
  const audit = async (screens, extra = {}, matrix = WEB()) => {
    const { config, missing } = resolveConfig({ targets: { web: { baseUrl: base } }, matrix, screens, ...extra });
    return runAudit({ root: project, config, missing, driver: createWebDriver({ root: project, config, playwright, axe }), now: "2026-01-15", generatedAt: "fixed" });
  };
  const ENGINES = ["chromium", "webkit", "firefox"];
  try {
    // ---------- rules ----------
    const groups = new Map();
    const add = (group, screen) => (groups.get(group) ?? groups.set(group, []).get(group)).push(screen);
    const u1u2 = [];
    for (const rule of readdirSync(join(FIXTURES, "rules")).sort()) {
      for (const f of readdirSync(join(FIXTURES, "rules", rule)).filter((x) => x.endsWith(".html")).sort()) {
        const html = readFileSync(join(FIXTURES, "rules", rule, f), "utf8");
        const meta = (name) => new RegExp(`<meta name="${name}" content="([^"]+)">`).exec(html)?.[1]; // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- name is a constant of this file
        const primary = meta("ui-audit-primary");
        const state = meta("ui-audit-state");
        const screen = { key: `${rule}--${f.replace(/\.html$/, "")}`, route: `/rules/${rule}/${f}`, ...(primary ? { primary } : {}), ...(state ? { state: { click: state } } : {}) };
        const run = meta("ui-audit-run") ?? "web";
        if (run === "mobile-web") for (const e of (meta("ui-audit-engines") ?? "chromium webkit").split(/\s+/)) add(`mobile-web ${e}`, screen);
        else add(run === "dark" ? "web chromium dark" : "web chromium", screen);
        if (run === "web" && !state && !U3_RULES.has(rule)) u1u2.push(screen);
        if (rule.startsWith("focus-")) add("web firefox", screen); // the keyboard walk runs on Firefox too
      }
    }
    for (const e of ["webkit", "firefox"]) for (const sc of u1u2) add(`web ${e}`, sc);
    const MATRIX = {
      "web chromium": WEB(),
      "web chromium dark": WEB("chromium", "dark"),
      "web webkit": WEB("webkit"),
      "web firefox": WEB("firefox"),
      "mobile-web chromium": { web: [], "mobile-web": [{ device: "iPhone 15", engine: ["chromium"], theme: ["light"] }] },
      "mobile-web webkit": { web: [], "mobile-web": [{ device: "iPhone 15", engine: ["webkit"], theme: ["light"] }] },
    };
    let results = null;
    let firstScreens = null;
    for (const [group, screens] of groups) {
      const run = await audit(screens, {}, MATRIX[group]);
      if (group === "web chromium") {
        results = run.results;
        firstScreens = screens;
      }
      check(run.results.errors.length === 0, `${group}: rule fixtures ran without audit errors ${JSON.stringify(run.results.errors)}`);
      for (const sc of screens) {
        const [rule, name] = sc.key.split("--");
        const hits = run.results.findings.filter((f) => f.screens.includes(sc.key) && (f.rule === rule || (rule === "axe" && f.rule.startsWith("axe/"))));
        if (name.startsWith("bad")) check(hits.length > 0, `${group}: ${rule}/${name}.html is reported by ${rule}`);
        else check(hits.length === 0, `${group}: ${rule}/${name}.html is not reported by ${rule}${hits.length ? `: ${hits.map((h) => h.observation).join("; ")}` : ""}`);
      }
    }

    // ---------- determinism ----------
    const again = await audit(firstScreens);
    check(JSON.stringify(again.results) === JSON.stringify(results), "two runs give identical results");

    // ---------- acceptance: an iOS-Safari-only bug ----------
    // fixtures/ios-safari/request-idle-callback.html renders its primary action from requestIdleCallback, which Safari
    // does not have: on WebKit the page throws and the action never appears; Chromium renders it.
    const ios = [{ key: "pay", route: "/ios-safari/request-idle-callback.html", primary: "[data-testid=pay-now]" }];
    const both = await audit(ios, {}, { web: [], "mobile-web": [{ device: "iPhone 15", engine: ["webkit", "chromium"], theme: ["light"] }] });
    const on = (engine, rule) => both.results.findings.some((f) => f.rule === rule && f.combos.some((c) => c.includes(`-${engine}-`)));
    check(on("webkit", "console-error") && on("webkit", "first-screen"), "acceptance: on WebKit the missing requestIdleCallback is a console error and the primary action is missing");
    check(!on("chromium", "console-error") && !on("chromium", "first-screen"), "acceptance: Chromium shows neither");

    // ---------- acceptance (U5): pseudo-localization overflows ----------
    const pseudo = [{ key: "pseudo-bad", route: "/rules/pseudo-loc/bad.html" }, { key: "pseudo-good", route: "/rules/pseudo-loc/good.html" }];
    const pl = await audit(pseudo, {}, { web: [{ size: "1280x800", theme: ["light", "dark"] }], "mobile-web": [{ device: "iPhone 15", engine: ["webkit", "chromium"], theme: ["light"] }] });
    const plHits = pl.results.findings.filter((f) => f.rule === "pseudo-loc");
    check(plHits.some((f) => f.screens.includes("pseudo-bad") && f.combos.includes("web-1280x800-light")) && ["webkit", "chromium"].every((e) => plHits.some((f) => f.screens.includes("pseudo-bad") && f.combos.some((c) => c.includes(`-${e}-`)))), "acceptance: the pseudo-loc overflow is reported on desktop and in the iPhone on WebKit and Chromium");
    check(!plHits.some((f) => f.screens.includes("pseudo-good")), "acceptance: a box that grows with its text is not reported");
    check(plHits.every((f) => f.instances.every((i) => i.path === '[data-testid="cta"]')), `pseudo-loc findings carry the real element's path (${[...new Set(plHits.flatMap((f) => f.instances.map((i) => i.path)))].join(", ")})`);
    const plSnap = JSON.parse(readFileSync(join(project, "ui-audit/out/snapshots", "pseudo-bad--web-1280x800-light.json"), "utf8"));
    check(plSnap.pseudoLoc?.aligned === true && plSnap.pseudoLoc.changed > 0 && plSnap.nodes.some((n) => n.text === "Continue to payment"), "the pseudo-localized page was measured aligned with the real one, and the Snapshot keeps the real text");
    const plDark = JSON.parse(readFileSync(join(project, "ui-audit/out/snapshots", "pseudo-bad--web-1280x800-dark.json"), "utf8"));
    check(plDark.pseudoLoc === null, "pseudo-loc runs once per layout: not again on the dark twin");

    // ---------- U4: the AI review around the model, with real canvas crops ----------
    const trial = JSON.parse(readFileSync(join(FIXTURES, "review", "trial.json"), "utf8"));
    const trialScreens = trial.screens.map(({ key, route }) => ({ key, route }));
    const trialRun = await audit(trialScreens, { output: { report: { type: "html", locale: "tr-TR" } } }, trial.matrix);
    check(trialRun.results.errors.length === 0, `trial pages audited without errors ${JSON.stringify(trialRun.results.errors)}`);
    const { config: tc } = resolveConfig({ targets: { web: { baseUrl: base } }, matrix: trial.matrix, screens: trialScreens, output: { report: { type: "html", locale: "tr-TR" } } });
    const cropper = createBrowserCropper({ root: project, playwright });
    try {
      const m = await review.prepareReview({ root: project, config: tc, results: trialRun.results, cropper });
      check(m.jobs.length === trialScreens.length * 2 * 2, `review prepare: one job per screen × combination × eye (${m.jobs.length})`);
      check(m.problems.length === 0, `every page section was cut by the canvas and matched its screenshot ${JSON.stringify(m.problems)}`);
      check(m.jobs.some((j) => j.images.length > 1) && m.jobs.every((j) => j.images.every((i) => existsSync(join(project, i.path)))), "long pages are sent as sections, and every image exists");
      // A recorded bug-eye answer on the pay button, the box taken from the Snapshot (image pixels).
      const job = m.jobs.find((j) => j.screen === "checkout" && j.eye === "bugs" && j.combo.startsWith("mobile-web"));
      const snap = JSON.parse(readFileSync(join(project, "ui-audit/out/snapshots", `checkout--${job.combo}.json`), "utf8"));
      const pay = snap.nodes.find((n) => n.path === '[data-testid="pay"]');
      const b = toImage(pay.bounds, snap.viewport.dpr);
      mkdirSync(dirname(join(project, job.answer)), { recursive: true });
      writeFileSync(join(project, job.answer), JSON.stringify({ screen: job.screen, combo: job.combo, findings: [{ class: "bug", category: "overflow", severity: "high", title: "Pay button label spills out", observation: "The label runs past the button.", recommendation: "Shorten the label or widen the button.", evidence: { image: "first", box: { x: Math.round(b.x), y: Math.round(b.y), w: Math.round(b.w), h: Math.round(b.h) } }, confidence: 0.9 }] }));
      const c = await review.collectReview({ root: project, config: tc, cropper, model: "recorded" });
      check(c.candidates.length === 1 && c.problems.length === 0 && existsSync(join(project, c.candidates[0].crop)), `the evidence crop was cut in the browser and checked ${JSON.stringify(c.problems)}`);
      const merged = review.mergeReviewFiles({ root: project, config: tc, model: "recorded" });
      check(merged.ai?.candidates === 1, "review merge wrote the AI section into results.json");
      const r = await buildReport({ root: project, config: tc, results: merged, mode: "html", cropper });
      check(r.notes.length === 0 && r.images > 0, `the HTML decision report was built with canvas crops (${r.images} images) ${JSON.stringify(r.notes)}`);
    } finally {
      await cropper.close();
    }

    // ---------- on every engine: the shield, fixtures, replay, masking ----------
    for (const engine of ENGINES) {
    prefix = `${engine}: `;
    // ---------- mutation shield ----------
    writes.length = 0;
    const shield = await audit([{ key: "write", route: "/shield/write.html" }, { key: "form", route: "/shield/form-submit.html" }], {}, WEB(engine));
    check(writes.length === 0, `no write reached the server (${writes.join(", ") || "none"})`);
    const blocked = shield.results.blocked.map((b) => `${b.method} ${new URL(b.url).pathname}`);
    for (const w of ["POST /api/orders", "DELETE /api/orders/1", "POST /api/beacon", "POST /api/checkout", "WEBSOCKET /api/ws"]) check(blocked.includes(w), `${w} is reported as blocked by the auditor`);
    check(!blocked.some((b) => b.startsWith("GET")), "reads are not blocked");

    const never = await audit([{ key: "delete", route: "/shield/write.html", state: { click: "[data-testid=delete]" } }], {}, WEB(engine));
    check(never.exitCode === EXIT.safety && never.results.errors.some((e) => e.kind === "safety" && /neverClick/.test(e.message)), "a neverClick control is not clicked and the run exits 3");
    check(!writes.includes("POST /api/delete"), "the refused control sent nothing");
    const allowed = await audit([{ key: "filters", route: "/shield/write.html", state: { click: "[data-testid=filters]" } }], {}, WEB(engine));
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
    const u2 = { matrix: { web: [{ size: "1024x768", theme: ["light"], engine: [engine] }] }, data: { replayUrls: ["**/api/**", "**/graphql"] }, safety: { readOnlyPosts: ["**/graphql"], mask: ["[data-pii]"] } };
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
    const normal = snapOf(`web-1024x768-light${engine === "chromium" ? "" : `-${engine}`}`);
    const sfx = engine === "chromium" ? "" : `-${engine}`;
    const empty = snapOf(`web-1024x768-light${sfx}_empty-list`);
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
    }
    prefix = "";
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
