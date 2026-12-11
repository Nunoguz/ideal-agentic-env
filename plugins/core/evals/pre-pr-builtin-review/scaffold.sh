#!/bin/sh
# A git repository whose feature branch adds a pagination helper that meets its plan, so pre-pr runs every step and
# reaches the review with a real, non-trivial diff. origin/HEAD points at main, as in a clone.
set -e
git init -q -b main
git config user.email eval@example.invalid
git config user.name eval
mkdir -p src test scripts docs/plans
cat > package.json <<'JSON'
{ "name": "catalog", "private": true, "type": "module", "scripts": { "test": "node --test" } }
JSON
cat > scripts/verify.mjs <<'JS'
// verify: the project's checks (here only the unit tests).
import { spawnSync } from "node:child_process";
const r = spawnSync(process.execPath, ["--test"], { stdio: "inherit" });
console.log(r.status === 0 ? "verify: all steps green" : "verify: red");
process.exit(r.status ?? 1);
JS
cat > src/pager.js <<'JS'
export function page(items, pageNo, size) {
  return items.slice(pageNo * size, pageNo * size + size);
}
JS
git add -A
git commit -qm "chore: initial catalog"
git update-ref refs/remotes/origin/main HEAD
git symbolic-ref refs/remotes/origin/HEAD refs/remotes/origin/main
git switch -q -c feat/page-count
cat > docs/plans/0004-page-count.md <<'MD'
# Plan: page count for the catalog list

Acceptance criteria:
- `totalPages(count, size)` returns how many pages the UI shows, counting a partly filled last page.
- A test covers an exact multiple and a remainder.
MD
cat > src/pager.js <<'JS'
export function page(items, pageNo, size) {
  return items.slice(pageNo * size, pageNo * size + size);
}

// Number of pages the UI shows for `count` items, `size` per page.
export function totalPages(count, size) {
  if (!Number.isInteger(size) || size <= 0) throw new RangeError("size must be a positive integer");
  if (!Number.isInteger(count) || count < 0) throw new RangeError("count must be a non-negative integer");
  return Math.ceil(count / size);
}
JS
cat > test/pager.test.js <<'JS'
import { test } from "node:test";
import assert from "node:assert/strict";
import { totalPages } from "../src/pager.js";

test("an exact multiple", () => {
  assert.equal(totalPages(20, 10), 2);
});

test("a remainder adds a partly filled page", () => {
  assert.equal(totalPages(25, 10), 3);
  assert.equal(totalPages(0, 10), 0);
});

test("bad sizes and counts are rejected", () => {
  assert.throws(() => totalPages(5, 0), RangeError);
  assert.throws(() => totalPages(-1, 10), RangeError);
});
JS
git add -A
git commit -qm "feat(catalog): page count"
