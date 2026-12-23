import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { classify, collect, draft, insertSection, lastTag, main, nextVersion, withoutReverted } from "./release.mjs";

test("the last tag is the highest full version, not the newest or the last in the alphabet", () => {
  assert.equal(lastTag(["v1.9.0", "v1.10.0", "v1.2.0", "v2.0.0-rc.1", "vnext", "core-v9.0.0", ""]), "v1.10.0");
  assert.equal(lastTag(["core-v1.0.0", "core-v1.1.0", "v3.0.0"], "core-v"), "core-v1.1.0");
  assert.equal(lastTag(["1.0.0"], ""), "1.0.0");
  assert.equal(lastTag(["nightly"]), null);
});

test("pull requests are sorted by what they mean for users", () => {
  const group = (title, more) => classify({ title, ...more }).group;
  assert.deepEqual(["feat(api): x", "fix: x", "perf: x", "fix(security): x", "docs: x", "chore(deps): x", "Add a button", "Revert \"feat: y\""].map((t) => group(t)), ["Added", "Fixed", "Changed", "Security", "Internal", "Internal", "Unclear", "Changed"]);
  assert.equal(group("fix: x", { labels: ["security"] }), "Security");
  assert.deepEqual(classify({ title: "refactor(api)!: drop v1" }), { group: "Changed", subject: "drop v1", breaking: true });
  assert.ok(classify({ title: "feat: x", body: "text\n\nBREAKING CHANGE: y" }).breaking);
  assert.ok(!classify({ title: "feat: x", body: "this is no BREAKING CHANGE: y" }).breaking);
});

test("the version follows from the changes", () => {
  const items = (...titles) => titles.map((title) => classify({ title }));
  assert.equal(nextVersion("1.4.2", items("fix: a", "docs: b")), "1.4.3");
  assert.equal(nextVersion("1.4.2", items("fix: a", "feat: b")), "1.5.0");
  assert.equal(nextVersion("1.4.2", items("feat!: a")), "2.0.0");
  assert.equal(nextVersion("0.4.2", items("feat!: a")), "0.5.0");
  assert.equal(nextVersion("1.4.2", items("docs: a", "chore: b")), null);
  assert.equal(nextVersion(null, items("feat: a")), "0.1.0");
});

test("a change and its revert disappear, a revert of an older release stays, a revert of the revert keeps the change", () => {
  const numbers = (...titles) => withoutReverted(titles.map((title, i) => ({ number: titles.length - i, title }))).map((p) => p.number);
  assert.deepEqual(numbers('Revert "feat: a"', "fix: b", "feat: a"), [2]);
  assert.deepEqual(numbers('Revert "feat: old"', "fix: b"), [2, 1]);
  assert.deepEqual(numbers('Revert "Revert "feat: a""', 'Revert "feat: a"', "feat: a"), [1]);
  assert.deepEqual(numbers("revert: feat: a", "feat: a"), []);
});

test("the draft names breaking changes first and once", () => {
  const items = [{ number: 2, url: "u2", ...classify({ title: "feat!: new address" }) }, { number: 1, url: "u1", ...classify({ title: "fix: total" }) }];
  assert.equal(draft(items), "### Breaking changes\n\n- New address ([#2](u2))\n\n### Fixed\n\n- Total ([#1](u1))");
});

test("the changelog section goes above the older ones, in their style, and only once", () => {
  const add = (text, v = "1.1.0") => insertSection(text, v, "2026-12-23", "- x\n");
  assert.equal(add("# Changelog\n"), "# Changelog\n\n## 1.1.0 - 2026-12-23\n\n- x\n");
  assert.equal(add("# Changelog\n\n## 1.0.0\n\n- a\n"), "# Changelog\n\n## 1.1.0 - 2026-12-23\n\n- x\n\n## 1.0.0\n\n- a\n");
  assert.equal(add("# C\r\n\r\n## [Unreleased]\r\n\r\n## [1.0.0] - 2026-01-01\r\n- a"), "# C\n\n## [Unreleased]\n\n## [1.1.0] - 2026-12-23\n\n- x\n\n## [1.0.0] - 2026-01-01\n- a\n");
  for (const h of ["## 1.1.0", "## [1.1.0] - 2026-01-01", "## v1.1.0"]) assert.throws(() => add(`# C\n\n${h}\n`), /already/);
  assert.doesNotThrow(() => add("# C\n\n## 1.1.0-rc.1\n"));
  assert.throws(() => add("# C\n", "1.1"), /not a version/);
});

