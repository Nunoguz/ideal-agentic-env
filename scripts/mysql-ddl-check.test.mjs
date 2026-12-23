// The half of mysql-ddl-check that needs no server: migration-check agrees with every case, and the CI job runs the
// image that data-sql ships.
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdtempSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CASES, stated } from "./mysql-ddl-cases.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const copy = join(mkdtempSync(join(tmpdir(), "iae-mysql-")), "migration-check.mjs");
copyFileSync(join(REPO, "plugins/data-sql/skills/setup/templates/.github/scripts/migration-check.mjs.tmpl"), copy);
const { lintSql } = await import(pathToFileURL(copy).href);
const rules = (sql) => lintSql(`${sql};`, "mysql").findings.map((f) => f.rule);

for (const c of CASES)
  test(`migration-check on MySQL: ${c.session ? `(${c.session}) ` : ""}${c.sql}`, () => {
    assert.ok(c.online || c.rule, "a statement that MySQL cannot run online needs a rule");
    const found = rules(c.sql);
    if (c.rule) assert.ok(found.includes(c.rule), `expected ${c.rule}, found ${found.join(", ") || "nothing"}`);
    else assert.deepEqual(found, []);
    // With the clause the server itself refuses, so only findings that are not about copying stay.
    const copying = rules(stated(c.sql)).filter((r) => r === "table-copy" || r === "alter-column-type");
    assert.deepEqual(copying, []);
  });

test("the CI job checks the MySQL image that data-sql ships", () => {
  const image = (f) => /image: (mysql:\S+@sha256:\S+)/.exec(readFileSync(join(REPO, f), "utf8"))?.[1];
  assert.ok(image("plugins/data-sql/ci/mysql.yml"));
  assert.equal(image(".github/workflows/fixtures.yml"), image("plugins/data-sql/ci/mysql.yml"));
});
