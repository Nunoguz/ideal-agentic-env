// The token-lint script design:setup installs, rendered as setup renders it, and design's contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
}
const GIT_ID = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
function git(cwd, ...args) {
  const r = spawnSync("git", [...GIT_ID, ...args], { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-token-"));
  git(root, "init", "-q", "-b", "main");
  for (const [rel, content] of Object.entries(files)) put(root, rel, content);
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "base");
  git(root, "switch", "-q", "-c", "feat/ui");
  return root;
}

const uiProject = mkdtempSync(join(tmpdir(), "iae-design-"));
put(uiProject, "package.json", { dependencies: { next: "16.0.0", react: "19.2.0" } });
put(uiProject, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] } });
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, uiProject);
const LINT = join(mkdtempSync(join(tmpdir(), "iae-token-lint-")), "token-lint.mjs");
writeFileSync(LINT, plan.actions.find((a) => a.rel === ".github/scripts/token-lint.mjs").content);
const tl = await import(pathToFileURL(LINT).href);
const LOCAL = { GITHUB_ACTIONS: "", GITHUB_BASE_REF: "" };

test("design setup adds the ui rule, the token-lint step and the design settings", () => {
  assert.deepEqual(plan.profiles, ["ui"]);
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.fast, [{ name: "token-lint", run: "node .github/scripts/token-lint.mjs" }]);
  assert.deepEqual(cfg.design.tokenFiles, tl.DEFAULTS.tokenFiles);
  assert.ok(plan.actions.some((a) => a.rel === ".claude/rules/design/ui.md"));
});

const rules = (line) => tl.lintLine(line).map((f) => `${f.rule}:${f.value}`);

test("lintLine: literal colors and lengths are found; tokens, hairlines and queries are not", () => {
  assert.deepEqual(rules("  color: #1a2b3c;"), ["literal-color:#1a2b3c"]);
  assert.deepEqual(rules('<div className="bg-[#fff] p-[13px]">'), ["literal-color:#fff", "literal-length:13px"]);
  assert.deepEqual(rules("  background: rgb(0 0 0 / 0.5);"), ["literal-color:rgb("]);
  assert.deepEqual(rules("  border: 1px solid oklch(70% 0.1 200);"), ["literal-color:oklch("]);
  assert.deepEqual(rules("  padding: 16px 1.5rem;"), ["literal-length:16px", "literal-length:1.5rem"]);
  assert.deepEqual(rules("  padding: var(--space-4); border: var(--border-width) solid var(--color-border);"), []);
  assert.deepEqual(rules("  border-bottom: 1px solid var(--color-border); margin: 0;"), []);
  assert.deepEqual(rules("@media (min-width: 768px) {"), []);
  assert.deepEqual(rules("// spacing used to be 16px"), []);
  assert.deepEqual(rules('<a href="#main">Skip</a> &#123;'), []);
  assert.deepEqual(rules("const columns = 12; const ratio = 1.5;"), []);
});

test("only added lines are checked; token files, tests and annotated lines are exempt", () => {
  const root = repo({
    "src/Card.tsx": 'export const Card = () => <div style={{ color: "#123456" }} />;\n',
    "src/styles/tokens.css": ":root { --color-text: #111111; }\n",
  });
  put(root, "src/Card.tsx", 'export const Card = () => <div style={{ color: "#123456" }} />;\nexport const Box = () => <div style={{ padding: "12px" }} />;\n');
  put(root, "src/styles/tokens.css", ":root { --color-text: #111111; --space-3: 12px; }\n");
  put(root, "src/Card.test.tsx", 'expect(style.color).toBe("#123456");\n');
  put(root, "src/New.css", ".a { color: #abcdef; }\n/* token-lint: allow brand logo color from the partner's guideline */\n.logo { color: #ff6600; }\n");
  const r = tl.run(root, { env: LOCAL });
  assert.equal(r.code, 1);
  const errors = r.lines.filter((l) => l.startsWith("error"));
  assert.deepEqual(errors.map((l) => l.split(" ")[3]), ["src/Card.tsx:2:", "src/New.css:1:"].map((s) => s), errors.join("\n"));
});

