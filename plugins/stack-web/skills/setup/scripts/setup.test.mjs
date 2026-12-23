// stack-web's contract applied by the shared stack library, and the bundle-budget script it installs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-web-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" || Buffer.isBuffer(content) ? content : JSON.stringify(content));
  }
  return root;
}

const monorepo = () =>
  project({
    "package.json": { name: "mono", workspaces: ["apps/*"], scripts: { build: "npm run build --workspaces", test: "node --test" } },
    "package-lock.json": "{}",
    "apps/web/package.json": { name: "web", dependencies: { next: "16.0.0", react: "19.2.0" } },
    "apps/api/package.json": { name: "api", dependencies: { fastify: "5.6.1" } },
    "apps/mobile/package.json": { name: "mobile", dependencies: { react: "19.1.0", "react-native": "0.82.0" } },
    ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [{ name: "build", run: "npm run build" }] }, format: [] },
  });

const budgetScript = buildStackPlan(PLUGIN_ROOT, plugin, contract, monorepo()).actions.find((a) => a.rel === ".github/scripts/bundle-budget.mjs");
const BUDGET = join(mkdtempSync(join(tmpdir(), "iae-budget-")), "bundle-budget.mjs");
writeFileSync(BUDGET, budgetScript.content);
const bb = await import(pathToFileURL(BUDGET).href);

test("web, react and next apply to the Next package only; backend and React Native packages are excluded", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, monorepo());
  assert.deepEqual(plan.profiles, ["web (apps/web)", "react (apps/web)", "next (apps/web)", "npm"]);
  const next = plan.actions.find((a) => a.rel === ".claude/rules/stack-web/next.md").content;
  assert.match(next, /- "apps\/web\/\*\*\/\*\.tsx"/);
  assert.match(next, /- "apps\/web\/next\.config\.\*"/);
  assert.ok(!/apps\/(api|mobile)/.test(next));
});

test("the bundle budget is configured and runs after the existing build step", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, monorepo());
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.full.map((s) => s.name), ["build", "test", "bundle-budget"]);
  assert.deepEqual(cfg.web, { budget: { largestChunkKb: 200, totalJsKb: 600 } });
  assert.ok(plan.actions.some((a) => a.rel === ".github/scripts/bundle-budget.mjs" && a.action === "create"));
});

// Random bytes do not compress, so the gzip size is close to the raw size.
const chunk = (kb) => randomBytes(kb * 1024);

test("bundle-budget passes within budget and finds outputs in workspace packages", () => {
  const root = project({ "apps/web/.next/static/chunks/a.js": chunk(20), "apps/web/.next/static/chunks/app/page.js": chunk(10), "apps/web/.next/static/chunks/a.js.map": chunk(300) });
  assert.deepEqual(bb.findOutputs(root), ["apps/web/.next/static"]);
  const r = bb.run(root);
  assert.equal(r.code, 0, r.lines.join("\n"));
  assert.match(r.lines[0], /^ok {6}apps\/web\/\.next\/static: 2 JS file\(s\)/);
});

test("bundle-budget fails over budget, honors the configured budget and dirs, and fails without a build", () => {
  const root = project({
    "dist/assets/big.js": chunk(40),
    ".claude/ideal-agentic-env.json": { web: { budget: { largestChunkKb: 30, totalJsKb: 100 } } },
  });
  const over = bb.run(root);
  assert.equal(over.code, 1);
  assert.match(over.lines.join("\n"), /largest .* \(budget 30\)[\s\S]*Over budget/);
  assert.equal(bb.run(project({ "src/a.ts": "x" })).code, 1);
  const missing = project({ ".claude/ideal-agentic-env.json": { web: { budget: { dirs: ["apps/web/.next/static"] } } } });
  assert.match(bb.run(missing).lines[0], /configured in web\.budget\.dirs but missing/);
});

