import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, utimesSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { CHECK, plan } from "./setup.mjs";
import { apply } from "./scaffold-lib.mjs";

const HERE = dirname(fileURLToPath(import.meta.url));
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-quality-")), "quality-check.mjs");
copyFileSync(join(HERE, "../templates/.github/scripts/quality-check.mjs.tmpl"), SCRIPT);
const { functionEnd, glob, locate, parseCoverage, parseFindings, ranges } = await import(pathToFileURL(SCRIPT).href);

const ENV = Object.fromEntries(Object.entries(process.env).filter(([k]) => !/^GITHUB_/.test(k)));
const git = (root, ...args) => {
  const r = spawnSync("git", ["-C", root, "-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false", "-c", "core.autocrlf=false", ...args], { encoding: "utf8" });
  assert.equal(r.status, 0, r.stderr);
};
function write(root, files) {
  for (const [rel, body] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof body === "string" ? body : JSON.stringify(body));
  }
}
/** A repository whose main branch holds `files`; the test then changes the working tree. */
function repo(quality, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-quality-"));
  write(root, { ".gitignore": "reports/\n", ".claude/ideal-agentic-env.json": { quality }, "src/old.ts": OLD, ...files });
  git(root, "init", "-q", "-b", "main");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "base");
  return root;
}
const run = (root, env = {}, ...args) => spawnSync(process.execPath, [SCRIPT, ...args], { cwd: root, encoding: "utf8", env: { ...ENV, ...env } });
const body = (name, n = 14) => `export function ${name}(a: number) {\n${Array.from({ length: n }, (_, i) => `  a += step${i}(a, ${i});`).join("\n")}\n  return a;\n}\n`;
const OLD = body("old");
const lcov = (file, from, to, hits) => `SF:${file}\n${Array.from({ length: to - from + 1 }, (_, i) => `DA:${from + i},${hits(from + i)}`).join("\n")}\nend_of_record\n`;

test("without limits it says that nothing was checked", () => {
  const r = run(repo(undefined));
  assert.equal(r.status, 0);
  assert.match(r.stdout, /NOTHING CHECKED/);
});

test("coverage: only changed lines count, and the uncovered ones are named", () => {
  const root = repo({ coverage: { reports: ["reports/lcov.info"] } });
  const untouched = lcov("src/old.ts", 1, 17, () => 0);
  write(root, { "reports/lcov.info": untouched });
  assert.equal(run(root).status, 0, "an old file without tests passes");
  write(root, { "src/new.ts": body("fresh", 20) });
  write(root, { "reports/lcov.info": untouched + lcov("src/new.ts", 1, 23, (n) => (n <= 10 ? 1 : 0)) });
  const bad = run(root);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /error {3}coverage: 43\.4% of 23 changed line\(s\), the limit is 80%\n\s+src\/new\.ts: lines 11-23/);
  write(root, { "reports/lcov.info": untouched + lcov("src/new.ts", 1, 23, (n) => (n <= 20 ? 3 : 0)) });
  assert.match(run(root).stdout, /coverage: 86\.9% of 23/);
});

test("coverage: a new file that no test loads is uncovered, a small change is not judged", () => {
  const root = repo({ coverage: { reports: ["reports/lcov.info"] } });
  write(root, { "src/new.ts": `// a comment\n\n${body("fresh")}`, "src/new.test.ts": body("tested"), "src/tool.py": "x = 1\n".repeat(30) });
  write(root, { "reports/lcov.info": lcov("src/old.ts", 1, 17, () => 1) });
  assert.match(run(root).stdout, /0% of 16 changed line\(s\)[\s\S]*src\/new\.ts: in no report, lines 3-18\n$/, "the test file and the other language do not count");
  write(root, { "src/new.ts": body("fresh", 3) });
  write(root, { "reports/lcov.info": lcov("src/old.ts", 1, 17, () => 1) });
  const small = run(root);
  assert.equal(small.status, 0);
  assert.match(small.stdout, /only 5 changed line\(s\) of code, not judged/);
});

test("coverage: a missing, old or foreign report is an error", () => {
  const root = repo({ coverage: { reports: ["reports/**/lcov.info"] } });
  write(root, { "src/new.ts": body("fresh") });
  assert.match(run(root).stdout, /does not exist/);
  write(root, { "reports/a/lcov.info": lcov("src/new.ts", 1, 17, () => 1) });
  assert.equal(run(root).status, 0);
  const past = new Date(Date.now() - 60_000);
  utimesSync(join(root, "reports/a/lcov.info"), past, past);
  assert.match(run(root).stdout, /is older than the code/);
  write(root, { "reports/b/lcov.info": lcov("dist/other.js", 1, 17, () => 1) });
  assert.match(run(root).stdout, /name no file of this repository/);
  write(root, { "reports/b/lcov.info": "hello" });
  assert.match(run(root).stdout, /neither lcov, Cobertura nor JaCoCo/);
});

