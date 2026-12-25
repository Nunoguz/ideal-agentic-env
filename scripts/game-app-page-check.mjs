#!/usr/bin/env node
// The game as the one page that the mobile app shows (fixtures/game-web, npm run build:app), in Chromium and WebKit: the engines of
// the web views on Android and iOS. It must load nothing, run under its own content security policy, end every recording as in Node,
// and go on with a run after the page was closed. The app around it is tested in fixtures/game-web/app.
//
//   node scripts/game-app-page-check.mjs [fixtures/game-web]
import { spawnSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { createRequire } from "node:module";
import { join, resolve } from "node:path";

const root = resolve(process.argv[2] ?? "fixtures/game-web");
const playwright = createRequire(join(root, "package.json"))("@playwright/test");
const build = spawnSync("npm", ["run", "build:app"], { cwd: root, stdio: "inherit", shell: process.platform === "win32" }); // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true -- a fixed command
if (build.status !== 0) throw new Error("npm run build:app failed");
const html = readFileSync(join(root, "app/assets/game.html"), "utf8");
const replays = JSON.parse(readFileSync(join(root, "app/assets/replays.json"), "utf8"));
const problems = [];

/** Opens the page as the app does (app/game-page.ts). Returns the tab and what the game said. */
async function open(browser, name, view, stored) {
  const context = await browser.newContext({ viewport: { width: 640, height: 360 } });
  const tab = await context.newPage();
  const said = [];
  tab.on("pageerror", (e) => problems.push(`${name}: ${e.message}`));
  tab.on("console", (m) => m.type() === "error" && problems.push(`${name}: ${m.text().slice(0, 300)}`));
  await tab.exposeFunction("appHears", (text) => void said.push(JSON.parse(text)));
  await tab.addInitScript(() => (globalThis.ReactNativeWebView = { postMessage: (text) => globalThis.appHears(text) }));
  const given = JSON.stringify({ stored, insets: { top: 20, right: 0, bottom: 0, left: 0 } }).replaceAll("<", "\\u003c");
  await context.route((url) => url.protocol !== "blob:", (route) => {
    const url = route.request().url();
    if (url.startsWith("https://game.invalid/?") && route.request().isNavigationRequest()) return route.fulfill({ contentType: "text/html", body: html.replace("<!--app-->", () => `<script>globalThis.__app=${given}</script>`) });
    problems.push(`${name}: asks for ${url}`);
    return route.abort();
  });
  await tab.goto(`https://game.invalid/?view=${view}&verify`);
  await tab.waitForFunction(() => globalThis.__game && !document.getElementById("start").disabled, null, { timeout: 60000 }).catch(() => {
    throw new Error(`${name}: the menu did not come\n${problems.join("\n")}`);
  });
  return { tab, said, close: () => context.close() };
}

for (const engine of ["chromium", "webkit"]) {
  const browser = await playwright[engine].launch();
  for (const view of ["", "iso", "3d", "ruin"]) {
    const name = `${engine} ${view || "hill"}`;
    const first = await open(browser, name, view, {});
    if (view === "ruin" || engine === "chromium")
      for (const [file, recording] of Object.entries(replays)) {
        const end = await first.tab.evaluate((r) => globalThis.__game.play(r), recording);
        if (end !== recording.hash) problems.push(`${name}: ${file} ends with ${end}, not ${recording.hash}`);
      }
    // Play, leave, and come back in a new page with what the app stored.
    await first.tab.click("#start");
    await first.tab.keyboard.down("ArrowRight");
    await first.tab.waitForFunction(() => globalThis.__game.step() > 30, null, { timeout: 60000 });
    await first.tab.evaluate(() => window.dispatchEvent(new Event("blur"))); // what the app sends when it goes to the background
    const left = await first.tab.evaluate(() => ({ step: globalThis.__game.step(), hash: globalThis.__game.recording().hash, safe: getComputedStyle(document.documentElement).getPropertyValue("--safe-top") }));
    await new Promise((r) => setTimeout(r, 100));
    await first.close();
    const kinds = first.said.map((m) => m.type).join(" ");
    if (!/^ready playing .*playing$/.test(kinds)) problems.push(`${name}: the app heard "${kinds}"`);
    if (left.safe !== "20px") problems.push(`${name}: the safe area did not arrive (${left.safe})`);
    const stored = {};
    for (const m of first.said) if (m.type === "store") stored[m.key] = m.value;
    const second = await open(browser, name, view, stored);
    const button = await second.tab.textContent("#start");
    if (button !== "Continue") problems.push(`${name}: the menu offers "${button}" and not to continue`);
    // Paused in the same moment: the state has to be the one from before.
    const back = await second.tab.evaluate(() => {
      document.getElementById("start").click();
      return { step: globalThis.__game.step(), hash: globalThis.__game.recording().hash };
    });
    if (back.step !== left.step || back.hash !== left.hash) problems.push(`${name}: goes on at step ${back.step} (${back.hash}), was left at ${left.step} (${left.hash})`);
    await second.close();
    console.log(`played  ${name}: left at step ${left.step}, came back to ${back.step}`);
  }
  await browser.close();
}
for (const p of [...new Set(problems)]) console.error(`error   ${p}`);
console.log(problems.length ? "game-app-page-check: failed" : "game-app-page-check: the page runs without a network and continues a run");
process.exit(problems.length ? 1 : 0);
