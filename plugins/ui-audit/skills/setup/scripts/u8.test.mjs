// U8 without a browser: the custom rule API (loading, ids, containment, fixtures, a throwing rule), visual regression
// in Node (PNG diff, regions, baseline images), design tokens from files, component-drift across screens, the states
// edge cases, the closing comparison and the SARIF export. The browser parts run in browser-fixtures.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { engineDir, load } from "./engine.mjs";

const { runAudit, EXIT, updateBaseline } = await load("core/run.mjs");
const { resolveConfig, ConfigError } = await load("core/config.mjs");
const { loadCustomRules, testCustomRules } = await load("core/custom-rules.mjs");
const { defineRule, RuleError } = await load("rules/api.mjs");
const { compareImages, visualOf, updateBaselineImages, baselineImageName } = await load("core/visual.mjs");
const { decodePng, encodePng } = await load("core/png.mjs");
const { tokenValues, loadFileTokens, mergeTokens, findFiles } = await load("core/tokens.mjs");
const { toSarif, checkSarif, screenLines } = await load("core/sarif.mjs");
const { auditRecord, compareAudits, compareMarkdown } = await load("core/compare.mjs");
const { normalizeSnapshot } = await load("core/snapshot.mjs");
const { main } = await load("cli.mjs");

const API = pathToFileURL(join(engineDir(), "rules", "api.mjs")).href;
const put = (root, rel, content) => {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
};
const project = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-u8-"));

// A team rule: placeholder text on screen is an error.
const LOREM = (body = "") => `import { defineRule } from ${JSON.stringify(API)};
export default defineRule({
  id: "acme/no-lorem",
  platforms: ["web", "mobile-web"],
  gate: "error",
  class: "content",
  title: "Placeholder text on screen",
  recommendation: "Replace the placeholder with real copy.",
  check(snap) {
    ${body}
    return snap.nodes.filter((n) => /lorem ipsum/i.test(n.text)).map((n) => ({ node: n, observation: \`"\${n.text}" is placeholder text.\` }));
  },
  fixtures: { bad: ["fixtures/no-lorem-bad.json"], good: ["fixtures/no-lorem-good.json"] },
});
`;
const node = (path, text, extra = {}) => ({ path, text, fullText: text, bounds: { x: 10, y: 10, w: 200, h: 20 }, ...extra });
const BAD = { description: "placeholder", snapshot: { nodes: [node("p", "Lorem ipsum dolor")] } };
const GOOD = { description: "real copy", snapshot: { nodes: [node("p", "Free delivery over 50 TL")] } };

function teamProject(rule = LOREM()) {
  const root = project();
  put(root, "ui-audit/rules/no-lorem.mjs", rule);
  put(root, "ui-audit/rules/fixtures/no-lorem-bad.json", JSON.stringify(BAD));
  put(root, "ui-audit/rules/fixtures/no-lorem-good.json", JSON.stringify(GOOD));
  return root;
}

/** A driver that plays Snapshots by screen key. */
function played(snaps, { shots = {} } = {}) {
  let screen = null;
  return {
    async open() {},
    async navigate(s) {
      screen = s;
    },
    async settle() {},
    async applyState() {},
    async snapshot() {
      return { ...snaps[screen.key], screenshot: { full: shots[screen.key] ?? "", firstScreen: "" } };
    },
    async runA11yEngine() {
      return [];
    },
    async close() {},
  };
}
const configWith = (screens, extra = {}) => resolveConfig({ targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "1280x800", theme: ["light"] }] }, screens, ...extra }, {});

// ---------- the custom rule API ----------

test("defineRule: a namespaced kebab-case id, known platforms, a gate, check and fixtures", () => {
  const ok = { id: "acme/no-lorem", platforms: ["web"], gate: "error", check: () => [], fixtures: { bad: ["b.json"], good: ["g.json"] } };
  assert.equal(defineRule(ok).id, "acme/no-lorem");
  assert.equal(defineRule(ok).custom, true);
  for (const [bad, why] of [
    [{ ...ok, id: "no-lorem" }, /namespace/],
    [{ ...ok, id: "Acme/NoLorem" }, /kebab-case/],
    [{ ...ok, id: "axe/my-check" }, /built-in/],
    [{ ...ok, id: "ui-audit/x" }, /built-in/],
    [{ ...ok, platforms: ["desktop"] }, /platforms/],
    [{ ...ok, gate: "fatal" }, /gate/],
    [{ ...ok, check: "nope" }, /check/],
    [{ ...ok, fixtures: { bad: ["b.json"] } }, /fixtures/],
  ]) assert.throws(() => defineRule(bad), (e) => e instanceof RuleError && why.test(e.message), JSON.stringify(bad.id));
  // A namespace equal to a built-in rule id is refused when the loader passes them.
  assert.throws(() => defineRule({ ...ok, id: "small-target/x" }, { builtIns: ["small-target"] }), /built-in/);
});

