// The fix plan and work items (U5): a "do" decision opens a work item in work-github's schema, proven by building the
// request without calling GitHub; existing items are matched by fingerprint; the plan document's phases; local PBIs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const { encodePng, decodePng } = await load("core/png.mjs");
const { nodeCropper } = await load("core/crop.mjs");
const { runAudit } = await load("core/run.mjs");
const { resolveConfig } = await load("core/config.mjs");
const plan = await load("core/plan.mjs");
const { main } = await load("cli.mjs");

// work-github's own PBI template: the file its pbi.mjs writes, which fill-pbi must keep working with.
const PBI_TEMPLATE = join(dirname(fileURLToPath(import.meta.url)), "..", "..", "..", "..", "work-github", "skills", "write-issue", "templates", "pbi.md.tmpl");

const SNAP = {
  viewport: { w: 400, h: 300, dpr: 1 },
  nodes: [
    { path: "body", id: 0, parent: -1, tag: "body", bounds: { x: 0, y: 0, w: 400, h: 300 } },
    { path: '[data-testid="price-note"]', id: 1, parent: 0, text: "Prices include VAT", bounds: { x: 20, y: 20, w: 120, h: 20 }, metrics: { scrollW: 120, clientW: 120, scrollH: 60, clientH: 20 } },
    { path: 'role=button[name="Go"]', id: 2, parent: 0, tag: "button", role: "button", name: "Go", text: "Go", interactive: true, bounds: { x: 20, y: 80, w: 16, h: 16 } },
    { path: 'role=button[name="Cancel"]', id: 3, parent: 0, tag: "button", role: "button", name: "Cancel", text: "Cancel", interactive: true, bounds: { x: 38, y: 74, w: 100, h: 28 } },
  ],
};
const img = (w, h) => {
  const data = Buffer.alloc(w * h * 4);
  for (let i = 0; i < w * h; i++) data.set([(i * 7) % 256, (i * 31) % 256, 120, 255], i * 4);
  return encodePng({ w, h, data });
};
function driver(root) {
  let screen;
  let combo;
  return {
    async open(_t, c) {
      combo = c;
    },
    async navigate(s) {
      screen = s;
    },
    async settle() {},
    async applyState() {},
    async snapshot() {
      const base = `ui-audit/out/shots/${screen.key}--${combo.id}`;
      mkdirSync(join(root, "ui-audit/out/shots"), { recursive: true });
      writeFileSync(join(root, `${base}-full.png`), img(400, 300));
      writeFileSync(join(root, `${base}-first.png`), img(400, 300));
      return { ...structuredClone(SNAP), screenshot: { full: `${base}-full.png`, firstScreen: `${base}-first.png` } };
    },
    async runA11yEngine() {
      return [];
    },
    async close() {},
  };
}
async function audited(extra = {}, { source = "github" } = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-ui-audit-plan-"));
  const raw = { app: { name: "shop" }, targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "400x300", theme: ["light"] }] }, screens: [{ key: "orders", route: "/o" }, { key: "account", route: "/a" }], ...extra };
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  mkdirSync(join(root, ".claude"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify(raw, null, 2));
  if (source) writeFileSync(join(root, ".claude/ideal-agentic-env.json"), JSON.stringify({ work: { source } }));
  const { config, missing } = resolveConfig(raw, {});
  const { results } = await runAudit({ root, config, missing, driver: driver(root), now: "2026-01-15", generatedAt: "2026-01-15T10:00:00.000Z" });
  return { root, config, results };
}
const io = (lines) => ({ out: (l) => lines.push(l), err: (l) => lines.push(l), cropper: nodeCropper() });
const at = "2026-01-16T09:00:00.000Z";
function decide(root, entries) {
  writeFileSync(join(root, "ui-audit/decisions.json"), JSON.stringify({ schemaVersion: "1", decisions: Object.fromEntries(entries.map(([fp, d]) => [fp, { at, ...d }])) }));
}
const find = (results, rule, screen) => results.findings.find((f) => f.rule === rule && f.screens.includes(screen));
const items = (root) => JSON.parse(readFileSync(join(root, "ui-audit/out/plan/items.json"), "utf8"));