test("lazyChunks: a matched lazy chunk is measured against its own budget, not largestChunkKb", () => {
  const files = {
    "dist/index.html": '<script type="module" src="/assets/index-a1.js"></script><link rel="modulepreload" href="/assets/vendor-b2.js">',
    "dist/assets/index-a1.js": chunk(20),
    "dist/assets/vendor-b2.js": chunk(10),
    "dist/assets/Scene-c3.js": chunk(60),
  };
  const lazy = (l) => project({ ...files, ".claude/ideal-agentic-env.json": { web: { budget: { largestChunkKb: 50, totalJsKb: 100, ...(l && { lazyChunks: l }) } } } });
  // Without lazyChunks the behaviour is unchanged: the 60 KB scene fails largestChunkKb.
  const before = bb.run(lazy());
  assert.equal(before.code, 1);
  assert.match(before.lines[0], /largest 6\d(\.\d)? KB dist\/assets\/Scene-c3\.js \(budget 50\)/);
  // With it, the scene is left out of the main budget and passes its own.
  const ok = bb.run(lazy({ match: ["Scene-*.js"], largestChunkKb: 80, totalKb: 100 }));
  assert.equal(ok.code, 0, ok.lines.join("\n"));
  assert.match(ok.lines[0], /^ok {6}dist\/assets: 2 JS file\(s\)/);
  assert.match(ok.lines[1], /^ok {6}dist\/assets \(lazy\): 1 JS file\(s\), .*Scene-c3\.js \(budget 80\)/);
  // The separate budget is a real budget: a lazy chunk over it fails.
  const over = bb.run(lazy({ match: ["**/Scene-*.js"], largestChunkKb: 40, totalKb: 100 }));
  assert.equal(over.code, 1);
  assert.match(over.lines[1], /^error {3}dist\/assets \(lazy\)/);
});

test("lazyChunks fails closed: an incomplete budget, or a matched chunk that the HTML loads at once", () => {
  const cfg = (l) => ({ ".claude/ideal-agentic-env.json": { web: { budget: { lazyChunks: l } } } });
  for (const l of [{ match: ["Scene-*.js"] }, { match: [], largestChunkKb: 80, totalKb: 100 }, { match: ["x.js", 3], largestChunkKb: 80, totalKb: 100 }, true]) {
    const r = bb.run(project({ "dist/assets/a.js": chunk(1), ...cfg(l) }));
    assert.equal(r.code, 1, JSON.stringify(l));
    assert.match(r.lines[0], /web\.budget\.lazyChunks needs/);
  }
  // Matching the entry chunk does not move it out of the main budget.
  const eager = bb.run(project({
    "dist/index.html": '<script type="module" src="/assets/index-a1.js"></script>',
    "dist/assets/index-a1.js": chunk(5),
    ...cfg({ match: ["index-*.js"], largestChunkKb: 80, totalKb: 100 }),
  }));
  assert.equal(eager.code, 1);
  assert.match(eager.lines.join("\n"), /dist\/assets\/index-a1\.js: matches web\.budget\.lazyChunks but an HTML page of the build loads it at once/);
  // Next.js: prerendered pages live under .next/server.
  const next = bb.run(project({
    "apps/web/.next/server/app/index.html": '<script src="/_next/static/chunks/scene-9.js" async=""></script>',
    "apps/web/.next/static/chunks/scene-9.js": chunk(5),
    "apps/web/.next/static/chunks/lazy-scene-7.js": chunk(5),
    ...cfg({ match: ["*scene-*.js"], largestChunkKb: 80, totalKb: 100 }),
  }));
  assert.equal(next.code, 1);
  assert.match(next.lines.join("\n"), /chunks\/scene-9\.js: matches/);
  assert.ok(!/lazy-scene-7\.js: matches/.test(next.lines.join("\n")));
});