test("custom rules load from rules.custom inside the project, and their fixtures pass", async () => {
  const root = teamProject();
  const { config } = configWith([{ key: "home", route: "/" }], { rules: { custom: "ui-audit/rules" } });
  const rules = await loadCustomRules(root, config);
  assert.deepEqual(rules.map((r) => [r.id, r.file]), [["acme/no-lorem", "ui-audit/rules/no-lorem.mjs"]]);
  const res = testCustomRules(root, rules);
  assert.deepEqual(res.map((r) => [r.kind, r.ok]), [["bad", true], ["good", true]]);
  // A fixture that does not prove the rule fails.
  put(root, "ui-audit/rules/fixtures/no-lorem-bad.json", JSON.stringify(GOOD));
  assert.equal(testCustomRules(root, rules).find((r) => r.kind === "bad").ok, false);
});

test("custom rules never load from outside the project: .., an absolute path, a symbolic link out", async () => {
  const outside = teamProject();
  const root = project();
  const cfg = (custom) => configWith([{ key: "home", route: "/" }], { rules: { custom } }).config;
  await assert.rejects(loadCustomRules(root, cfg(join("..", outside.split(/[\\/]/).pop(), "ui-audit", "rules"))), (e) => e instanceof ConfigError && /outside the project/.test(e.message));
  await assert.rejects(loadCustomRules(root, cfg(join(outside, "ui-audit", "rules"))), /outside the project/);
  let linked = true;
  try {
    symlinkSync(join(outside, "ui-audit", "rules"), join(root, "rules-link"), "junction");
  } catch {
    linked = false; // no permission for links (Windows without developer mode)
  }
  if (linked) await assert.rejects(loadCustomRules(root, cfg("rules-link")), /outside the project/);
  await assert.rejects(loadCustomRules(root, cfg("missing/")), /not found/);
});

test("a duplicate id, a module without a rule and an invalid definition are config errors", async () => {
  const root = teamProject();
  put(root, "ui-audit/rules/again.mjs", LOREM());
  const { config } = configWith([{ key: "home", route: "/" }], { rules: { custom: "ui-audit/rules" } });
  await assert.rejects(loadCustomRules(root, config), /defined twice/);
  const r2 = teamProject();
  put(r2, "ui-audit/rules/empty.mjs", "export const x = 1;\n");
  await assert.rejects(loadCustomRules(r2, config), /exports no rule/);
  const r3 = teamProject(LOREM().replace('"acme/no-lorem"', '"lorem"'));
  await assert.rejects(loadCustomRules(r3, config), /namespace/);
});

test("a custom rule's finding fails the gate like a built-in one", async () => {
  const root = teamProject();
  const { config, missing } = configWith([{ key: "home", route: "/" }], { rules: { custom: "ui-audit/rules" } });
  const { results, exitCode } = await runAudit({ root, config, missing, driver: played({ home: { nodes: [node("[data-testid=\"promo\"]", "Lorem ipsum dolor")] } }), now: "2026-01-15", generatedAt: "t" });
  assert.equal(exitCode, EXIT.gate);
  const f = results.findings.find((x) => x.rule === "acme/no-lorem");
  assert.ok(f && f.gate === "error" && f.class === "content" && f.status === "new");
  assert.deepEqual(results.customRules, [{ id: "acme/no-lorem", file: "ui-audit/rules/no-lorem.mjs", gate: "error", fixtures: "pass" }]);
});