test("duplication: a new copy fails, an old one and a move pass", () => {
  const root = repo({ duplication: { lines: 12 } }, { "src/twin.ts": OLD });
  assert.equal(run(root).status, 0, "old copies pass");
  write(root, { "src/new.ts": `// moved around\nimport { x } from "y";\n\n${OLD.replace("  a += step3(a, 3);", "\n  // why\n  a += step3(a, 3);")}` });
  const bad = run(root);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /duplication: src\/new\.ts:4-21 repeats src\/(old|twin)\.ts:1\n/, "comments, blank lines and imports do not hide it");
  rmSync(join(root, "src/new.ts"));
  rmSync(join(root, "src/old.ts"));
  rmSync(join(root, "src/twin.ts"));
  write(root, { "src/moved.ts": OLD });
  assert.equal(run(root).status, 0, "moved, not copied");
  write(root, { "src/a.ts": body("both").replaceAll("step", "go"), "src/b.ts": body("both").replaceAll("step", "go") });
  assert.equal(run(root).stdout.match(/duplication: /g).length, 1, "two new copies are one finding");
});

const COMPLEX = `export function rate(a: number) {\n  const s = "}";\n${Array.from({ length: 6 }, (_, i) => `  if (a > ${i}) a--;`).join("\n")}\n  return a;\n}\n\nexport const other = 1;\n`;
const eslint = (root, line = 1) => [{ filePath: join(root, "src/rate.ts"), messages: [{ ruleId: "complexity", line, message: "Function 'rate' has a complexity of 7. Maximum allowed is 5." }, { ruleId: "semi", line: 2, message: "x" }] }];
test("complexity: more branches in a complex function fail, another edit passes", () => {
  const root = repo({ complexity: { reports: ["reports/eslint.json"] } }, { "src/rate.ts": COMPLEX });
  write(root, { "src/rate.ts": COMPLEX.replace("return a;", "return a + 1;").replace("other = 1", "other = a ? 1 : 2") });
  write(root, { "reports/eslint.json": eslint(root) });
  assert.equal(run(root).status, 0, run(root).stdout);
  write(root, { "src/rate.ts": COMPLEX.replace("  return a;", "  if (a > 9) a--;\n  return a;") });
  write(root, { "reports/eslint.json": eslint(root) });
  const bad = run(root);
  assert.equal(bad.status, 1);
  assert.match(bad.stdout, /complexity: src\/rate\.ts:1 Function 'rate' has a complexity of 7/);
});

test("SARIF, and where a function ends", () => {
  const sarif = { version: "2.1.0", runs: [{ tool: { driver: { rules: [{ id: "CA1502" }] } }, results: [{ ruleIndex: 0, message: { text: "complex" }, locations: [{ physicalLocation: { artifactLocation: { uri: "file:///C:/repo/src/My%20File.cs" }, region: { startLine: 7 } } }] }, { ruleId: "CA1000", message: { text: "no" } }] }] };
  assert.deepEqual(parseFindings(`\uFEFF${JSON.stringify(sarif)}`, ["CA1502"]), [{ file: "C:/repo/src/My File.cs", line: 7, text: "complex" }]);
  assert.throws(() => parseFindings("{}", ["x"]), /neither ESLint JSON nor SARIF/);
  assert.equal(functionEnd(COMPLEX.split("\n"), 1), 10);
  assert.equal(functionEnd(["def f(a):", "    if a:", "        return 1", "", "x = 2"], 1), 4);
});