test("a clean change passes; --all reports existing literals; CI pushes are skipped", () => {
  const root = repo({ "src/Old.tsx": 'export const Old = () => <p style={{ margin: "8px" }} />;\n' });
  put(root, "src/New.tsx", 'export const New = () => <p className="text-muted" />;\n');
  assert.equal(tl.run(root, { env: LOCAL }).code, 0);
  assert.equal(tl.run(root, { all: true }).code, 1);
  assert.match(tl.run(root, { env: { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push" } }).lines[0], /skipped/);
});

test("media queries: lengths must equal a breakpoint token; without breakpoint tokens they are not checked", () => {
  const bp = tl.breakpointsOf([":root {\n  --bp-sm: 40rem;\n  --bp-md: 48rem;\n}", "$bp-xl: 1280px;"]);
  assert.deepEqual([...bp].sort((a, b) => a - b), [640, 768, 1280]);
  const media = (line, breakpoints = bp) => tl.lintLine(line, { breakpoints }).map((f) => `${f.rule}:${f.value}`);
  assert.deepEqual(media("@media (min-width: 768px) {"), [], "768px equals --bp-md (48rem)");
  assert.deepEqual(media("@container card (min-width: 40rem) {"), []);
  assert.deepEqual(media("@media (min-width: 700px) and (max-width: 1280px) {"), ["literal-breakpoint:700px"]);
  // The same check in JavaScript, which token-lint used to flag as a plain length (creative trial R12).
  assert.deepEqual(media('const wide = window.matchMedia("(min-width: 48rem)").matches;'), []);
  assert.deepEqual(media('const wide = useMediaQuery("(min-width: 700px)");'), ["literal-breakpoint:700px"]);
  assert.deepEqual(media('const wide = window.matchMedia("(min-width: 700px)").matches;', new Set()), []);
  assert.deepEqual(media("@media (prefers-reduced-motion: reduce) {"), []);
  // "Just below" a breakpoint for max-width, and a query string passed on its own line (gsap.matchMedia().add).
  assert.deepEqual(media("@media (max-width: 47.99em) {"), []);
  assert.deepEqual(media("@media (max-width: 767px) {"), []);
  assert.deepEqual(media('  mm.add("(min-width: 700px)", () => {'), ["literal-breakpoint:700px"]);
  assert.deepEqual(media("@media (width >= 48rem) {"), []);
  // A TypeScript token module that keeps the breakpoints as media query strings (the creative React trial).
  const fromTs = tl.breakpointsOf(['export const breakpoint = { wide: "(min-width: 48em)", narrow: "(max-width: 47.99em)" } as const;']);
  assert.deepEqual(media("@media (max-width: 47.99em) {", fromTs), []);
  assert.deepEqual(media("@media (min-width: 60em) {", fromTs), ["literal-breakpoint:60em"]);
});

test("React Native: bare numbers in style properties are lengths; other numbers and tokens are not", () => {
  const rn = (line) => tl.lintLine(line, { native: true }).map((f) => `${f.rule}:${f.value}`);
  assert.deepEqual(rn("  card: { padding: 16, borderRadius: 12 },"), ["literal-length:padding: 16", "literal-length:borderRadius: 12"]);
  assert.deepEqual(rn("  row: { paddingHorizontal: 12, borderTopLeftRadius: 8, marginTop: -4 },"), ["literal-length:paddingHorizontal: 12", "literal-length:borderTopLeftRadius: 8", "literal-length:marginTop: -4"]);
  assert.deepEqual(rn('<Text style={{ fontSize: 14, color: "#222" }}>'), ["literal-color:#222", "literal-length:fontSize: 14"]);
  assert.deepEqual(rn("  fill: { flex: 1, top: 0, borderWidth: 1, opacity: 0.6, zIndex: 2 },"), []);
  assert.deepEqual(rn('  half: { width: "50%", padding: theme.space[3], gap: space.md },'), []);
  assert.deepEqual(rn("const timing = { endTime: 300, startDelay: 120, leftCount: 3 };"), [], "only React Native's edge and corner suffixes");
  assert.deepEqual(tl.lintLine("  card: { padding: 16 },").length, 0, "web code is not checked for bare numbers");
});

test("run: native rules apply inside React Native packages only; media lengths are checked against the token file", () => {
  const root = repo({
    "package.json": { name: "mono", workspaces: ["apps/*"] },
    "apps/mobile/package.json": { dependencies: { expo: "55.0.0", "react-native": "0.83.0" } },
    "apps/mobile/src/theme.ts": "export const space = { md: 16 };\n",
    "apps/web/package.json": { dependencies: { react: "19.2.0" } },
    "apps/web/src/tokens.css": ":root {\n  --bp-md: 48rem;\n}\n",
  });
  put(root, "apps/mobile/src/Card.tsx", "const s = StyleSheet.create({ card: { padding: 16 } });\nconst t = { gap: space.md };\n");
  put(root, "apps/mobile/src/theme.ts", "export const space = { md: 16, lg: 24 };\n");
  put(root, "apps/web/src/page.css", "@media (min-width: 768px) {\n}\n@media (min-width: 700px) {\n}\n");
  put(root, "apps/web/src/Chart.tsx", "const size = { width: 800, height: 600 };\n");
  const r = tl.run(root, { env: LOCAL });
  const errors = r.lines.filter((l) => l.startsWith("error"));
  assert.deepEqual(errors, [
    "error   apps/mobile/src/Card.tsx:1: [literal-length] padding: 16 — use a token from the theme module",
    "error   apps/web/src/page.css:3: [literal-breakpoint] 700px — use a breakpoint from the token file (--bp-* or its media query strings)",
  ]);
  assert.equal(r.code, 1);
});

test("design setup gives a React Native app the native profile and token-lint", () => {
  const app = mkdtempSync(join(tmpdir(), "iae-design-rn-"));
  put(app, "package.json", { dependencies: { expo: "55.0.0", react: "19.2.0", "react-native": "0.83.0" } });
  put(app, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] } });
  const p = buildStackPlan(PLUGIN_ROOT, plugin, contract, app);
  assert.deepEqual(p.profiles, ["native"]);
  const cfg = JSON.parse(p.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.fast, [{ name: "token-lint", run: "node .github/scripts/token-lint.mjs" }]);
  assert.ok(p.actions.some((a) => a.rel === ".github/scripts/token-lint.mjs"));
});