test("vue and nuxt profiles: rules for the Vue and Nuxt packages, and a hint when the TS plugin is missing", () => {
  const root = project({
    "package.json": { name: "mono", workspaces: ["apps/*"], devDependencies: { prettier: "3.6.2" } },
    "apps/spa/package.json": { name: "spa", dependencies: { vue: "3.5.45", "vue-router": "4" }, devDependencies: { "vue-tsc": "3.3.14" } },
    "apps/site/package.json": { name: "site", dependencies: { nuxt: "4.6.4", vue: "3.5.45" } },
    ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, format: [] },
  });
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, root);
  assert.deepEqual(plan.profiles, ["web (apps/site, apps/spa)", "vue (apps/site, apps/spa)", "nuxt (apps/site)", "npm"]);
  const vue = plan.actions.find((a) => a.rel === ".claude/rules/stack-web/vue.md").content;
  assert.match(vue, /- "apps\/spa\/\*\*\/\*\.vue"/);
  const nuxt = plan.actions.find((a) => a.rel === ".claude/rules/stack-web/nuxt.md").content;
  assert.ok(!/apps\/spa/.test(nuxt));
  assert.ok(plan.notes.some((n) => /@vue\/typescript-plugin/.test(n) && /--before=\d{4}-\d{2}-\d{2} /.test(n)));
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.match(cfg.format[0].glob, /vue\}$/);
});

test("a TypeScript 7 declaration gets a note with the cooldown-safe command to move to 6.0; 6.0 gets none", () => {
  const app = (typescript) => project({ "package.json": { name: "app", dependencies: { react: "19.2.0" }, devDependencies: { vite: "8.0.0", typescript } } });
  const notes = (ts) => buildStackPlan(PLUGIN_ROOT, plugin, contract, app(ts)).notes.filter((n) => /typescript is declared as 7\.x/.test(n));
  const [note] = notes("~7.0.2");
  assert.ok(note, "create-vite's TypeScript 7 is noted");
  assert.match(note, /npm install -D typescript@~6\.0 --before=\d{4}-\d{2}-\d{2} /, "the date placeholder is filled in");
  assert.doesNotMatch(note, /\{\{/);
  assert.deepEqual(notes("~6.0.3"), []);
  assert.deepEqual(notes("latest"), [], "a spec without a major says nothing");
});

test("Playwright without a test:e2e script gets a note; with the script, verify --full runs it", () => {
  const app = (scripts) =>
    project({
      "package.json": { name: "app", scripts, dependencies: { react: "19.2.0", vite: "8.0.0" }, devDependencies: { "@playwright/test": "1.65.1" } },
      "package-lock.json": "{}",
      ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, format: [] },
    });
  const missing = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ build: "vite build" }));
  assert.ok(missing.notes.some((n) => /no "test:e2e" script, so verify --full and CI never run the Playwright specs/.test(n)));
  const full = (plan) => JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content).verify.full.map((s) => s.name);
  assert.ok(!full(missing).includes("test:e2e"));
  const wired = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ build: "vite build", "test:e2e": "playwright test" }));
  assert.ok(!wired.notes.some((n) => /test:e2e/.test(n)));
  assert.ok(full(wired).includes("test:e2e"));
  const noPlaywright = project({ "package.json": { name: "app", dependencies: { react: "19.2.0" } }, "package-lock.json": "{}" });
  assert.ok(!buildStackPlan(PLUGIN_ROOT, plugin, contract, noPlaywright).notes.some((n) => /test:e2e/.test(n)));
});

// ---------- web-vitals (scripts/web-vitals-check.mjs runs it in a real browser) ----------

const vitalsScript = buildStackPlan(PLUGIN_ROOT, plugin, contract, monorepo()).actions.find((a) => a.rel === ".github/scripts/web-vitals.mjs");
const VITALS = join(mkdtempSync(join(tmpdir(), "iae-vitals-")), "web-vitals.mjs");
writeFileSync(VITALS, vitalsScript.content);
const wv = await import(pathToFileURL(VITALS).href);
const vitals = (value) => project({ ".claude/ideal-agentic-env.json": { web: { vitals: value } } });

