#!/usr/bin/env node
// Runs stack-web's web-vitals.mjs in a real Chromium against fixtures/web-vitals: good pages pass, each bad page
// fails for its own reason. CI runs it (fixtures.yml, with the Playwright version of ui-audit-fixtures.yml).
//
//   node scripts/web-vitals-check.mjs <folder whose node_modules has playwright or @playwright/test>
import { copyFileSync, mkdirSync, mkdtempSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const modules = process.argv[2];
if (!modules) {
  console.error("usage: node scripts/web-vitals-check.mjs <folder with node_modules/playwright>");
  process.exit(2);
}
const root = mkdtempSync(join(tmpdir(), "iae-vitals-"));
try {
  const script = join(root, "web-vitals.mjs");
  copyFileSync(join(REPO, "plugins/stack-web/skills/setup/templates/.github/scripts/web-vitals.mjs.tmpl"), script);
  writeFileSync(join(root, "package.json"), "{}");
  symlinkSync(resolve(modules, "node_modules"), join(root, "node_modules"), "dir");
  const { run } = await import(pathToFileURL(script).href);
  const measure = (pages, port) => {
    mkdirSync(join(root, ".claude"), { recursive: true });
    const vitals = { start: `node "${join(REPO, "fixtures/web-vitals/server.mjs")}" ${port}`, url: `http://127.0.0.1:${port}`, runs: 1, pages };
    writeFileSync(join(root, ".claude", "ideal-agentic-env.json"), JSON.stringify({ web: { vitals } }));
    return run(root);
  };

  const failures = [];
  const expect = (ok, text, r) => {
    console.log(`${ok ? "ok  " : "FAIL"} ${text}`);
    if (!ok) failures.push(`${text}\n${r.lines.join("\n")}`);
  };
  const all = await measure([{ path: "/", click: "#b" }, "/slow-lcp", "/shift", { path: "/slow-click", click: ["#b"] }], 4391);
  console.log(all.lines.join("\n"));
  const problems = Object.fromEntries((all.results ?? []).map((r) => [r.path, r.problems.join("; ")]));
  expect(all.code === 1 && all.results?.length === 4, "every page is measured, and a bad page fails the run", all);
  expect(problems["/"] === "", "a good page with a click passes", all);
  expect(/^LCP \d+ ms is over 2500 ms \(<img id="hero">\)$/.test(problems["/slow-lcp"]), "a late hero image fails on LCP and is named", all);
  expect(/^CLS 0\.\d+ is over 0\.1 \(<.+> moved\)$/.test(problems["/shift"]), "content that jumps fails on CLS and is named", all);
  expect(/^an interaction took \d+ ms, over 200 ms$/.test(problems["/slow-click"]), "a click that blocks the page fails on the interaction", all);

  const errors = [
    ["/missing", /\/missing answered 404/, "a page that answers 404 fails"],
    [{ path: "/leaves", click: "#b" }, /left the page/, "a click that navigates away fails with the reason"],
  ];
  for (const [i, [page, re, text]] of errors.entries()) {
    const r = await measure([page], 4392 + i);
    expect(r.code === 1 && re.test(r.lines.join("\n")), text, r);
  }
  if (failures.length) console.error(`\n${failures.join("\n\n")}`);
  process.exitCode = failures.length ? 1 : 0;
} finally {
  rmSync(root, { recursive: true, force: true });
}