test('acceptance: a "do" decision opens a work item (gh issue create built in work-github\'s schema, GitHub not called)', async () => {
  const { root, results } = await audited();
  const spill = find(results, "text-spill", "orders");
  const small = find(results, "small-target", "orders");
  decide(root, [[spill.fingerprint, { value: "do", by: "design review", note: "before the release" }], [small.fingerprint, { value: "later" }]]);
  const lines = [];
  assert.equal(await main(["plan", "--root", root, "--date", "2026-01-16"], io(lines)), 0, lines.join("\n"));
  const m = items(root);
  assert.equal(m.source, "github");
  assert.deepEqual(m.items.map((i) => i.fingerprint), [spill.fingerprint], "only the do decision becomes a work item");
  const [item] = m.items;
  const body = `ui-audit/out/plan/bodies/${spill.fingerprint}.md`;
  assert.deepEqual(item.request, { command: "gh", args: ["issue", "create", "--title", "bug: text overflows its box on orders", "--body-file", body, "--label", "type:bug", "--label", "status:needs-triage"] });
  assert.equal(item.priority, "p1");
  assert.equal(item.phase, "bugs");
  const text = readFileSync(join(root, ...body.split("/")), "utf8");
  for (const h of ["Type", "Context", "Acceptance criteria", "Out of scope", "Risks", "Test plan", "Compliance impact"]) assert.match(text, new RegExp(`^### ${h}$`, "m")); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- constant headings of work-github's schema
  assert.match(text, new RegExp(`ui-audit fingerprint: \`${spill.fingerprint}\``)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- a hex fingerprint
  assert.match(text, new RegExp(`- \\[ \\] \`node \\.github/scripts/ui-audit/cli\\.mjs run --screens orders\` no longer reports fingerprint \`${spill.fingerprint}\``)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- a hex fingerprint
  assert.match(text, /- \[ \] The full text is visible at every audited size/);
  assert.match(text, /Decision: do \(design review\): before the release/);
  // The evidence image: a crop checked against the screenshot, stored next to the plan.
  const png = join(root, "docs", "plans", "ui-audit-2026-01-16", `${spill.fingerprint}.png`);
  assert.ok(existsSync(png));
  const crop = decodePng(readFileSync(png));
  assert.deepEqual([crop.w, crop.h], [152, 52], "the box (120×20) padded by 16 px");
  assert.match(text, new RegExp(`\`docs/plans/ui-audit-2026-01-16/${spill.fingerprint}\\.png\` in the repository`)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- a hex fingerprint
  // The plan document: four phases, the item in phase 1, the later decision listed apart.
  const doc = readFileSync(join(root, "docs", "plans", "ui-audit-2026-01-16.md"), "utf8");
  for (const h of ["## Phase 1: bug fixes", "## Phase 2: design foundation", "## Phase 3: screen by screen", "## Phase 4: closing check", "## Not in this plan"]) assert.ok(doc.includes(h), h);
  assert.match(doc, new RegExp(`\\| ${spill.id} \\| high \\| orders \\| bug: text overflows its box on orders \\| \\[image\\]\\(ui-audit-2026-01-16/${spill.fingerprint}\\.png\\) \\| to create \\|`)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- ids and a hex fingerprint
  assert.match(doc, new RegExp(`Later: ${small.id} Touch target too small`)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- a short finding id
});

test("no duplicates: a finding whose fingerprint is already in an issue gets no second one", async () => {
  const { root, results } = await audited();
  const spill = find(results, "text-spill", "orders");
  const other = find(results, "text-spill", "account");
  decide(root, [[spill.fingerprint, { value: "do" }], [other.fingerprint, { value: "do" }]]);
  writeFileSync(join(root, "issues.json"), JSON.stringify([{ number: 42, url: "https://github.com/acme/shop/issues/42", title: "bug: …", state: "CLOSED", body: `### Context\n\n- ui-audit fingerprint: \`${spill.fingerprint}\`\n` }]));
  const lines = [];
  assert.equal(await main(["plan", "--root", root, "--date", "2026-01-16", "--existing", "issues.json"], io(lines)), 0, lines.join("\n"));
  const m = items(root);
  const known = m.items.find((i) => i.fingerprint === spill.fingerprint);
  assert.deepEqual(known.existing, { ref: "https://github.com/acme/shop/issues/42", kind: "issue", state: "CLOSED" });
  assert.equal(known.request, undefined, "no request for an existing item");
  assert.ok(!existsSync(join(root, "ui-audit", "out", "plan", "bodies", `${spill.fingerprint}.md`)));
  assert.ok(m.items.find((i) => i.fingerprint === other.fingerprint).request, "the other one is still created");
  assert.match(lines.join("\n"), /1 work item\(s\) to create \(github\), 1 already exist/);
  assert.match(readFileSync(join(root, "docs", "plans", "ui-audit-2026-01-16.md"), "utf8"), /\| https:\/\/github\.com\/acme\/shop\/issues\/42 \|/);
});

test("local PBIs: work-github creates the file, fill-pbi writes the sections, and the next plan finds it", async () => {
  const { root, results } = await audited({}, { source: "pbi" });
  const spill = find(results, "text-spill", "orders");
  decide(root, [[spill.fingerprint, { value: "do" }]]);
  const lines = [];
  assert.equal(await main(["plan", "--root", root, "--date", "2026-01-16"], io(lines)), 0, lines.join("\n"));
  const [item] = items(root).items;
  assert.equal(item.request.command, "node");
  assert.deepEqual(item.request.args.slice(1), ["new", "--title", "bug: text overflows its box on orders", "--type", "bug", "--priority", "p1"]);
  assert.deepEqual(item.request.then.slice(-2), ["<the printed PBI path>", spill.fingerprint]);
  // What work-github's pbi.mjs new writes, from its own template.
  const pbi = readFileSync(PBI_TEMPLATE, "utf8").replace(/\{\{ID\}\}/g, "PBI-0001").replace(/\{\{TITLE\}\}/g, item.title).replace(/\{\{TYPE\}\}/g, "bug").replace(/\{\{PRIORITY\}\}/g, "p1");
  mkdirSync(join(root, "docs", "pbi"), { recursive: true });
  const file = join(root, "docs", "pbi", "PBI-0001-bug-text-overflows-its-box-on-orders.md");
  writeFileSync(file, pbi);
  assert.equal(await main(["plan", "fill-pbi", "docs/pbi/PBI-0001-bug-text-overflows-its-box-on-orders.md", spill.fingerprint, "--root", root], io(lines)), 0, lines.join("\n"));
  const filled = readFileSync(file, "utf8");
  assert.match(filled, /^# PBI-0001: bug: text overflows its box on orders$/m);
  assert.match(filled, /^- \*\*Status:\*\* proposed$/m, "work-github's header list stays");
  for (const h of ["Context", "Acceptance criteria", "Out of scope", "Risks", "Test plan", "Compliance impact"]) assert.match(filled, new RegExp(`^## ${h}$`, "m")); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- constant headings
  assert.doesNotMatch(filled, /<!-- fill:/, "no template placeholder is left");
  assert.equal(await main(["plan", "--root", root, "--date", "2026-01-16"], io(lines)), 0);
  assert.deepEqual(items(root).items[0].existing, { ref: "PBI-0001", kind: "pbi", path: "docs/pbi/PBI-0001-bug-text-overflows-its-box-on-orders.md" });
  // A PBI holding another finding is not overwritten.
  assert.throws(() => plan.fillPbi(filled, "fedcba9876543210", "## Context\n"), /already holds another ui-audit finding/);
});

test("without work-github the plan says what is missing and creates nothing", async () => {
  const { root, results } = await audited({}, { source: null });
  decide(root, [[find(results, "text-spill", "orders").fingerprint, { value: "do" }]]);
  const lines = [];
  assert.equal(await main(["plan", "--root", root], io(lines)), 2);
  assert.match(lines.join("\n"), /work-github is not set up in this project.*\/work-github:setup/);
  assert.ok(!existsSync(join(root, "ui-audit", "out", "plan")));
  assert.ok(!existsSync(join(root, "docs", "plans")));
});

test("screens kept from the AI get no image in a work item; a plan the project wrote is never overwritten", async () => {
  const { root, config, results } = await audited({ safety: { aiExcludeScreens: ["account"] } });
  const fp = find(results, "text-spill", "account").fingerprint;
  decide(root, [[fp, { value: "do" }]]);
  const lines = [];
  assert.equal(await main(["plan", "--root", root, "--date", "2026-01-16", "--evidence-url", "https://github.com/acme/shop/raw/main/docs/plans/ui-audit-2026-01-16"], io(lines)), 0, lines.join("\n"));
  const [item] = items(root).items;
  assert.equal(item.evidence, null);
  assert.match(readFileSync(join(root, ...item.body.split("/")), "utf8"), /Evidence: kept back: the screen is in safety\.aiExcludeScreens/);
  writeFileSync(join(root, "docs", "plans", "ui-audit-2026-01-17.md"), "# Our own plan\n");
  assert.equal(await main(["plan", "--root", root, "--date", "2026-01-17"], io(lines)), 2);
  assert.match(lines.join("\n"), /was not written by ui-audit plan/);
  assert.equal(readFileSync(join(root, "docs", "plans", "ui-audit-2026-01-17.md"), "utf8"), "# Our own plan\n");
  // An evidence URL embeds the image for a screen that may be shown.
  const spill = find(results, "text-spill", "orders");
  const p = plan.buildPlan({ results, decisions: { [spill.fingerprint]: { value: "do", at } }, evidenceDir: "docs/plans/x", evidenceUrl: "https://github.com/acme/shop/raw/main/docs/plans/x/", kept: new Set(config.safety.aiExcludeScreens) });
  assert.match(p.items[0].sections.Context, new RegExp(`!\\[${spill.id} evidence\\]\\(https://github\\.com/acme/shop/raw/main/docs/plans/x/${spill.fingerprint}\\.png\\)`)); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- ids and a hex fingerprint
});

test("phases: bugs first, shared fixes in the foundation, the rest by screen; types and priorities", () => {
  const f = (o) => ({ rule: "x", class: "bug", gate: "error", source: "rule", screens: ["a"], severity: "high", ...o });
  assert.equal(plan.phaseOf(f({ rule: "text-spill" })), "bugs");
  assert.equal(plan.phaseOf(f({ rule: "small-target", class: "a11y" })), "foundation");
  assert.equal(plan.phaseOf(f({ rule: "pseudo-loc", class: "content" })), "foundation", "flexible boxes are a component fix");
  assert.equal(plan.phaseOf(f({ rule: "axe/button-name", class: "a11y", screens: ["a", "b"] })), "foundation");
  assert.equal(plan.phaseOf(f({ rule: "axe/button-name", class: "a11y" })), "bugs");
  assert.equal(plan.phaseOf(f({ rule: "ai", class: "visual", gate: "warning", source: "ai" })), "screens");
  assert.equal(plan.typeOf(f({ class: "visual", source: "ai" })), "feature");
  assert.equal(plan.typeOf(f({ class: "visual", source: "rule" })), "bug");
  const ai = plan.acceptance(f({ source: "ai", title: "Weak hierarchy", recommendation: "Make the total stand out.", fingerprint: "0123456789abcdef", instances: [] }));
  assert.match(ai[0], /\/ui-audit:review` of a no longer raises "Weak hierarchy"/);
});
