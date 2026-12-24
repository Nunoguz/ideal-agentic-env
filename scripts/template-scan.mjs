// Semgrep over the files the plugins ship as templates. They are stored as *.tmpl, so the security workflow of this
// repository never reads them, while in a consuming project they are plain files that governance's security
// workflow scans. This renders every template under its real name into a temporary folder and runs the same scan.
//
//   node scripts/template-scan.mjs                     render and scan (semgrep must be on PATH)
//   node scripts/template-scan.mjs --semgrep-version   print the version governance pins, for the install step
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PIN_SOURCE = "plugins/governance/skills/setup/templates/.github/workflows/security.yml.tmpl";

/** The Semgrep version consuming projects run. */
export function semgrepVersion(root = ROOT) {
  const version = /SEMGREP_VERSION:\s*"([\d.]+)"/.exec(readFileSync(path.join(root, PIN_SOURCE), "utf8"))?.[1];
  if (!version) throw new Error(`no SEMGREP_VERSION in ${PIN_SOURCE}`);
  return version;
}

/** Fill the placeholders so that every file parses; a placeholder on its own line leaves the line empty. */
export const fill = (text) => text.replace(/^[ \t]*\{\{[A-Z_]+\}\}[ \t]*$/gm, "").replace(/(?<!\$)\{\{[A-Z_]+\}\}/g, "placeholder");

// <plugin>--<skill>/<path in a project>. The source folders are not kept: Semgrep skips folders such as test/ by
// default, and "test" is also a skill name.
const targetName = (file) => file.replace(/\.tmpl$/, "").replace(/^([^/]+)\/(?:skills\/([^/]+)\/)?(?:templates\/)?/, (_, plugin, skill) => `${skill ? `${plugin}--${skill}` : plugin}/`);

// Semgrep picks a language by extension, not by shebang: without one, a hook such as .githooks/pre-push gets only
// the language-independent rules.
const INTERPRETERS = { node: ".mjs", sh: ".sh", bash: ".sh", python3: ".py" };
const scanName = (name, text) => (path.posix.extname(name) ? name : name + (INTERPRETERS[/^#!.*?(\w+)[ \t]*$/m.exec(text.split("\n", 1)[0])?.[1]] ?? ""));

// What must show up as scanned: code and workflows. Semgrep has no rules for most of the other templates.
const mustScan = (name, text) => /\.(?:mjs|cjs|js|jsx|ts|tsx|py|sh|ya?ml)$/.test(name) || text.startsWith("#!");

/** Write every plugins/**\/*.tmpl under its real name into outDir. Returns the names that have to be scanned. */
export function renderTemplates(root, outDir) {
  const plugins = path.join(root, "plugins");
  const required = [];
  for (const entry of readdirSync(plugins, { recursive: true })) {
    const file = entry.split(path.sep).join("/");
    if (!file.endsWith(".tmpl") || !statSync(path.join(plugins, file)).isFile()) continue;
    const text = fill(readFileSync(path.join(plugins, file), "utf8"));
    const name = scanName(targetName(file), text);
    const out = path.join(outDir, name);
    mkdirSync(path.dirname(out), { recursive: true });
    writeFileSync(out, text);
    if (mustScan(name, text)) required.push(name);
  }
  return required.sort();
}

/** Problems a zero exit code of Semgrep does not show: files it skipped or could not parse at all. */
export function coverageProblems(required, report) {
  const clean = (p) => p.split("\\").join("/").replace(/^\.\//, "");
  const scanned = new Set((report.paths?.scanned ?? []).map(clean));
  const problems = required.filter((name) => !scanned.has(name)).map((name) => `not scanned: ${name}`);
  // A partial parse (type is a list) skips a few lines, as it does in a consuming project; a whole-file syntax
  // error means a template or its rendering is broken.
  for (const error of report.errors ?? []) {
    if (typeof error.type === "string" && /syntax error/i.test(error.type)) problems.push(`not parsed: ${clean(error.path ?? "?")}`);
  }
  return problems;
}

function semgrep(cwd, reportFile) {
  const args = ["scan", "--config", "p/default", "--metrics=off", "--error", "--quiet", `--json-output=${reportFile}`];
  const result = spawnSync("semgrep", args, { cwd, stdio: "inherit" });
  if (result.error) throw new Error(`cannot run semgrep (${result.error.message}); install semgrep==${semgrepVersion()}`);
  return result.status ?? 1;
}

/** Render and scan. Returns the exit code; anything but a complete, clean scan is non-zero. */
export function scanTemplates({ root = ROOT, run = semgrep, log = console.log } = {}) {
  const work = mkdtempSync(path.join(tmpdir(), "template-scan-"));
  try {
    const project = path.join(work, "project");
    const required = renderTemplates(root, project);
    if (required.length === 0) {
      log("template scan: no script templates found under plugins/");
      return 1;
    }
    const reportFile = path.join(work, "report.json");
    const status = run(project, reportFile);
    const problems = coverageProblems(required, JSON.parse(readFileSync(reportFile, "utf8")));
    for (const problem of problems) log(`template scan: ${problem}`);
    log(`template scan: ${required.length} shipped scripts and workflows, semgrep exit ${status}`);
    return status || (problems.length ? 1 : 0);
  } finally {
    rmSync(work, { recursive: true, force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.includes("--semgrep-version")) console.log(semgrepVersion());
  else process.exitCode = scanTemplates();
}
