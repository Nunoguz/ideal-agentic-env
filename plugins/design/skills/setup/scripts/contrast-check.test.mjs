// The contrast-check script design:setup installs, rendered as setup renders it.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-contrast-"));
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
  }
  assert.equal(spawnSync("git", ["init", "-q"], { cwd: root }).status, 0);
  return root;
}
const app = project({ "package.json": { dependencies: { react: "19.2.0" } }, ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] } } });
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-contrast-script-")), "contrast-check.mjs");
writeFileSync(SCRIPT, buildStackPlan(PLUGIN_ROOT, plugin, contract, app).actions.find((a) => a.rel === ".github/scripts/contrast-check.mjs").content);
const cc = await import(pathToFileURL(SCRIPT).href);

const table = (...rows) => `# DESIGN\n\n| Text | Background | Light | Dark | Minimum |\n| --- | --- | --- | --- | --- |\n${rows.join("\n")}\n`;
const TEXT = "| `--color-text` | `--color-bg` | | | 4.5 |";
const css = (light, dark = "") => `:root {\n${light}\n}\n${dark && `@media (prefers-color-scheme: dark) {\n  :root:not([data-theme="light"]) {\n${dark}\n  }\n}\n`}`;
const check = (files, options) => cc.run(project(files), options);
const errorsOf = (r) => r.lines.filter((l) => l.startsWith("error"));

test("the shipped DESIGN.md and token templates pass together, in both themes", () => {
  const ref = (f) => readFileSync(join(PLUGIN_ROOT, "skills/design-direction/references", f), "utf8");
  const r = check({ "DESIGN.md": ref("DESIGN.template.md"), "src/tokens.css": ref("tokens.template.css") }, { list: true });
  assert.deepEqual([r.code, errorsOf(r)], [0, []], r.lines.join("\n"));
  assert.match(r.lines.at(-1), /^contrast-check: (?:[89]|\d\d) pair\(s\) checked, 0 problem/);
  assert.match(r.lines[0], /light \d+\.\d\d, dark \d+\.\d\d, minimum 4\.5$/);
});

test("a pair that is too weak fails in the theme where it is weak, and only there", () => {
  const r = check({ "DESIGN.md": table(TEXT), "src/tokens.css": css("--color-text: #111; --color-bg: #fff;", "--color-text: #555; --color-bg: #111;") });
  assert.equal(r.code, 1);
  assert.deepEqual(errorsOf(r).length, 1);
  assert.match(errorsOf(r)[0], /DESIGN\.md:5: --color-text on --color-bg: 2\.\d\d:1, needs 4\.5:1 \(dark, src\/tokens\.css\)/);
});

test("both ways to write a dark theme are checked, so a forgotten copy is found", () => {
  const tokens = `${css("--color-text: #111; --color-bg: #fff;", "--color-text: #eee; --color-bg: #111;")}[data-theme="dark"] { --color-text: #444; --color-bg: #111; }`;
  assert.match(errorsOf(check({ "DESIGN.md": table(TEXT), "tokens.css": tokens })).join(), /\(dark, tokens\.css\)/);
  for (const selector of [".dark", ":root.dark", 'html[data-theme="dark"]', ":root[data-mode=dark]"]) assert.ok(cc.cssTokens(`${selector} { --a: #000 }`)["selector-dark"], selector);
  for (const selector of [".dark-button", ".dark .card", ".card", "@media (prefers-reduced-motion: reduce) { :root"]) assert.deepEqual(cc.cssTokens(`${selector} { --a: #000 }`), {}, selector);
});

test("the minimum: 4.5 by default, 3 or 7 when the row says so, never anything lower", () => {
  const tokens = { "tokens.css": css("--color-text: #888; --color-bg: #fff;") }; // 3.54:1
  const code = (row, header) => check({ ...tokens, "DESIGN.md": header ? `${header}\n| --- | --- | --- |\n${row}\n` : table(row) }).code;
  assert.equal(code("| `--color-text` | `--color-bg` | | | 3 |"), 0);
  assert.equal(code("| `--color-text` | `--color-bg` | | | 3:1 |"), 0);
  assert.equal(code("| `--color-text` | `--color-bg` | | | |"), 1);
  assert.equal(code("| `--color-text` | `--color-bg` | | | 2 |"), 1, "2 is no WCAG minimum");
  assert.equal(code("| `--color-text` | `--color-bg` | 3 |"), 1, "a ratio column is not a minimum");
  assert.equal(code("| `--color-text` | `--color-bg` | 3 |", "| Text | Background | Minimum |"), 0);
  assert.deepEqual(cc.pairsOf(table("| `--color-ok` / `bad` (icon) | `--color-bg` | 5,1 / 6 | 7 | 4,5 |")).map((p) => [p.text, p.minimum, p.recorded]), [["color-ok", 4.5, {}], ["color-bad", 4.5, {}]]);
});