test("Cobertura and JaCoCo, and which file they mean", () => {
  const cobertura = '<?xml version="1.0"?>\n<coverage line-rate="1"><packages><package name="p"><classes><class line-rate="0" name="A" filename="/build/src/Api/A.cs"><methods><method name="m"><lines><line number="3" hits="0" branch="False" /></lines></method></methods><lines><line number="3" hits="2" /></lines></class></classes></package></packages></coverage>';
  assert.deepEqual(parseCoverage(cobertura).map((f) => [f.file, [...f.lines]]), [["/build/src/Api/A.cs", [[3, 2]]]]);
  const jacoco = '<?xml version="1.0"?><!DOCTYPE report PUBLIC "x" "report.dtd"><report name="l"><package name="com/example"><class name="com/example/A" sourcefilename="A.java"><method name="m" line="3"/></class><sourcefile name="A.java"><line nr="3" mi="0" ci="4" mb="0" cb="0"/><line nr="4" mi="2" ci="0" mb="0" cb="0"/></sourcefile></package></report>';
  assert.deepEqual(parseCoverage(jacoco).map((f) => [f.file, [...f.lines]]), [["com/example/A.java", [[3, 4], [4, 0]]]]);
  const files = new Set(["src/Api/A.cs", "a/src/main/java/com/example/A.java", "b/src/main/java/com/example/A.java", "apps/api/src/x.ts", "apps/web/src/x.ts"]);
  assert.equal(locate("/repo", files, "r.xml", "/build/src/Api/A.cs"), "src/Api/A.cs");
  assert.equal(locate("/repo", files, "b/target/site/jacoco/jacoco.xml", "com/example/A.java"), "b/src/main/java/com/example/A.java");
  assert.equal(locate("/repo", files, "coverage/lcov.info", "src/x.ts"), null, "two files fit and neither is nearer");
  assert.equal(locate("/repo", files, "apps/web/coverage/lcov.info", "src/x.ts"), "apps/web/src/x.ts");
});

test("exclude and accept need a pattern and a reason", () => {
  const files = { "src/new.ts": OLD };
  const root = (quality) => {
    const r = repo({ duplication: {}, ...quality });
    write(r, files);
    return run(r);
  };
  assert.equal(root({}).status, 1);
  assert.equal(root({ exclude: ["src/n*.ts"] }).status, 0);
  assert.equal(root({ accept: [{ rule: "duplication", path: "src/**", reason: "temporary, issue 3" }] }).status, 0);
  assert.match(root({ accept: [{ rule: "duplication", path: "src/**" }] }).stdout, /needs a rule, a path and a reason/);
  assert.ok(glob("src/**/a.ts").test("src/a.ts") && glob("src/**/a.ts").test("src/b/c/a.ts") && !glob("src/*.ts").test("src/b/a.ts"));
  assert.equal(ranges([1, 2, 3, 7, 9, 10]), "1-3, 7, 9-10");
});

test("in CI: the pull request's base is needed, a push to the default branch is skipped", () => {
  const root = repo({ duplication: {} });
  write(root, { "src/new.ts": OLD });
  assert.match(run(root, { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push" }).stdout, /skipped/);
  const missing = run(root, { GITHUB_ACTIONS: "true", GITHUB_BASE_REF: "main" });
  assert.equal(missing.status, 1);
  assert.match(missing.stdout, /cannot fetch origin\/main/);
  const clone = mkdtempSync(join(tmpdir(), "iae-quality-clone-"));
  git(root, "switch", "-q", "-c", "work");
  git(root, "add", "-A");
  git(root, "commit", "-q", "-m", "copy");
  git(clone, "clone", "-q", "--depth=1", "--branch", "work", pathToFileURL(root).href, ".");
  const pr = run(clone, { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "pull_request", GITHUB_BASE_REF: "main" });
  assert.equal(pr.status, 1, pr.stdout + pr.stderr);
  assert.match(pr.stdout, /src\/new\.ts:1-16 repeats src\/old\.ts:1/, "also from a shallow checkout");
});

test("setup adds the step last, keeps settings and is idempotent", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-quality-"));
  assert.throws(() => plan(root), /core:init first/);
  write(root, { ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [{ name: "test", run: "npm test" }] } } });
  apply(root, plan(root));
  const read = () => JSON.parse(readFileSync(join(root, ".claude/ideal-agentic-env.json"), "utf8"));
  assert.deepEqual([read().verify.full.map((s) => s.name), read().quality], [["test", "quality limits"], { duplication: { lines: 12 } }]);
  assert.match(readFileSync(join(root, CHECK), "utf8"), /\/\/ Managed by core \S+ \(ideal-agentic-env\)\. \/core:update refreshes this file/);
  assert.deepEqual(plan(root, { refresh: true }).filter((a) => a.action !== "skip"), []);
  write(root, { ".claude/ideal-agentic-env.json": { ...read(), quality: { coverage: { reports: ["x"] } } } });
  assert.deepEqual(plan(root).filter((a) => a.action !== "skip"), []);
  write(root, { ".claude/ideal-agentic-env.json": { verify: { full: [] }, quality: { coverage: { reports: ["x"] } } } });
  apply(root, plan(root, { refresh: true }));
  assert.equal(read().verify.full.length, 0, "an update does not put back a step the project removed");
  apply(root, plan(root));
  assert.deepEqual(read().quality, { coverage: { reports: ["x"] } });
  writeFileSync(join(root, CHECK), `${readFileSync(join(root, CHECK), "utf8")}// mine\n`);
  assert.match(plan(root, { refresh: true })[0].note, /edited by hand/);
});