// A real repository, and an answer as GitHub gives it.
function repo() {
  const root = mkdtempSync(join(tmpdir(), "iae-release-"));
  const git = (args) => {
    const r = spawnSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "tag.gpgsign=false", ...args], { encoding: "utf8" });
    if (r.status !== 0) throw new Error(r.stderr);
    return r.stdout.trim();
  };
  git(["init", "-q", "-b", "main"]);
  const commit = (message, file = "a") => {
    writeFileSync(join(root, file), message);
    git(["add", "-A"]);
    git(["commit", "-q", "-m", message]);
    return git(["rev-parse", "HEAD"]);
  };
  const prs = new Map();
  const merge = (number, title, { file, body = "", mergedAt = "2026-12-01" } = {}) => {
    const oid = commit(`${title} (#${number})`, file);
    prs.set(oid, { number, title, body, url: `https://example.com/${number}`, mergedAt, mergeCommit: { oid }, labels: { nodes: [] } });
  };
  const gh = (args) => {
    if (args[0] === "repo") return JSON.stringify({ owner: { login: "o" }, name: "r" });
    // Two commits a page.
    const all = git(["log", "--format=%H %s"]).split("\n");
    const start = Number(/^after=(\d+)$/.exec(args.at(-1))?.[1] ?? 0);
    const nodes = all.slice(start, start + 2).map((l) => ({ oid: l.slice(0, 40), messageHeadline: l.slice(41), associatedPullRequests: { nodes: prs.has(l.slice(0, 40)) ? [prs.get(l.slice(0, 40))] : [] } }));
    return JSON.stringify({ data: { repository: { object: { history: { pageInfo: { hasNextPage: start + 2 < all.length, endCursor: String(start + 2) }, nodes } } } } });
  };
  return { root, git, gh, commit, merge };
}

test("plan: what came since the last tag, across pages, and commits without a pull request", () => {
  const r = repo();
  r.merge(1, "feat: old");
  r.git(["tag", "v1.0.0"]);
  r.merge(2, "feat: search");
  r.commit("hotfix by hand");
  r.merge(3, "fix(ui): total", { file: "b" });
  r.merge(4, "Something");
  const got = collect({}, r);
  assert.equal(got.from, "v1.0.0");
  assert.deepEqual(got.items.map((i) => i.number), [4, 3, 2]);
  assert.deepEqual(got.direct.map((d) => d.title), ["hotfix by hand"]);
  assert.deepEqual(collect({ path: "b" }, r).items.map((i) => i.number), [3]);
  const lines = [];
  assert.equal(main(["plan"], { tools: r, log: (l) => lines.push(l) }), 0);
  const text = lines.join("\n");
  assert.match(text, /proposed version: 1\.1\.0/);
  assert.match(text, /### Added\n\n- Search \(\[#2\]\(https:\/\/example\.com\/2\)\)\n\n### Fixed\n\n- Total/);
  assert.match(text, /UNCLEAR, decide by reading them:\n- #4 Something/);
  assert.match(text, /WITHOUT A PULL REQUEST:\n- [0-9a-f]{10} hotfix by hand/);
  assert.throws(() => collect({}, { git: r.git, gh: (a) => (a[0] === "repo" ? r.gh(a) : JSON.stringify({ data: { repository: { object: null } } })) }), /push it first/);
});

test("changelog: writes the file", () => {
  const dir = mkdtempSync(join(tmpdir(), "iae-changelog-"));
  const [file, notes] = [join(dir, "CHANGELOG.md"), join(dir, "notes.md")];
  writeFileSync(notes, "### Fixed\n\n- a\n");
  assert.equal(main(["changelog", "1.0.1", "--notes", notes, "--file", file, "--date", "2026-12-23"], { log: () => {} }), 0);
  assert.equal(readFileSync(file, "utf8"), "# Changelog\n\n## 1.0.1 - 2026-12-23\n\n### Fixed\n\n- a\n");
  assert.throws(() => main(["changelog", "1.0.1", "--notes", notes, "--file", file], { log: () => {} }), /already/);
  assert.throws(() => main(["tag"]), /usage/);
});