test("a custom rule that throws is an audit error, never silently ignored; a failing fixture keeps the rule out", async () => {
  const root = teamProject(LOREM('if (snap.screen === "home") throw new Error("boom");'));
  const { config, missing } = configWith([{ key: "home", route: "/" }], { rules: { custom: "ui-audit/rules" } });
  const { results, exitCode } = await runAudit({ root, config, missing, driver: played({ home: { nodes: [node("p", "Hello")] } }), now: "2026-01-15", generatedAt: "t" });
  assert.equal(exitCode, EXIT.error);
  assert.ok(results.errors.some((e) => e.kind === "rule" && e.rule === "acme/no-lorem" && /boom/.test(e.message)));
  const md = readFileSync(join(root, "ui-audit/out/findings.md"), "utf8");
  assert.match(md, /## Audit errors[\s\S]*boom/);

  const broken = teamProject();
  put(broken, "ui-audit/rules/fixtures/no-lorem-good.json", JSON.stringify(BAD));
  const r2 = await runAudit({ root: broken, config, missing, driver: played({ home: { nodes: [node("p", "Lorem ipsum")] } }), now: "2026-01-15", generatedAt: "t" });
  assert.equal(r2.exitCode, EXIT.error);
  assert.ok(r2.results.errors.some((e) => e.kind === "custom-rule" && /no-lorem-good\.json \(good\) failed/.test(e.message)));
  assert.ok(!r2.results.findings.some((f) => f.rule === "acme/no-lorem"), "a rule whose fixtures fail does not run");
});

test("a custom rule may not report under another rule's id", async () => {
  const root = teamProject(LOREM().replace("({ node: n, observation", '({ rule: "small-target", node: n, observation'));
  const { config, missing } = configWith([{ key: "home", route: "/" }], { rules: { custom: "ui-audit/rules" } });
  const { results } = await runAudit({ root, config, missing, driver: played({ home: { nodes: [node("p", "Hello")] } }), now: "2026-01-15", generatedAt: "t" });
  // Its own fixtures already fail, so it never runs; the error names the cause.
  assert.ok(results.errors.some((e) => /acme\/no-lorem or acme\/no-lorem\/<sub-rule>/.test(e.message)));
  assert.ok(!results.findings.some((f) => f.rule === "small-target"));
});

test("cli rules test and rules list", async () => {
  const root = teamProject();
  put(root, "ui-audit/config.json", JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }], rules: { custom: "ui-audit/rules" } }));
  const lines = [];
  assert.equal(await main(["rules", "test", "--root", root], { out: (l) => lines.push(l), err: (l) => lines.push(l) }), EXIT.ok);
  assert.match(lines.join("\n"), /ok {3}acme\/no-lorem bad[\s\S]*1 custom rule\(s\), 2 fixture\(s\), 0 failed/);
  lines.length = 0;
  assert.equal(await main(["rules", "list", "--root", root], { out: (l) => lines.push(l) }), EXIT.ok);
  assert.match(lines[0], /^acme\/no-lorem\terror\tweb,mobile-web\tui-audit\/rules\/no-lorem\.mjs$/);
});

// ---------- visual regression ----------

const image = (w, h, paint = () => [255, 255, 255, 255]) => {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set(paint(x, y), (y * w + x) * 4);
  return { w, h, data };
};

