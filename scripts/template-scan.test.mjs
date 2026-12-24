import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, test } from "node:test";
import { coverageProblems, fill, renderTemplates, scanTemplates, semgrepVersion } from "./template-scan.mjs";

const temps = [];
after(() => temps.forEach((dir) => rmSync(dir, { recursive: true, force: true })));
const temp = () => temps[temps.push(mkdtempSync(path.join(tmpdir(), "template-scan-test-"))) - 1];

function repo(files) {
  const root = temp();
  for (const [file, text] of Object.entries(files)) {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  }
  return root;
}

const FILES = {
  "plugins/one/skills/test/templates/.github/scripts/check.mjs.tmpl": "export const a = 1;\n",
  "plugins/one/skills/setup/templates/.githooks/pre-push.tmpl": "#!/usr/bin/env node\n",
  "plugins/one/skills/setup/templates/README.md.tmpl": "# {{NAME}}\n",
  "plugins/one/skills/setup/scripts/setup.mjs": "not a template\n",
};
const REQUIRED = ["one--setup/.githooks/pre-push.mjs", "one--test/.github/scripts/check.mjs"];

// A stand-in for semgrep: writes the report it would have written.
const fake = (status, report) => (cwd, reportFile) => {
  writeFileSync(reportFile, JSON.stringify(report));
  return status;
};
const quiet = { log: () => {} };

test("templates are rendered under their real names (hooks get an extension), without the source folders", () => {
  const out = temp();
  assert.deepEqual(renderTemplates(repo(FILES), out), REQUIRED);
  assert.equal(readFileSync(path.join(out, "one--test/.github/scripts/check.mjs"), "utf8"), "export const a = 1;\n");
  assert.equal(readFileSync(path.join(out, "one--setup/README.md"), "utf8"), "# placeholder\n");
});

test("placeholders are filled so that files parse, GitHub expressions are not touched", () => {
  assert.equal(fill("branches: [{{DEFAULT_BRANCH}}]\n{{STACK_SETUP}}\nrun: ${{ github.sha }}\n"), "branches: [placeholder]\n\nrun: ${{ github.sha }}\n");
});

test("a complete, clean scan passes", () => {
  assert.equal(scanTemplates({ root: repo(FILES), run: fake(0, { paths: { scanned: REQUIRED }, errors: [] }), ...quiet }), 0);
});

test("findings, skipped files and unparsed files fail", () => {
  const root = repo(FILES);
  assert.equal(scanTemplates({ root, run: fake(1, { paths: { scanned: REQUIRED } }), ...quiet }), 1);
  assert.equal(scanTemplates({ root, run: fake(0, { paths: { scanned: REQUIRED.slice(1) } }), ...quiet }), 1);
  const errors = [{ type: "Syntax error", path: REQUIRED[1] }];
  assert.equal(scanTemplates({ root, run: fake(0, { paths: { scanned: REQUIRED }, errors }), ...quiet }), 1);
  assert.deepEqual(coverageProblems([], { errors: [{ type: ["PartialParsing", []], path: "a.mjs" }] }), []);
});

test("a repository without script templates fails instead of passing on nothing", () => {
  assert.equal(scanTemplates({ root: repo({ "plugins/one/README.md": "x\n" }), run: fake(0, {}), ...quiet }), 1);
});

test("this repository renders its shipped scripts, and governance pins a Semgrep version", () => {
  const required = renderTemplates(path.resolve(import.meta.dirname, ".."), temp());
  for (const name of ["core--init/scripts/verify.mjs", "core--init/.githooks/pre-push.mjs", "ui-audit--setup/.github/scripts/ui-audit/core/app.mjs"]) {
    assert.ok(required.includes(name), name);
  }
  assert.match(semgrepVersion(), /^\d+\.\d+\.\d+$/);
});
