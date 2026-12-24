#!/usr/bin/env node
// Runs design's ui-verify spec and Playwright config, as shipped, in Chromium and WebKit on the examples of ui-build's references
// (fixtures/design-patterns), and on pages that must fail. CI runs it (fixtures.yml).
//
//   node scripts/ui-patterns-check.mjs <folder whose node_modules has @playwright/test and @axe-core/playwright>
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const REFERENCES = join(REPO, "plugins/design/skills/ui-verify/references");
const modules = process.argv[2];
if (!modules || !existsSync(join(modules, "node_modules/@axe-core/playwright"))) {
  console.error("usage: node scripts/ui-patterns-check.mjs <folder with node_modules/@playwright/test and @axe-core/playwright>");
  process.exit(2);
}
const root = mkdtempSync(join(tmpdir(), "iae-patterns-"));
const failures = [];
const expect = (ok, text, detail = "") => {
  console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
  if (!ok) failures.push(`${text}\n${detail}`);
};
try {
  symlinkSync(resolve(modules, "node_modules"), join(root, "node_modules"), "dir");
  writeFileSync(join(root, "package.json"), '{"type":"module"}');
  mkdirSync(join(root, "e2e"));
  copyFileSync(join(REFERENCES, "ui-verify.spec.ts"), join(root, "e2e/ui-verify.spec.ts"));
  spawnSync(process.execPath, [join(REPO, "fixtures/design-patterns/build.mjs"), join(root, "site")], { stdio: "inherit" });
  // One fault each: too wide on a tablet only, and gray text on gray.
  const bad = (style, text) => `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>bad</title><style>${style}</style></head><body><main><h1>Bad</h1><p><a href="/">Home</a></p><p class="x">${text}</p></main></body></html>`;
  writeFileSync(join(root, "site/bad-tablet.html"), bad("@media (min-width: 700px) and (max-width: 900px) { .x { width: 820px } }", "Too wide"));
  writeFileSync(join(root, "site/bad-contrast.html"), bad(".x { color: #999; background: #fff }", "Hard to read"));
  writeFileSync(join(root, "server.mjs"), `import { createServer } from "node:http"; import { existsSync, readFileSync } from "node:fs";
createServer((q, r) => { const p = new URL(q.url, "http://x").pathname; const f = "site" + (p === "/" ? "/form.html" : p); if (!existsSync(f)) return r.writeHead(404).end(); r.writeHead(200, { "content-type": f.endsWith(".css") ? "text/css" : "text/html" }).end(readFileSync(f)); }).listen(process.env.PORT);`);
  // The shipped config, with a static server in place of the framework's.
  const config = readFileSync(join(REFERENCES, "playwright.config.ts"), "utf8");
  if (!config.includes("command: SERVE.vite,")) throw new Error("the shipped config changed: adjust this check");
  writeFileSync(join(root, "playwright.config.ts"), config.replace("command: SERVE.vite,", 'command: "node server.mjs", env: { PORT: String(PORT) },'));

  const run = (routes) => {
    const r = spawnSync(process.execPath, [join(root, "node_modules/@playwright/test/cli.js"), "test", "ui-verify", "--reporter=json"], { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024, env: { ...process.env, PORT: "4377", UI_VERIFY_ROUTES: routes.join(",") } });
    if (!r.stdout.trim().startsWith("{")) throw new Error(`playwright did not run: ${r.stderr}${r.stdout}`);
    const specs = JSON.parse(r.stdout).suites.flatMap(function all(s) { return [...(s.specs ?? []), ...(s.suites ?? []).flatMap(all)]; });
    return specs.flatMap((s) => s.tests.map((t) => ({ name: `${t.projectName} ${s.title}`, ok: t.status === "expected", why: (t.results.at(-1)?.errors ?? []).map((e) => e.message.slice(0, 400)).join("\n") })));
  };
  const examples = ["form", "table", "chart", "icons", "mail"].map((n) => `/${n}.html`);
  const good = run(examples);
  const wrong = good.filter((t) => !t.ok);
  expect(good.length === 5 * 3 * 2 * 2, `every example at three widths, two schemes, two engines (${good.length} runs)`);
  expect(!wrong.length, "the examples pass", wrong.map((t) => `${t.name}: ${t.why}`).join("\n"));
  const shots = readdirSync(join(root, "artifacts/ui"));
  expect(shots.length === good.length && shots.includes("form-html-tablet-dark-webkit.png"), "every run leaves its own screenshot", shots.join(" "));
  const faults = run(["/bad-tablet.html", "/bad-contrast.html"]);
  const failing = faults.filter((t) => !t.ok).map((t) => t.name);
  expect(faults.filter((t) => /bad-tablet/.test(t.name)).every((t) => t.ok !== / tablet /.test(t.name)), "a page too wide on a tablet fails there and only there", failing.join("\n"));
  expect(faults.filter((t) => /bad-contrast/.test(t.name)).every((t) => !t.ok && /color-contrast/.test(t.why)), "gray text fails in both engines", failing.join("\n"));
} catch (e) {
  expect(false, "the check ran to its end", e.message);
} finally {
  rmSync(root, { recursive: true, force: true });
}
if (failures.length) console.error(`\n${failures.join("\n\n")}`);
process.exitCode = failures.length ? 1 : 0;