test("the pixel diff finds a changed block, says where, and ignores anti-aliasing and tiny noise", () => {
  const base = image(200, 120, (x, y) => (x >= 20 && x < 60 && y >= 20 && y < 40 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  assert.equal(compareImages(base, base).regions.length, 0);
  // The same text box moved by one pixel: an anti-aliasing shift, no region.
  const shifted = image(200, 120, (x, y) => (x >= 21 && x < 61 && y >= 20 && y < 40 ? [0, 0, 0, 255] : [255, 255, 255, 255]));
  assert.equal(compareImages(base, shifted).regions.length, 0);
  // A barely different white (under the threshold) is no change.
  assert.equal(compareImages(base, image(200, 120, (x, y) => (x >= 20 && x < 60 && y >= 20 && y < 40 ? [0, 0, 0, 255] : [252, 252, 252, 255]))).differing, 0);
  // A new red block at the bottom right is one region.
  const changed = image(200, 120, (x, y) => (x >= 20 && x < 60 && y >= 20 && y < 40 ? [0, 0, 0, 255] : x >= 140 && x < 180 && y >= 80 && y < 100 ? [220, 0, 0, 255] : [255, 255, 255, 255]));
  const cmp = compareImages(base, changed);
  assert.equal(cmp.regions.length, 1);
  const b = cmp.regions[0].box;
  assert.ok(b.x <= 140 && b.y <= 80 && b.x + b.w >= 180 && b.y + b.h >= 100, JSON.stringify(b));
  // A different height is reported as a size change.
  assert.equal(compareImages(base, image(200, 150)).sizeChanged, true);
});

test("visualOf compares with the baseline image, writes a diff image and names the elements; baseline update --images keeps the screenshots", async () => {
  const root = project();
  const { config, missing } = configWith([{ key: "home", route: "/" }]);
  const shot = (img) => {
    put(root, "ui-audit/out/shots/home.png", encodePng(img));
    return "ui-audit/out/shots/home.png";
  };
  const plain = image(100, 80);
  const snap = { nodes: [node('[data-testid="price"]', "120 TL", { bounds: { x: 50, y: 40, w: 40, h: 20 } })], viewport: { w: 100, h: 80, dpr: 1 } };
  // First run: no baseline image, no visual finding.
  const first = await runAudit({ root, config, missing, driver: played({ home: snap }, { shots: { home: shot(plain) } }), now: "2026-01-15", generatedAt: "t" });
  assert.ok(!first.results.findings.some((f) => f.rule === "visual-diff"));
  const b = updateBaseline({ root, config, images: true });
  assert.equal(b.images.written, 1);
  assert.ok(existsSync(join(root, "ui-audit/baseline-images", baselineImageName("home", "web-1280x800-light"))));
  assert.equal(b.firstAudit, "ui-audit/first-audit.json");
  // Second run: the price area changed.
  const changed = image(100, 80, (x, y) => (x >= 52 && x < 88 && y >= 42 && y < 58 ? [200, 0, 0, 255] : [255, 255, 255, 255]));
  const second = await runAudit({ root, config, missing, driver: played({ home: snap }, { shots: { home: shot(changed) } }), now: "2026-01-16", generatedAt: "t" });
  const f = second.results.findings.find((x) => x.rule === "visual-diff");
  assert.ok(f, "a visual-diff finding");
  assert.equal(f.gate, "warning");
  assert.match(f.observation, /around \[data-testid="price"\]/);
  assert.equal(f.evidence[0].image, "ui-audit/out/diff/home--web-1280x800-light.png");
  const diff = decodePng(readFileSync(join(root, f.evidence[0].image)));
  const k = (50 * 100 + 60) * 4;
  assert.deepEqual([...diff.data.subarray(k, k + 3)], [230, 30, 40], "changed pixels are red in the diff image");
  // visualOf alone: no baseline for another screen is null.
  assert.equal(visualOf({ root, config, snap: normalizeSnapshot({ screen: "other", screenshot: { full: "ui-audit/out/shots/home.png" } }) }), null);
  // A second baseline update does not replace the first audit.
  assert.equal(updateBaseline({ root, config }).firstAudit, null);
  assert.equal(updateBaselineImages({ root, config, results: second.results }).written, 1);
});

// ---------- tokens ----------

test("token values from CSS, SCSS, Tailwind @theme, W3C JSON and TS modules", () => {
  const css = tokenValues(":root { --color-accent: #0055ff; --c2: #fff; --c3: rgba(0, 0, 0, 0.5); --space-2: 0.5rem; --radius: 6px; }\n@theme { --color-brand: #12345678; }");
  assert.deepEqual(css.colors.sort(), ["0,0,0,50", "0,85,255,100", "18,52,86,47", "255,255,255,100"].sort());
  assert.deepEqual(css.lengths.sort((a, b) => a - b), [6, 8]);
  const json = tokenValues(JSON.stringify({ color: { bg: { $type: "color", $value: "#101010" } }, space: { 4: { $type: "dimension", $value: { value: 16, unit: "px" } }, 1: { $type: "dimension", $value: 4 } } }));
  assert.deepEqual(json.colors, ["16,16,16,100"]);
  assert.deepEqual(json.lengths.sort((a, b) => a - b), [4, 16]);
  assert.deepEqual(tokenValues('export const space = { sm: "4px", md: "1rem" }; const id = "abc1px2";').lengths.sort((a, b) => a - b), [4, 16]);
  assert.equal(mergeTokens(null, { colors: [], lengths: [] }), null);
});

test("token files: rules.tokens, else design.tokenFiles, else the design plugin's defaults; dependencies are skipped", () => {
  const root = project();
  put(root, "src/styles/tokens.css", ":root { --a: #0055ff; --s: 8px; }");
  put(root, "node_modules/x/tokens.css", ":root { --b: #ff0000; }");
  put(root, "brand/palette.css", ":root { --p: #00ff00; }");
  assert.deepEqual(findFiles(root, ["**/tokens.{css,json}"]), ["src/styles/tokens.css"]);
  const base = { rules: {} };
  assert.deepEqual(loadFileTokens(root, base).files, ["src/styles/tokens.css"]);
  put(root, ".claude/ideal-agentic-env.json", JSON.stringify({ design: { tokenFiles: ["brand/*.css"] } }));
  const d = loadFileTokens(root, base);
  assert.equal(d.from, "design.tokenFiles");
  assert.deepEqual(d.colors, ["0,255,0,100"]);
  assert.deepEqual(loadFileTokens(root, { rules: { tokens: ["src/**/*.css"] } }).files, ["src/styles/tokens.css"]);
});

test("off-token in a run: the page's tokens and the files' are merged; a literal off the scale is reported", async () => {
  const root = project();
  put(root, "src/tokens.css", ":root { --space: 13px; }");
  const { config, missing } = configWith([{ key: "home", route: "/" }]);
  const nodes = [{ ...node("[data-testid=\"promo\"]", "Sale"), style: { color: "rgb(255, 0, 170)", padding: "13px" } }];
  const { results } = await runAudit({ root, config, missing, driver: played({ home: { nodes, pageTokens: { colors: ["rgb(26, 26, 26)"], lengths: [8], count: 2 } } }), now: "2026-01-15", generatedAt: "t" });
  const hits = results.findings.filter((f) => f.rule === "off-token");
  assert.deepEqual(hits.map((f) => f.instances[0].measured.property), ["color"], "13px is a token from the file; the pink is not");
  const snap = JSON.parse(readFileSync(join(root, "ui-audit/out/snapshots/home--web-1280x800-light.json"), "utf8"));
  assert.ok(snap.tokens.sources.includes("src/tokens.css") && !("pageTokens" in snap));
});

// ---------- component-drift across screens, states with edge cases ----------

test("component-drift compares each screen with the others of the same combination", async () => {
  const button = (name, h) => ({ path: `role=button[name="${name}"]`, tag: "button", role: "button", interactive: true, text: name, bounds: { x: 0, y: 0, w: 120, h }, style: { background: "rgb(0, 85, 255)", lineHeight: 20, radius: "8px" } });
  const snaps = { a: { nodes: [button("Save", 44), button("Next", 44)] }, b: { nodes: [button("Pay", 44)] }, c: { nodes: [button("Apply", 32)] } };
  const { config, missing } = configWith(["a", "b", "c"].map((key) => ({ key, route: `/${key}` })));
  const { results } = await runAudit({ root: project(), config, missing, driver: played(snaps), now: "2026-01-15", generatedAt: "t" });
  const drift = results.findings.filter((f) => f.rule === "component-drift");
  assert.deepEqual(drift.map((f) => [f.screens[0], f.instances[0].path]), [["c", 'role=button[name="Apply"]']]);
});

test("states: an empty-list edge case that drops content without a message is reported against the normal page", async () => {
  const root = project();
  const { config, missing } = configWith([{ key: "orders", route: "/orders" }]);
  let combo = null;
  const driver = {
    ...played({}),
    async open(_t, c) {
      combo = c;
    },
    async snapshot() {
      const texts = combo.edge ? ["Orders"] : ["Orders", "Blue shirt", "Red scarf"];
      return { nodes: texts.map((t, i) => node(`p${i}`, t)), screenshot: { full: "", firstScreen: "" } };
    },
  };
  const { results } = await runAudit({ root, config, missing, driver, mode: "replay", edges: ["empty-list"], now: "2026-01-15", generatedAt: "t" });
  const f = results.findings.find((x) => x.rule === "states/empty");
  assert.ok(f && f.combos[0] === "web-1280x800-light+empty-list", JSON.stringify(results.findings.map((x) => x.rule)));
});

// ---------- the closing comparison ----------

const finding = (fp, rule, screen, extra = {}) => ({ fingerprint: fp, rule, class: "bug", severity: "high", gate: "error", source: "rule", status: "open", screens: [screen], combos: ["web-1280x800-light"], confidence: 1, instances: [{ path: "x", bounds: null }], title: rule, observation: "o", recommendation: "r", references: [], evidence: [], id: "B1", ...extra });

test("compare: the first audit against now, with counts and measurable goals", () => {
  const first = auditRecord({ generatedAt: "2026-01-01", combos: ["c"], findings: [finding("a", "text-spill", "home"), finding("b", "small-target", "home"), finding("c", "visual-diff", "home", { status: "suppressed" })], metrics: { home: { c: { pageScreens: 6.2, primaryInFirstScreen: false } } }, inventory: { home: { c: { fontSizes: [12, 14, 16, 18, 22], colors: ["a", "b", "c"], radii: ["2px", "4px"], paddings: [] } } } });
  const now = auditRecord({ generatedAt: "2026-03-01", combos: ["c"], findings: [finding("b", "small-target", "home")], metrics: { home: { c: { pageScreens: 3.1, primaryInFirstScreen: true } } }, inventory: { home: { c: { fontSizes: [14, 16, 20], colors: ["a", "b"], radii: ["4px"], paddings: [] } } } });
  assert.equal(first.findings.total, 2, "suppressed findings are not counted");
  const c = compareAudits(first, now);
  assert.equal(c.fixed, 1);
  assert.equal(c.added, 0);
  const md = compareMarkdown(c);
  assert.match(md, /Findings: 2 → 1 \(-1\)/);
  assert.match(md, /\| home \| 6\.2 → 3\.1 \| no → yes \| 5 → 3 \| 3 → 2 \| 2 → 1 \|/);
});

// ---------- SARIF ----------

test("SARIF 2.1.0: rules, levels, a location on the screen's config line, fingerprints as partialFingerprints", () => {
  const text = '{\n  "screens": [\n    { "key": "home", "route": "/" },\n    { "key": "cart", "route": "/cart" }\n  ]\n}\n';
  assert.deepEqual(screenLines(text).byKey.cart.line, 4);
  const results = { generatedAt: "t", platform: "web", summary: { gate: "fail", mode: "replay" }, findings: [finding("aaaa", "text-spill", "cart"), finding("bbbb", "line-length", "home", { gate: "warning", confidence: 0.8 }), finding("cccc", "x", "home", { source: "ai", gate: "warning" }), finding("dddd", "y", "home", { status: "suppressed", suppression: { reason: "by design" } })] };
  const log = toSarif(results, { configText: text, version: "0.8.0" });
  assert.deepEqual(checkSarif(log), []);
  assert.equal(log.version, "2.1.0");
  const run = log.runs[0];
  assert.equal(run.tool.driver.semanticVersion, "0.8.0");
  assert.deepEqual(run.tool.driver.rules.map((r) => [r.id, r.defaultConfiguration.level]), [["text-spill", "error"], ["line-length", "warning"]]);
  const r0 = run.results[0];
  assert.equal(r0.locations[0].physicalLocation.artifactLocation.uri, "ui-audit/config.json");
  assert.equal(r0.locations[0].physicalLocation.region.startLine, 4);
  assert.deepEqual(r0.partialFingerprints, { primaryLocationLineHash: "aaaa:1", "uiAudit/v1": "aaaa" });
  assert.equal(run.results.length, 2, "AI and suppressed findings are left out by default");
  const all = toSarif(results, { configText: text, all: true });
  assert.equal(all.runs[0].results.find((r) => r.partialFingerprints["uiAudit/v1"] === "dddd").suppressions[0].kind, "external");
  // The checker catches what GitHub rejects.
  const broken = structuredClone(log);
  delete broken.runs[0].results[0].locations;
  assert.ok(checkSarif(broken).some((p) => /location/.test(p)));
});

test("cli sarif and compare write their files", async () => {
  const root = project();
  put(root, "ui-audit/config.json", JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }] }, null, 2));
  const results = { generatedAt: "t", platform: "web", combos: ["c"], summary: { gate: "pass" }, findings: [finding("aaaa", "text-spill", "home")], resolved: [], metrics: {}, inventory: {} };
  put(root, "ui-audit/out/results.json", JSON.stringify(results));
  const lines = [];
  assert.equal(await main(["sarif", "--root", root], { out: (l) => lines.push(l), err: (l) => lines.push(l) }), EXIT.ok);
  const log = JSON.parse(readFileSync(join(root, "ui-audit/out/results.sarif"), "utf8"));
  assert.equal(log.runs[0].results[0].locations[0].physicalLocation.region.startLine, 9);
  assert.match(log.runs[0].tool.driver.semanticVersion, /^\d+\.\d+\.\d+/);
  assert.equal(await main(["compare", "--root", root], { out: (l) => lines.push(l), err: (l) => lines.push(l) }), EXIT.error, "no first audit yet");
  put(root, "ui-audit/first-audit.json", JSON.stringify(auditRecord({ ...results, findings: [] })));
  assert.equal(await main(["compare", "--root", root], { out: (l) => lines.push(l), err: (l) => lines.push(l) }), EXIT.ok);
  assert.match(readFileSync(join(root, "ui-audit/out/compare.md"), "utf8"), /Findings: 0 → 1 \(\+1\)/);
});
