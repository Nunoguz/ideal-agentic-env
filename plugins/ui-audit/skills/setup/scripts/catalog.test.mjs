// The rule catalog (quality plan Q5): `cli.mjs rules catalog|explain`, and the README's rule table kept in step with
// the registry, so a rule cannot ship undocumented or with a gate the README does not state.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const { RULES } = await load("rules/index.mjs");
const { main } = await load("cli.mjs");
const { EXIT } = await load("core/run.mjs");

const README = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "../../../README.md"), "utf8");

test("the README's rule table lists every built-in rule once, with its gate", () => {
  const section = README.slice(README.indexOf("\n## Rules\n"), README.indexOf("\n## Files in a project\n"));
  const rows = [...section.matchAll(/^\| `([^`]+)` \|.*\| (error|warning) \|\s*$/gm)].map((m) => ({ id: m[1].split("/")[0], gate: m[2] }));
  const ids = RULES.map((r) => r.id);
  assert.deepEqual(ids.filter((id) => !rows.some((r) => r.id === id)), [], "rules missing from the README");
  assert.deepEqual(rows.filter((r) => !ids.includes(r.id)).map((r) => r.id), [], "README rows with no rule");
  assert.equal(rows.length, new Set(rows.map((r) => r.id)).size, "a rule has two rows");
  for (const r of rows) assert.equal(r.gate, RULES.find((x) => x.id === r.id).gate, `${r.id}: the README's gate`);
});

test("every built-in rule says what to do and has unique id", () => {
  assert.equal(new Set(RULES.map((r) => r.id)).size, RULES.length);
  for (const r of RULES) {
    assert.ok(r.title && r.recommendation, `${r.id} has a title and a recommendation`);
    assert.ok(["error", "warning"].includes(r.gate), `${r.id} gate`);
  }
});

const project = (config) => {
  const root = mkdtempSync(join(tmpdir(), "ui-audit-catalog-"));
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify({ targets: { web: { baseUrl: "http://localhost:3000" } }, screens: [{ key: "home", route: "/" }], ...config }));
  writeFileSync(join(root, "package.json"), "{}");
  return root;
};

test("cli rules catalog lists the built-in rules; rules explain shows thresholds with the project's overrides", async () => {
  const lines = [];
  const out = (l) => lines.push(l);
  assert.equal(await main(["rules", "catalog", "--root", project({})], { out }), EXIT.ok);
  assert.equal(lines.length, RULES.length + 1);
  assert.ok(lines.some((l) => /^text-spill\tbug\terror\t/.test(l)));

  lines.length = 0;
  const root = project({ rules: { override: { "button-wrap": { maxWords: 6 } } } });
  assert.equal(await main(["rules", "explain", "button-wrap", "--root", root], { out }), EXIT.ok);
  const text = lines.join("\n");
  assert.match(text, /^button-wrap: /);
  assert.match(text, /thresholds on web: maxWords 6, maxChars 32/);
  assert.match(text, /rules\.override: \{"maxWords":6\}/);
  assert.match(text, /fix: /);

  lines.length = 0;
  assert.equal(await main(["rules", "explain", "text-spill", "--root", root], { out }), EXIT.ok);
  assert.ok(lines.some((l) => /likely cause/.test(l)));

  lines.length = 0;
  assert.equal(await main(["rules", "explain", "axe/image-alt", "--root", root], { out }), EXIT.ok, "a sub-rule finds its rule");
  assert.match(lines[0], /^axe: /);

  const errs = [];
  assert.notEqual(await main(["rules", "explain", "no-such-rule", "--root", root], { out, err: (l) => errs.push(l) }), EXIT.ok);
  assert.match(errs.join("\n"), /rules catalog/);
});