test("web-vitals is a verify step only with Playwright and a build; a note says how to configure it", () => {
  const app = (extra = {}) => project({ "package.json": { name: "a", scripts: { build: "vite build" }, dependencies: { react: "19.2.0" }, devDependencies: extra }, ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] } } });
  const steps = (plan) => JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content).verify.full.map((s) => s.name);
  const without = buildStackPlan(PLUGIN_ROOT, plugin, contract, app());
  assert.ok(!steps(without).includes("web-vitals"));
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ "@playwright/test": "1.65.2" }));
  assert.equal(steps(plan).at(-1), "web-vitals");
  assert.ok(plan.notes.some((n) => /NOTHING MEASURED/.test(n)));
});

test("web-vitals settings: defaults, and every mistake is an error instead of a silent pass", () => {
  assert.equal(wv.loadSettings(project({ "a.txt": "a" })), null);
  assert.deepEqual(wv.loadSettings(vitals({ pages: ["/", { path: "/loans", click: "button" }] })), { start: null, url: "http://127.0.0.1:3000", pages: [{ path: "/", click: [] }, { path: "/loans", click: ["button"] }], budget: wv.DEFAULT_BUDGET, runs: 3 });
  assert.equal(wv.loadSettings(vitals({ pages: ["/"], budget: { lcpMs: 3000 } })).budget.cls, 0.1);
  const pages = ["/"];
  for (const [value, re] of [
    [{}, /at least one path/],
    [{ pages: ["loans"] }, /starts with/],
    [{ pages: ["//example.com"] }, /starts with/],
    [{ pages: [{ path: "/", click: [""] }] }, /selector/],
    [{ pages, url: "https://example.com" }, /on this machine/],
    [{ pages, url: "http://example.com" }, /on this machine/],
    [{ pages, budget: { lcp: 1 } }, /unknown/],
    [{ pages, budget: { cls: -1 } }, /positive/],
    [{ pages, runs: 0 }, /runs/],
  ])
    assert.match(wv.loadSettings(vitals(value)).error, re);
});

test("web-vitals judges the median, names what is over, and fails what was not measured", () => {
  const page = { path: "/", click: [] };
  const s = (lcpMs, cls = 0, interactionMs = null) => ({ lcpMs, cls, interactionMs, lcpElement: "<h1>", clsElement: "<div>" });
  assert.deepEqual(wv.judge(page, [s(9000), s(1000), s(1200)], wv.DEFAULT_BUDGET).problems, [], "one slow run does not fail the page");
  assert.match(wv.judge(page, [s(3000), s(2900), s(1200)], wv.DEFAULT_BUDGET).problems[0], /LCP 2900 ms is over 2500 ms \(<h1>\)/);
  assert.match(wv.judge(page, [s(1000, 0.2)], wv.DEFAULT_BUDGET).problems[0], /CLS 0\.200 .*<div> moved/);
  assert.match(wv.judge(page, [s(null)], wv.DEFAULT_BUDGET).problems[0], /not reported/);
  const click = { path: "/", click: ["button"] };
  assert.match(wv.judge(click, [s(1000, 0, 300)], wv.DEFAULT_BUDGET).problems[0], /300 ms, over 200 ms/);
  assert.match(wv.judge(click, [s(1000)], wv.DEFAULT_BUDGET).problems[0], /not measured/);
  assert.equal(wv.median([4, 1, 3, 2]), 2.5);
});

test("web-vitals without settings passes loudly; configured without Playwright it fails", async () => {
  const none = await wv.run(project({ "a.txt": "a" }));
  assert.deepEqual([none.code, /NOTHING MEASURED/.test(none.lines[0])], [0, true]);
  const missing = await wv.run(vitals({ pages: ["/"] }));
  assert.deepEqual([missing.code, /Playwright is not installed/.test(missing.lines[0])], [1, true]);
});
