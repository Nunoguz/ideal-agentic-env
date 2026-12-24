#!/usr/bin/env node
// Proves stack-web's error report and service worker code in real browsers, on the built app of fixtures/node-next/apps/web:
// what is kept, what an error report holds, what happens without a connection, with a new version and at the end.
// CI runs it (fixtures.yml). Build first, with VITE_ERROR_DSN and VITE_RELEASE set (any address: reports go to /error-reports).
//
//   node scripts/web-offline-check.mjs <folder whose node_modules has playwright> [chromium] [webkit] [firefox]
import { createServer } from "node:http";
import { existsSync, readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, extname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const DIST = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures/node-next/apps/web/dist");
const [modules, ...names] = process.argv.slice(2);
if (!modules || !existsSync(join(DIST, "index.html"))) {
  console.error("usage: node scripts/web-offline-check.mjs <folder with node_modules/playwright> [browser]... (build the fixture first)");
  process.exit(2);
}
const playwright = createRequire(join(resolve(modules), "package.json"))("playwright");
const TYPES = { ".html": "text/html", ".js": "text/javascript", ".css": "text/css", ".svg": "image/svg+xml", ".webmanifest": "application/manifest+json" };
const RETIRE = /```js retire\n([\s\S]*?)```/.exec(readFileSync(join(dirname(fileURLToPath(import.meta.url)), "..", "plugins/stack-web/skills/feature/references/offline.md"), "utf8"))[1];

/** The site with its API; `state` changes what it answers. */
function site() {
  const state = { reports: [], worker: null };
  const server = createServer((req, res) => {
    const { pathname } = new URL(req.url, "http://x");
    const answer = (status, type, body) => res.writeHead(status, { "content-type": type, "cache-control": "no-cache" }).end(body);
    if (pathname === "/error-reports") {
      let body = "";
      req.on("data", (c) => (body += c)).on("end", () => (state.reports.push(body), answer(200, "application/json", "{}")));
    } else if (pathname === "/me") answer(200, "application/json", '{"id":"ada"}');
    else if (pathname === "/orders") answer(200, "application/json", '{"items":[{"id":"1","item":"Tea for Ada","status":"open"}],"total":1}');
    else if (pathname === "/sw.js" && state.worker !== null) state.worker === "missing" ? answer(404, "text/plain", "") : answer(200, "text/javascript", state.worker);
    else {
      const file = join(DIST, pathname);
      // Like many hosts of single-page apps: whatever is missing is answered with the start page and 200.
      const found = pathname !== "/" && existsSync(file) ? file : join(DIST, "index.html");
      answer(200, TYPES[extname(found)] ?? "application/octet-stream", readFileSync(found));
    }
  });
  const start = (port = 0) => new Promise((ok) => server.listen(port, "127.0.0.1", () => ok(server.address().port)));
  const stop = () => new Promise((ok) => (server.close(ok), server.closeAllConnections()));
  return { state, start, stop };
}

const kept = (page) =>
  page.evaluate(async () => {
    const urls = [];
    for (const name of await caches.keys()) for (const request of await (await caches.open(name)).keys()) urls.push(new URL(request.url).pathname);
    return urls.sort();
  });
const until = async (fn, text) => {
  for (let i = 0; i < 100; i++) {
    if (await fn().catch(() => false)) return true;
    await new Promise((r) => setTimeout(r, 100));
  }
  throw new Error(`waited 10 seconds for: ${text}`);
};

async function check(name) {
  const failures = [];
  const expect = (ok, text, detail = "") => {
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${text}`);
    if (!ok) failures.push(`${name}: ${text} ${detail}`);
  };
  const { state, start, stop } = site();
  const port = await start();
  const url = `http://127.0.0.1:${port}`;
  const browser = await playwright[name].launch();
  let up = true;
  try {
    const context = await browser.newContext();
    const page = await context.newPage();
    await page.goto(`${url}/?customer=ada@example.com`);
    await until(() => page.evaluate(() => navigator.serviceWorker.controller !== null), "the worker controls the page");
    await page.reload();
    await page.getByText("Tea for Ada").waitFor();
    await until(async () => (await kept(page)).some((p) => p.endsWith(".js")), "a script is kept");
    await page.evaluate(() => fetch("/assets/gone-123.js"));
    const files = await kept(page);
    expect(files.every((p) => p === "/offline.html" || (p.startsWith("/assets/") && p !== "/assets/gone-123.js")), "only the offline page and hashed files are kept, no page, no API answer, no start page in place of a script", files.join(" "));

    await page.evaluate(() => {
      console.log("typed ada@example.com");
      setTimeout(() => {
        throw new Error("render failed for ada@example.com, card 4111 1111 1111 1111");
      });
    });
    await until(async () => state.reports.length >= 1, "the report of a thrown error");
    // On its own: the SDK ignores what fails in the same moment as an error it just caught.
    await page.evaluate(() => void Promise.reject(new Error("rejected /orders?customer=ada")));
    await until(async () => state.reports.length >= 2, "the report of a rejected promise");
    const text = state.reports.join("\n");
    expect(!/ada@|ada%40|=ada|4111 |customer=|typed/i.test(text), "the reports hold no address, number, query or console text", text.slice(0, 3000));
    expect(/render failed for \[email\]/.test(text) && /rejected \/orders/.test(text) && !/"release":"(?!web@1\.0\.0")/.test(text) && /"release":"web@1\.0\.0"/.test(text) && /"User-Agent":"Mozilla/.test(text), "the reports name the error, the release and the browser", text.slice(0, 3000));
    expect(!state.reports.some((r) => /"type":"session"/.test(r)), "no message per visit is sent");

    await stop();
    up = false;
    await page.goto(`${url}/orders-of-today`).catch(() => {});
    expect((await page.getByRole("heading").first().textContent()) === "You are offline", "without a connection a page of the site says so");
    await start(port);
    up = true;
    await page.getByRole("link", { name: "Try again" }).click();
    await page.getByText("Tea for Ada").waitFor();
    expect(true, "and its link opens the page when the connection is back");

    const other = await context.newPage();
    await other.goto(url);
    await other.getByRole("textbox").first().fill("half an order");
    state.worker = `${readFileSync(join(DIST, "sw.js"), "utf8")}\n// version 2`;
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update());
    const button = (p) => p.getByRole("button", { name: "Load it now" });
    await Promise.all([button(page).waitFor(), button(other).waitFor()]);
    expect(await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration()).waiting)), "a new version waits, and every tab says so");
    await Promise.all([page.waitForEvent("load"), button(page).click()]);
    await page.getByText("Tea for Ada").waitFor();
    expect((await other.getByRole("textbox").first().inputValue()) === "half an order", "the tab that agreed loads again, the other one keeps what was typed");

    state.worker = "missing";
    await page.evaluate(async () => (await navigator.serviceWorker.getRegistration()).update().catch(() => {}));
    await page.reload();
    expect(await page.evaluate(async () => Boolean((await navigator.serviceWorker.getRegistration())?.active)), "a deleted sw.js leaves the old worker in charge");
    state.worker = RETIRE;
    await page.evaluate(async () => void (await navigator.serviceWorker.getRegistration()).update().catch(() => {}));
    await until(() => page.evaluate(async () => (await caches.keys()).length === 0), "the caches are gone");
    expect(true, "the retiring worker deletes what was kept");
    await other.close();
    await page.goto("about:blank");
    const after = await context.newPage();
    await after.goto(`${url}/icon.svg`); // a file that registers nothing
    await until(() => after.evaluate(async () => (await navigator.serviceWorker.getRegistration()) === undefined), "no registration").catch(() => {});
    expect(await after.evaluate(async () => (await navigator.serviceWorker.getRegistration()) === undefined), "and removes itself");
  } catch (e) {
    expect(false, "the check ran to its end", e.message);
  } finally {
    await browser.close();
    if (up) await stop();
  }
  return failures;
}

const failures = (await Promise.all((names.length ? names : ["chromium", "webkit"]).map(check))).flat();
if (failures.length) console.error(`\n${failures.join("\n\n")}`);
process.exitCode = failures.length ? 1 : 0;
