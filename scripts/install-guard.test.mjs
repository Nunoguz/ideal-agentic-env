// shared/install-guard.mjs.tmpl, the install protection check that the npm stacks install. scripts/install-guard-check.mjs
// proves the settings themselves with the real package managers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const copy = join(mkdtempSync(join(tmpdir(), "iae-guard-")), "install-guard.mjs");
copyFileSync(join(REPO, "shared/install-guard.mjs.tmpl"), copy);
const { check, directSources, installRoots, planInit, readRc, readYaml, unreviewed, yarnDays } = await import(pathToFileURL(copy).href);

const CONFIG = ".claude/ideal-agentic-env.json";
function project(files, installGuard) {
  const root = mkdtempSync(join(tmpdir(), "iae-guard-"));
  const all = { [CONFIG]: { verify: {}, ...(installGuard ? { installGuard } : {}) }, "package.json": { name: "x" }, ...files };
  for (const [rel, content] of Object.entries(all)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
  }
  return root;
}
const run = (root, ...args) => spawnSync(process.execPath, [copy, ...args], { cwd: root, encoding: "utf8" });
const ON = { enforce: true };
const LOCK = { "package-lock.json": { packages: {} } };
const SOURCES = "allow-git=none\nallow-remote=none\n";
const GOOD = `min-release-age=14\nstrict-allow-scripts=true\n${SOURCES}`;

test("a project that did not turn it on is told, not failed", () => {
  const r = run(project(LOCK));
  assert.equal(r.status, 0, r.stderr);
  assert.match(r.stdout, /WARN \.npmrc: no minimum release age[\s\S]*not turned on/);
});

test("npm: both settings pass; losing either one, or weakening it, fails", () => {
  const problems = (rc) => check(project({ ...LOCK, ".npmrc": rc }, ON)).problems;
  assert.deepEqual(problems(GOOD), []);
  assert.deepEqual(problems(`min-release-age=30\nignore-scripts=true\n${SOURCES}`), [], "stricter settings pass");
  assert.match(problems("strict-allow-scripts=true\n")[0], /no minimum release age/);
  assert.match(problems("min-release-age=3\nstrict-allow-scripts=true\n")[0], /3 days old, the project asks for 14/);
  assert.match(problems("min-release-age=14\n")[0], /strict-allow-scripts=true is missing/);
  assert.match(problems(GOOD.replace("allow-git=none\n", ""))[0], /allow-git=none is missing/);
  assert.match(problems(GOOD.replace("allow-remote=none", "allow-remote=all"))[0], /allow-remote=none is missing/);
  assert.deepEqual(problems(GOOD.replace("allow-git=none", "allow-git=root")), [], "an address the project chose itself");
  assert.match(problems(`${GOOD}dangerously-allow-all-scripts=true\n`)[0], /runs every install script/);
  assert.match(problems(`# ${GOOD.replaceAll("\n", "\n# ")}`)[0], /no minimum/, "a commented setting does not count");
  assert.equal(run(project(LOCK, ON)).status, 1);
  assert.equal(run(project({ ...LOCK, ".npmrc": GOOD }, ON)).status, 0);
});

test("pnpm and Yarn 4 are read from their own files; Yarn 1 only warns", () => {
  const of = (files) => check(project(files, ON));
  assert.deepEqual(of({ "pnpm-lock.yaml": "", "pnpm-workspace.yaml": 'packages:\n  - "apps/*"\nminimumReleaseAge: 20160 # two weeks\nstrictDepBuilds: true\n' }).problems, []);
  assert.equal(of({ "pnpm-lock.yaml": "", "pnpm-workspace.yaml": "minimumReleaseAge: 1440\nblockExoticSubdeps: false\n" }).problems.length, 3);
  assert.deepEqual(of({ "yarn.lock": "__metadata:\n  version: 8\n", ".yarnrc.yml": "npmMinimalAgeGate: 2w\nenableScripts: false\n" }).problems, []);
  assert.equal(of({ "yarn.lock": "__metadata:\n", ".yarnrc.yml": "nodeLinker: node-modules\n" }).problems.length, 2);
  const classic = of({ "yarn.lock": "# yarn lockfile v1\n" });
  assert.deepEqual([classic.problems.length, classic.warnings.length], [0, 1]);
});