test("colors: every supported notation, against known values", () => {
  const near = (text, expected) => cc.parseColor(text).forEach((v, i) => assert.ok(Math.abs(v - expected[i]) < 0.003, `${text}: ${cc.parseColor(text)}`));
  near("#f00", [1, 0, 0, 1]);
  near("#ff000080", [1, 0, 0, 0.502]);
  near("rgb(255 0 0 / 50%)", [1, 0, 0, 0.5]);
  near("rgba(51, 102, 153, 1)", [0.2, 0.4, 0.6, 1]);
  near("hsl(210 50% 40%)", [0.2, 0.4, 0.6, 1]);
  near("hsl(-150deg, 50%, 40%)", [0.2, 0.4, 0.6, 1]);
  near("oklch(62.8% 0.2577 29.23)", [1, 0, 0, 1]);
  near("oklab(1 0 0)", [1, 1, 1, 1]);
  for (const bad of ["#12345", "222 47% 11%", "color-mix(in srgb, red, blue)", "rgb(a b c)", "tomato"]) assert.equal(cc.parseColor(bad), null, bad);
  assert.equal(cc.contrast([0, 0, 0, 1], [1, 1, 1, 1]), 21);
  assert.ok(cc.contrast(cc.parseColor("#777"), cc.parseColor("#fff")) < 4.5, "4.48 is not rounded up");
  assert.ok(cc.contrast([0, 0, 0, 0.3], [1, 1, 1, 1]) < 3, "a translucent text is painted on its background first");
});

test("var(), fallbacks and light-dark() are followed; a loop or an unknown function fails", () => {
  const design = { "DESIGN.md": table(TEXT) };
  assert.equal(check({ ...design, "tokens.css": css("--ink: #111; --color-text: var(--ink); --color-bg: var(--nope, #fff);") }).code, 0);
  const both = check({ ...design, "tokens.css": css("--color-text: light-dark(#111, #333); --color-bg: light-dark(#fff, #111);") });
  assert.deepEqual([both.code, errorsOf(both).length, /\(dark,/.test(errorsOf(both)[0])], [1, 1, true]);
  assert.match(errorsOf(check({ ...design, "tokens.css": css("--color-text: var(--color-text); --color-bg: #fff;") }))[0], /cannot compute/);
  assert.match(errorsOf(check({ ...design, "tokens.css": css("--color-text: color-mix(in srgb, red, blue); --color-bg: #fff;") }))[0], /cannot compute "color-mix/);
  assert.match(errorsOf(check({ ...design, "tokens.css": css("--color-text: #111; --color-bg: rgb(255 255 255 / 0.5);") }))[0], /translucent/);
});

test("a React Native module: themes above the tokens, or light and dark inside each token", () => {
  const design = { "DESIGN.md": table("| `--color-text-muted` | `--color-bg` | | | 4.5 |") };
  const weak = (r) => errorsOf(r).map((l) => /\((light|dark),/.exec(l)[1]);
  assert.deepEqual(weak(check({ ...design, "src/tokens.ts": "// the theme\nexport const palette = {\n  light: { bg: '#ffffff', textMuted: '#555555' },\n  dark: { bg: '#111111', textMuted: '#444444' },\n} as const;\nexport const space = { md: 16 };\n" })), ["dark"]);
  assert.deepEqual(weak(check({ ...design, "src/theme.ts": 'export const colors = { bg: { light: "#fff", dark: "#111" }, text: { muted: { light: "#999", dark: "#ccc" } } };' })), ["light"]);
  assert.deepEqual(weak(check({ ...design, "src/theme.ts": 'const lightColors: Colors = { bg: "#fff", textMuted: "#999" };\nconst darkColors: Colors = { bg: "#111", textMuted: "#ccc" };' })), ["light"]);
  assert.deepEqual(weak(check({ ...design, "tokens.json": { light: { color: { bg: { value: "#fff" }, "text-muted": { value: "#999" } } }, dark: { color: { bg: { value: "#111" }, "text-muted": { value: "#ccc" } } } } })), ["light"]);
});

test("a monorepo: each package is checked, and a package without the token is named, not skipped in silence", () => {
  const files = { "DESIGN.md": table(TEXT), "package.json": {}, "apps/web/package.json": {}, "apps/mobile/package.json": {}, "apps/web/src/tokens.css": css("--color-text: #111; --color-bg: #fff;", "--color-text: #eee; --color-bg: #111;") };
  const weak = check({ ...files, "apps/mobile/src/tokens.ts": 'export const t = { light: { text: "#aaa", bg: "#fff" }, dark: { text: "#eee", bg: "#111" } };' });
  assert.match(errorsOf(weak).join(), /\(light, apps\/mobile\/src\/tokens\.ts\)/);
  const other = check({ ...files, "apps/mobile/src/tokens.ts": 'export const t = { light: { ink: "#aaa", bg: "#fff" } };' });
  assert.equal(other.code, 0);
  assert.ok(other.lines.some((l) => /^warning apps\/mobile\/src\/tokens\.ts has no --color-text/.test(l)));
});

test("a token that is nowhere fails; an old ratio, a missing dark theme and an unlisted color are said", () => {
  const tokens = css("--color-text: #111; --color-bg: #fff; --color-new: #abc;");
  assert.match(errorsOf(check({ "DESIGN.md": table("| `--color-txt` | `--color-bg` | | | |"), "tokens.css": tokens }))[0], /--color-txt is in no token file/);
  assert.match(errorsOf(check({ "DESIGN.md": table(TEXT) }))[0], /no token file has colors/);
  const r = check({ "DESIGN.md": table("| `--color-text` | `--color-bg` | 12.1 | <ratio> | |"), "tokens.css": tokens });
  assert.equal(r.code, 0);
  const text = r.lines.join("\n");
  assert.match(text, /the table says 12\.1 \(light\), it is 18\.8/);
  assert.match(text, /has no dark theme/);
  assert.match(text, /in no pair: --color-new/);
});

test("without DESIGN.md or pairs it passes, and says that nothing was checked", () => {
  for (const files of [{ "a.txt": "a" }, { "DESIGN.md": "# DESIGN\n\n| Color | `--color-bg` |\n| --- | --- |\n" }]) {
    const r = check(files);
    assert.deepEqual([r.code, /NOTHING CHECKED/.test(r.lines[0])], [0, true]);
  }
  const outside = mkdtempSync(join(tmpdir(), "iae-contrast-nogit-"));
  assert.equal(spawnSync(process.execPath, [SCRIPT], { cwd: outside, env: { ...process.env, GIT_CEILING_DIRECTORIES: dirname(outside) } }).status, 2);
});

test("chart colors that somebody cannot tell apart: a warning, and an error once DESIGN.md lists them", () => {
  const same = "--color-text: #111; --color-bg: #fff; --chart-1: #c0392b; --chart-2: #5a7d2a; --chart-3: #1f3a93;"; // a red and a green
  const listed = table(TEXT, "| `--chart-1` / `--chart-2` / `--chart-3` | `--color-bg` | | | 3 |");
  const warned = check({ "DESIGN.md": table(TEXT), "src/tokens.css": css(same) });
  assert.equal(warned.code, 0);
  assert.match(warned.lines.join("\n"), /^warning --chart-1 and --chart-2 look alike to people without (?:red|green) cones \(light/m);
  const failed = check({ "DESIGN.md": listed, "src/tokens.css": css(same) });
  assert.equal(failed.code, 1);
  assert.equal(errorsOf(failed).length, 1);
  const apart = check({ "DESIGN.md": listed, "src/tokens.css": css(same.replace("#5a7d2a", "#8ab4f8").replace("| 3 |", "")) });
  assert.ok(!apart.lines.some((l) => /look alike/.test(l)), apart.lines.join("\n"));
});

test("the shipped chart colors are apart for everybody, in both themes", () => {
  const text = readFileSync(join(PLUGIN_ROOT, "skills/design-direction/references/tokens.template.css"), "utf8");
  const themes = cc.themesFrom(cc.cssTokens(text));
  assert.ok(themes.length >= 2);
  for (const t of themes) {
    const colors = [1, 2, 3, 4, 5, 6].map((i) => ({ name: `chart-${i}`, color: cc.resolve(`chart-${i}`, t).color }));
    assert.ok(colors.every((c) => c.color), t.scheme);
    assert.deepEqual(cc.alike(colors), [], t.scheme);
  }
});