test("an exception needs a reason and an end date, and stops counting after it", () => {
  const rc = `${GOOD}min-release-age-exclude[]=undici\n`;
  const problems = (accept, today) => check(project({ ...LOCK, ".npmrc": rc }, { ...ON, accept }), { today }).problems;
  assert.match(problems([])[0], /undici skips the release age without/);
  assert.match(problems([{ package: "undici", until: "2027-01-31" }])[0], /without/, "no reason");
  assert.deepEqual(problems([{ package: "undici", reason: "fixes a finding", until: "2027-01-31" }], "2027-01-31"), []);
  assert.match(problems([{ package: "undici", reason: "fixes a finding", until: "2027-01-31" }], "2027-02-01")[0], /ended on 2027-01-31/);
  const pnpm = { "pnpm-lock.yaml": "", "pnpm-workspace.yaml": 'minimumReleaseAge: 20160\nstrictDepBuilds: true\nminimumReleaseAgeExclude:\n  - "@acme/ui@1.2.3"\n' };
  assert.deepEqual(check(project(pnpm, { ...ON, accept: [{ package: "@acme/ui", reason: "ours", until: "2099-01-01" }] })).problems, []);
});

test("--init appends to what is there, turns the check on, and a second run changes nothing", () => {
  const root = project({ ...LOCK, ".npmrc": "registry=https://registry.example.test/", "tools/x/package-lock.json": {} });
  assert.equal(run(root, "--init", "--dry-run").status, 0);
  assert.equal(readFileSync(join(root, ".npmrc"), "utf8"), "registry=https://registry.example.test/", "a dry run writes nothing");
  const r = run(root, "--init");
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(readFileSync(join(root, ".npmrc"), "utf8"), /^registry=https:\/\/registry\.example\.test\/\n#.*\nmin-release-age=14\nstrict-allow-scripts=true\nallow-git=none\nallow-remote=none\n$/);
  assert.ok(existsSync(join(root, "tools/x/.npmrc")), "every install root");
  const config = JSON.parse(readFileSync(join(root, CONFIG), "utf8"));
  assert.deepEqual(config, { verify: {}, installGuard: { days: 14, enforce: true } });
  assert.deepEqual(planInit(root), []);
});

test("--init keeps the git and tarball addresses package.json names itself working", () => {
  const of = (dependencies) => directSources(project({ "package.json": { dependencies } }), { dir: "" });
  assert.deepEqual(of({ a: "^1.0.0", b: "npm:c@1", d: "workspace:*", e: "file:../e", f: "latest" }), { git: false, remote: false });
  for (const v of ["github:o/r", "o/r#main", "git+ssh://git@example.test/o/r.git", "https://example.test/o/r.git#v1"]) assert.deepEqual(of({ a: v }), { git: true, remote: false }, v);
  assert.deepEqual(of({ a: "https://example.test/a.tgz" }), { git: false, remote: true });
  const root = project({ ...LOCK, "package.json": { dependencies: { a: "github:o/r" } } });
  run(root, "--init");
  assert.match(readFileSync(join(root, ".npmrc"), "utf8"), /allow-git=root\nallow-remote=none/);
});

test("--init never weakens or silently keeps a weaker value", () => {
  const root = project({ ...LOCK, ".npmrc": "min-release-age=2\n" });
  const r = run(root, "--init");
  assert.equal(r.status, 1, "the project's own lower value stays and is reported");
  assert.match(r.stdout, /FAIL \.npmrc: releases may be 2 days old/);
});

test("unreviewed install scripts are listed by name and version", () => {
  const packages = { "": {}, "node_modules/esbuild": { version: "0.28.2", hasInstallScript: true }, "node_modules/a/node_modules/@x/y": { version: "1.0.0", hasInstallScript: true }, "node_modules/plain": { version: "1.0.0" }, "apps/web": { hasInstallScript: true } };
  const of = (allowScripts) => unreviewed(project({ "package.json": { allowScripts }, "package-lock.json": { packages } }), { dir: "", manager: "npm", lock: "package-lock.json" });
  assert.deepEqual(of({}), ["@x/y@1.0.0", "esbuild@0.28.2"]);
  assert.deepEqual(of({ "esbuild@0.28.2": true, "@x/y": false }), []);
  assert.deepEqual(of({ "esbuild@0.27.0": true, "@x/y@1.0.0": true }), ["esbuild@0.28.2"], "a review counts for its version");
});

test("readers and settings", () => {
  assert.deepEqual(readRc('; c\nmin-release-age = "7"\nx[]=a\nx[]=b\n'), { "min-release-age": "7", x: ["a", "b"] });
  assert.deepEqual(readYaml("a: [x, 'y']\nb:\n  c: 1\n  - z\nd: 'q' # note\n"), { a: ["x", "y"], b: ["z"], d: "q" });
  assert.deepEqual(["14d", "2w", "20160", "336h", "", "soon"].map(yarnDays), [14, 14, 14, 14, 0, 0]);
  assert.deepEqual(installRoots(project({ ...LOCK, "node_modules/a/package-lock.json": {}, "apps/m/pnpm-lock.yaml": "" })).map((r) => `${r.dir}:${r.manager}`), [":npm", "apps/m:pnpm"]);
  assert.throws(() => check(project(LOCK, { ...ON, days: 0 })), /1 to 90/);
  assert.equal(run(project(LOCK), "--nope").status, 1);
});
