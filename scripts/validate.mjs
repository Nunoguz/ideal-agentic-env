#!/usr/bin/env node
// Structural validator for this marketplace. Zero dependencies (Node >= 20).
// Complements, not replaces, the official `claude plugin validate` (run in CI):
// it also enforces this repo's own conventions (README/CHANGELOG, name parity, no orphans).

import { existsSync, readFileSync, readdirSync, statSync } from "node:fs";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { checkPins } from "./pins.mjs";
import { checkShared } from "./shared.mjs";
import { PRODUCTS } from "../shared/support.mjs";

const NAME_RE = /^[a-z0-9][a-z0-9._-]*$/;
const KEBAB_RE = /^[a-z0-9]+(-[a-z0-9]+)*$/;
const SEMVER_RE = /^\d+\.\d+\.\d+(-[0-9A-Za-z.-]+)?$/;
const RESERVED_MARKETPLACE = new Set([
  "claude-plugins-official",
  "anthropic-marketplace",
  "claude-code-plugins",
  "life-sciences",
]);
const RESERVED_PLUGIN_EXACT = new Set(["claude", "anthropic", "claude-code", "claude-mods"]);
const RESERVED_PLUGIN_PREFIX = ["claude-", "anthropic-", "anthropics-", "cc-plugin-"];
const MAX_SKILL_DESCRIPTION = 1024;
// Always-on context budget (docs/PLAN.md §7). Every session of every project that enables a plugin pays
// for the name and description of each model-invocable skill and each agent; core also injects the
// constitution. ~4 characters per token. Raising a limit needs a justification in the PR.
export const MAX_ALWAYS_ON_TOKENS = 900;
export const MAX_CONSTITUTION_TOKENS = 1000;
const STACK_SKILLS = ["setup", "scaffold", "test", "upgrade-deps"];
// ADR-0014, ADR-0021: every plugin states the Claude Code it needs. `engines` is enforced from 2.1.323 on, and core's safety
// hooks rely on `"onFailure": "block"` (2.1.295) and core's skill-shell guard on `PreSkillShellCommand` (2.1.332), so
// the floor can never be lower than ENGINES_FLOOR. The CI pin of
// `claude plugin validate` must satisfy every floor, or CI would validate a version the plugins refuse to load in.
const ENGINES_FLOOR = "2.1.332";
const ENGINES_RE = /^>=(\d+\.\d+\.\d+)$/;
const CLI_PIN_RE = /@anthropic-ai\/claude-code@(\d+\.\d+\.\d+)/;
// The cloud plugin contract (docs/ADDING-A-CLOUD.md, templates/cloud-plugin/).
const CLOUD_SKILLS = ["setup", "deploy", "secrets", "iac", "observability", "cost-guard"];
const ECOSYSTEMS = ["npm", "dotnet", "jvm"];
const CI_KINDS = ["services", "steps", "after"];
const tokens = (chars) => Math.ceil(chars / 4);

export function validateRepo(root) {
  const errors = [];
  const warnings = [];
  const budget = {};
  const err = (where, msg) => errors.push(`${where}: ${msg}`);
  const warn = (where, msg) => warnings.push(`${where}: ${msg}`);

  const mpPath = join(root, ".claude-plugin", "marketplace.json");
  const mp = readJson(mpPath, err);
  if (!mp) return { errors, warnings };

  const MP = ".claude-plugin/marketplace.json";
  if (typeof mp.name !== "string" || !NAME_RE.test(mp.name)) err(MP, "name missing or invalid");
  else if (RESERVED_MARKETPLACE.has(mp.name) || mp.name.startsWith("claudeai-"))
    err(MP, `name "${mp.name}" is reserved`);
  if (!mp.owner || typeof mp.owner.name !== "string") err(MP, "owner.name is required");
  if (!mp.description) warn(MP, "description is missing");
  if (!Array.isArray(mp.plugins)) {
    err(MP, "plugins must be an array");
    return { errors, warnings };
  }

  const seen = new Set();
  const listedDirs = new Set();
  const hasCore = mp.plugins.some((p) => p?.name === "core");
  const cliPin = cliPinOf(root);
  mp.plugins.forEach((entry, i) => {
    const where = `${MP} plugins[${i}]${entry?.name ? ` (${entry.name})` : ""}`;
    validateEntry(root, entry, where, { err, warn, seen, listedDirs, budget, hasCore, cliPin });
  });

  const pluginsDir = join(root, "plugins");
  if (existsSync(pluginsDir)) {
    for (const dir of readdirSync(pluginsDir)) {
      if (!statSync(join(pluginsDir, dir)).isDirectory()) continue;
      if (!listedDirs.has(dir)) err(`plugins/${dir}`, "directory is not listed in marketplace.json");
    }
  }

  for (const e of checkShared(root)) errors.push(e);
  validateActionPins(root, err);
  validateShippedRegExp(root, err);
  for (const e of checkPins(root)) errors.push(e);
  validateLanguage(root, warn);

  return { errors, warnings, budget };
}

function validateEntry(root, entry, where, ctx) {
  const { err, warn, seen, listedDirs, budget, hasCore, cliPin } = ctx;
  if (!entry || typeof entry !== "object") return err(where, "entry must be an object");

  const { name, source } = entry;
  if (typeof name !== "string" || !KEBAB_RE.test(name)) err(where, "name must be kebab-case");
  else {
    if (RESERVED_PLUGIN_EXACT.has(name) || RESERVED_PLUGIN_PREFIX.some((p) => name.startsWith(p)))
      err(where, `name "${name}" is reserved`);
    if (seen.has(name)) err(where, `duplicate plugin name "${name}"`);
    seen.add(name);
  }
  if (!entry.description) warn(where, "description is missing");

  if (typeof source !== "string") return warn(where, "non-relative source; skipping local checks");
  if (!source.startsWith("./") || source.split("/").includes(".."))
    return err(where, `source "${source}" must start with ./ and must not contain ..`);

  const dir = resolve(root, source);
  if (!existsSync(dir)) return err(where, `source directory ${source} does not exist`);
  if (source.startsWith("./plugins/")) listedDirs.add(source.slice("./plugins/".length));

  const rel = source.slice(2);
  const manifest = readJson(join(dir, ".claude-plugin", "plugin.json"), err);
  if (!manifest) return;

  const mWhere = `${rel}/.claude-plugin/plugin.json`;
  if (manifest.name !== name) err(mWhere, `name "${manifest.name}" must equal marketplace entry name "${name}"`);
  if (entry.version !== undefined && manifest.version !== undefined)
    err(where, "version is set in both marketplace entry and plugin.json; keep it only in plugin.json");
  if (manifest.version === undefined) err(mWhere, "version is required by repo convention");
  else if (!SEMVER_RE.test(manifest.version)) err(mWhere, `version "${manifest.version}" is not semver`);
  if (!manifest.description) err(mWhere, "description is required by repo convention");
  validateEngines(manifest, mWhere, cliPin, err);
  // ADR-0014: core is the foundation (constitution, guards, project config), so every other plugin depends on it.
  // Claude Code then installs core with the plugin and refuses to disable core while a dependent is enabled.
  if (hasCore && name !== "core") {
    const deps = (manifest.dependencies ?? []).map((d) => (typeof d === "string" ? d.split("@")[0] : d?.name));
    if (!deps.includes("core")) err(mWhere, 'must list "core" in dependencies (ADR-0014)');
  }

  for (const f of ["README.md", "CHANGELOG.md"]) {
    if (!existsSync(join(dir, f))) err(rel, `${f} is required`);
  }
  // People choose a plugin by its README, so it also says where the plugin stops.
  if (existsSync(join(dir, "README.md")) && !/^## What it does not cover\b[^\n]*\n+- /m.test(readFileSync(join(dir, "README.md"), "utf8")))
    err(`${rel}/README.md`, 'needs a "## What it does not cover" section with a list: what a reader could expect and will not get');
  const changelog = join(dir, "CHANGELOG.md");
  if (manifest.version && existsSync(changelog)) {
    const text = readFileSync(changelog, "utf8");
    if (!text.includes(`## ${manifest.version}`))
      err(`${rel}/CHANGELOG.md`, `no "## ${manifest.version}" section for the current version`);
  }
  // Maturity (ADR-0012): 0.x is experimental and says so where people choose plugins; 1.x is stable.
  if (manifest.version && SEMVER_RE.test(manifest.version)) {
    const experimental = manifest.version.startsWith("0.");
    const tagged = /^\[experimental\]/.test(entry.description ?? "");
    const readme = existsSync(join(dir, "README.md")) ? readFileSync(join(dir, "README.md"), "utf8") : "";
    const status = (readme.match(/^> \*\*Status:\*\*.*$/m) ?? [""])[0];
    if (experimental && !tagged) err(where, `version ${manifest.version} is experimental (ADR-0012): start the description with "[experimental]"`);
    if (experimental && !/Experimental/.test(status)) err(`${rel}/README.md`, 'an experimental plugin needs a "> **Status:** Experimental, ..." line (ADR-0012)');
    if (!experimental && tagged) err(where, `version ${manifest.version} is stable (ADR-0012): drop "[experimental]" or go back to 0.x`);
    if (!experimental && !/Stable/.test(status)) err(`${rel}/README.md`, 'a stable plugin needs a "> **Status:** Stable, ..." line (ADR-0012)');
    const stated = statusVersion(status, manifest.version);
    if (status && stated) err(`${rel}/README.md`, stated);
  }
  if (existsSync(join(dir, "CLAUDE.md")))
    err(rel, "CLAUDE.md in a plugin root is never loaded; move instructions into a skill");

  validateHooks(dir, rel, err, warn);
  validateSkills(dir, rel, err);
  const dependsOnCore = (manifest.dependencies ?? []).some((d) => (typeof d === "string" ? d.split("@")[0] : d?.name) === "core");
  validateEvals(dir, rel, name, manifest.version, dependsOnCore, err);
  validateAgents(dir, rel, err);
  validateRoutines(root, dir, rel, err);
  validateStackContract(dir, rel, name, manifest.version, err);
  validateCloudContract(dir, rel, name, manifest.version, err);
  if (typeof name === "string") budget[name] = validateBudget(dir, rel, err);
}

const semverLess = (a, b) => {
  const [x, y] = [a, b].map((v) => v.split(".").map(Number));
  for (let i = 0; i < 3; i++) if (x[i] !== y[i]) return x[i] < y[i];
  return false;
};

/**
 * Everything in this repository is written in English (CLAUDE.md). Turkish may stay where it is the point: inside
 * quotes, backticks or parentheses (trigger phrases, the confirmation phrase, a Turkish legal term beside its English
 * name), in eval prompts (they prove Turkish requests trigger skills) and in dated plans, which are a record. Returns
 * the 1-based line numbers of prose that still reads as Turkish.
 */
export function turkishProse(text) {
  const lines = [];
  text.split(/\r?\n/).forEach((line, i) => {
    const prose = line
      .replace(/`[^`]*`/g, "")
      .replace(/"[^"]*"|“[^”]*”/g, "")
      .replace(/\([^)]*\)/g, "")
      .replace(/VERBİS/g, "");
    if (/[çğıöşüÇĞİÖŞÜ]/.test(prose) || /(^|[^\p{L}])(ve|ile|bir|için|olarak|değil|veya|gibi|yalnız)(?![\p{L}])/iu.test(prose)) lines.push(i + 1);
  });
  return lines;
}

const LANGUAGE_SKIP = new Set([".git", ".claude", "node_modules"]);
function validateLanguage(root, warn) {
  const walk = (d, rel) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => {
      if (LANGUAGE_SKIP.has(e.name)) return [];
      const r = rel ? `${rel}/${e.name}` : e.name;
      return e.isDirectory() ? walk(join(d, e.name), r) : [r];
    });
  for (const rel of walk(root, "")) {
    if (!/\.md(\.tmpl)?$/.test(rel) || /^docs\/plans\//.test(rel) || /^plugins\/[^/]+\/evals(?:-output)?\//.test(rel)) continue;
    const lines = turkishProse(readFileSync(join(root, rel), "utf8"));
    if (lines.length) warn(rel, `Turkish text on line ${lines.slice(0, 5).join(", ")}${lines.length > 5 ? ", …" : ""}; write it in English (CLAUDE.md)`);
  }
}

/** The Claude Code version CI runs `claude plugin validate` with (.github/workflows/validate.yml), if any. */
/**
 * The README status line names the plugin's version: exactly, or as "<major>.x" for a stable plugin. Returns the
 * problem, or null. A stale line tells readers a version that is not the one they install.
 */
export function statusVersion(status, version) {
  const m = /^> \*\*Status:\*\* (?:Stable|Experimental), (\d+)\.(x|\d+\.\d+)\b/.exec(status);
  const major = version.split(".")[0];
  const ways = major === "0" ? `"${version}"` : `"${version}" or "${major}.x"`;
  if (!m) return `the status line must name the version: ${ways}`;
  const named = `${m[1]}.${m[2]}`;
  const ok = m[2] === "x" ? major !== "0" && m[1] === major : named === version;
  return ok ? null : `the status line names ${named}, but plugin.json says ${version}: write ${ways}`;
}

/**
 * Scheduled tasks and /loop ask before running a skill that declares allowed-tools or hooks (Claude Code 2.1.325),
 * so a routine template that uses a skill must list `Skill(<plugin>:<skill>)` under its permissions.
 */
function validateRoutines(root, dir, rel, err) {
  const plugins = new Set(existsSync(join(root, "plugins")) ? readdirSync(join(root, "plugins")) : []);
  const walk = (d) =>
    readdirSync(d, { withFileTypes: true }).flatMap((e) => (e.isDirectory() ? walk(join(d, e.name)) : [join(d, e.name)]));
  for (const file of walk(dir).filter((f) => /[\\/]docs[\\/]routines[\\/][^\\/]+\.md\.tmpl$/.test(f))) {
    const text = readFileSync(file, "utf8");
    const where = `${rel}/${file.slice(dir.length + 1).replace(/\\/g, "/")}`;
    for (const problem of routineSkillProblems(text, plugins)) err(where, problem);
  }
}

/**
 * Skills a routine uses (`plugin:skill` in backticks) that its permissions do not allow. A slash command
 * (`/plugin:skill`) is something a person types, such as an update the report recommends, so it does not count.
 */
export function routineSkillProblems(text, plugins) {
  const perms = (/\*\*Permissions[^*]*\*\*([\s\S]*?)(?=\n- \*\*|\n\n|$)/.exec(text) ?? ["", ""])[1];
  const used = new Set();
  for (const m of text.replace(perms, "").matchAll(/`([a-z0-9-]+):([a-z0-9-]+)`/g)) {
    if (plugins.has(m[1])) used.add(`${m[1]}:${m[2]}`);
  }
  return [...used]
    .filter((s) => !perms.includes(`Skill(${s})`))
    .map((s) => `the routine uses the ${s} skill: list \`Skill(${s})\` under Permissions (Claude Code 2.1.325)`);
}

function cliPinOf(root) {
  const p = join(root, ".github", "workflows", "validate.yml");
  return existsSync(p) ? (readFileSync(p, "utf8").match(CLI_PIN_RE) ?? [])[1] ?? null : null;
}

function validateEngines(manifest, where, cliPin, err) {
  const range = manifest.engines?.["claude-code"];
  const floor = typeof range === "string" ? (range.match(ENGINES_RE) ?? [])[1] : undefined;
  if (!floor) return err(where, `engines["claude-code"] must be ">=X.Y.Z" (ADR-0014), found ${JSON.stringify(range)}`);
  if (semverLess(floor, ENGINES_FLOOR)) err(where, `engines floor ${floor} is below ${ENGINES_FLOOR}, which enforces engines and onFailure (ADR-0014)`);
  if (cliPin && semverLess(cliPin, floor)) err(where, `engines floor ${floor} is newer than the Claude Code that CI validates with (${cliPin}); raise the pin in .github/workflows/validate.yml`);
}

/** Always-on tokens: model-invocable skills and agents (name + description), plus core's constitution. */
export function alwaysOnCost(dir) {
  let chars = 0;
  const skillsDir = join(dir, "skills");
  if (existsSync(skillsDir)) {
    for (const skill of readdirSync(skillsDir)) {
      const file = join(skillsDir, skill, "SKILL.md");
      if (!existsSync(file)) continue;
      const fm = frontmatter(readFileSync(file, "utf8")) ?? {};
      if (fm["disable-model-invocation"] === "true") continue;
      chars += (fm.name ?? "").length + (fm.description ?? "").length;
    }
  }
  const agentsDir = join(dir, "agents");
  if (existsSync(agentsDir)) {
    for (const f of readdirSync(agentsDir).filter((x) => x.endsWith(".md"))) {
      const fm = frontmatter(readFileSync(join(agentsDir, f), "utf8")) ?? {};
      chars += (fm.name ?? "").length + (fm.description ?? "").length;
    }
  }
  const constitution = join(dir, "constitution.md");
  return { descriptions: tokens(chars), constitution: existsSync(constitution) ? tokens(readFileSync(constitution, "utf8").length) : 0 };
}

function validateBudget(dir, rel, err) {
  const cost = alwaysOnCost(dir);
  if (cost.descriptions > MAX_ALWAYS_ON_TOKENS)
    err(rel, `always-on skill and agent descriptions cost ~${cost.descriptions} tokens (limit ${MAX_ALWAYS_ON_TOKENS}); shorten descriptions or mark user-only skills disable-model-invocation`);
  if (cost.constitution > MAX_CONSTITUTION_TOKENS) err(`${rel}/constitution.md`, `~${cost.constitution} tokens (limit ${MAX_CONSTITUTION_TOKENS})`);
  return cost;
}

// The stack contract (ADR-0006): <plugin>/stack.json, applied by the shared setup script.
// Skeleton plugins (0.0.x, nothing shipped yet) are exempt until their first real release.
function validateStackContract(dir, rel, name, version, err) {
  const isStack = typeof name === "string" && name.startsWith("stack-") && !String(version).startsWith("0.0.");
  const file = join(dir, "stack.json");
  if (!existsSync(file)) {
    if (isStack) err(rel, "stack plugins need a stack.json contract (ADR-0006)");
    return;
  }
  const where = `${rel}/stack.json`;
  const c = readJson(file, err);
  if (!c) return;
  const profiles = Object.entries(c.profiles ?? {});
  if (!profiles.length) err(where, "profiles must be a non-empty object");
  else if (profiles.every(([, p]) => p?.companion)) err(where, "at least one profile must not be a companion, or none ever applies");
  if (c.ecosystem !== undefined && !ECOSYSTEMS.includes(c.ecosystem)) err(where, `ecosystem must be one of ${ECOSYSTEMS.join(", ")}`);
  const used = new Set();
  for (const [p, prof] of profiles) {
    const pw = `${where} profiles.${p}`;
    if (!prof || typeof prof !== "object") {
      err(pw, "must be an object");
      continue;
    }
    if (prof.scope !== undefined && !["package", "repo"].includes(prof.scope)) err(pw, 'scope must be "package" or "repo"');
    if (prof.ecosystem !== undefined && !ECOSYSTEMS.includes(prof.ecosystem)) err(pw, `ecosystem must be one of ${ECOSYSTEMS.join(", ")}`);
    if (prof.companion !== undefined && typeof prof.companion !== "boolean") err(pw, "companion must be true or false");
    if (!Array.isArray(prof.paths) || prof.paths.some((g) => typeof g !== "string")) err(pw, "paths must be an array of globs");
    if (!Array.isArray(prof.rules)) err(pw, "rules must be an array");
    for (const r of prof.rules ?? []) {
      used.add(r);
      if (!existsSync(join(dir, "rules", r))) err(pw, `rule rules/${r} does not exist`);
    }
    if ((prof.rules ?? []).length && !(prof.paths ?? []).length) err(pw, "a profile with rules needs paths, or its rules never load");
  }
  if (existsSync(join(dir, "rules")))
    for (const r of readdirSync(join(dir, "rules")).filter((f) => f.endsWith(".md"))) if (!used.has(r)) err(`${rel}/rules/${r}`, "not used by any profile in stack.json");
  for (const f of c.format ?? []) if (typeof f?.glob !== "string" || typeof f?.run !== "string" || !f.run.includes("{file}")) err(where, "format entries need glob and a run command containing {file}");
  for (const stage of ["fast", "full"])
    for (const s of c.verify?.[stage] ?? []) {
      const platformRun = s?.run && typeof s.run === "object" && typeof s.run.posix === "string" && typeof s.run.win32 === "string";
      if (typeof s?.name !== "string" || (typeof s.run !== "string" && !platformRun && typeof s.script !== "string")) err(where, `verify.${stage} entries need name and run (a string or { posix, win32 }) or script`);
      if (s?.profiles !== undefined && (!Array.isArray(s.profiles) || s.profiles.some((n) => !(n in (c.profiles ?? {}))))) err(where, `verify.${stage} ${s?.name}: profiles must list profiles of this contract`);
    }
  for (const d of Array.isArray(c.dependabot) ? c.dependabot : c.dependabot ? [c.dependabot] : [])
  {
    if (typeof d?.ecosystem !== "string" || !Array.isArray(d.lockfiles)) err(where, "dependabot entries need ecosystem and lockfiles");
    if (d?.ignore !== undefined && (!Array.isArray(d.ignore) || d.ignore.some((n) => typeof n !== "string" || !/^[@A-Za-z0-9*][\w.*/@-]*$/.test(n)))) err(where, "dependabot ignore must list dependency names or * patterns");
    if (d?.ignoreNote !== undefined && (typeof d.ignoreNote !== "string" || /[\r\n]/.test(d.ignoreNote))) err(where, "dependabot ignoreNote must be one line of text");
  }
  if (c.templates && !existsSync(join(dir, "skills", "setup", "templates"))) err(where, "templates is set but skills/setup/templates/ does not exist");
  for (const [n, o] of Object.entries(c.optional ?? {}))
    if (typeof o?.dir !== "string" || !existsSync(join(dir, o.dir))) err(where, `optional.${n} needs a dir that exists in the plugin`);
  for (const [rel, names] of Object.entries(c.templateProfiles ?? {})) {
    if (!existsSync(join(dir, "skills", "setup", "templates", `${rel}.tmpl`))) err(where, `templateProfiles names ${rel}, but skills/setup/templates/${rel}.tmpl does not exist`);
    if (!Array.isArray(names) || !names.length || names.some((n) => !(n in (c.profiles ?? {})))) err(where, `templateProfiles.${rel} must list profiles of this contract`);
  }
  validateCiFragments(dir, rel, where, c.ci, err);
  for (const h of c.hints ?? []) if (typeof h?.note !== "string" || !h.when || typeof h.when !== "object") err(where, "hints entries need when (a condition) and note");
  for (const h of c.hints ?? []) for (const [n, v] of Object.entries(h?.when?.dependencyMajor ?? {})) if (!/^(>=|<)?\d+$/.test(String(v))) err(where, `hints: dependencyMajor ${n} must be "N", ">=N" or "<N", not ${JSON.stringify(v)}`);
  if (c.support !== undefined && (!Array.isArray(c.support) || c.support.some((n) => !(n in PRODUCTS)))) err(where, `support must list products of shared/support.mjs: ${Object.keys(PRODUCTS).join(", ")}`);
  validateGuards(c.config?.guardedCommands, where, err);
  for (const [p, prof] of profiles) validateGuards(prof?.config?.guardedCommands, `${where} profiles.${p}`, err);

  const setup = join(dir, "skills", "setup", "SKILL.md");
  if (!existsSync(setup)) err(rel, "a plugin with stack.json needs skills/setup");
  else if (frontmatter(readFileSync(setup, "utf8"))?.["disable-model-invocation"] !== "true") err(`${rel}/skills/setup/SKILL.md`, "setup changes the project; set disable-model-invocation: true");
  if (!existsSync(join(dir, "skills", "setup", "scripts", "setup.mjs"))) err(rel, "skills/setup/scripts/setup.mjs is missing; list it in shared/manifest.json and run npm run sync");
  if (isStack) {
    for (const s of STACK_SKILLS) if (!existsSync(join(dir, "skills", s, "SKILL.md"))) err(rel, `stack plugins need the ${s} skill (ADR-0006)`);
    if (!existsSync(join(dir, ".lsp.json"))) err(rel, "stack plugins need a .lsp.json (ADR-0006)");
    if (typeof c.lsp?.binary !== "string") err(where, "stack plugins declare lsp.binary so setup can check it");
  }
}

// A released cloud-* plugin ships the five cloud skills and guards its provider's destructive commands.
function validateCloudContract(dir, rel, name, version, err) {
  if (typeof name !== "string" || !name.startsWith("cloud-") || String(version).startsWith("0.0.")) return;
  for (const s of CLOUD_SKILLS) if (!existsSync(join(dir, "skills", s, "SKILL.md"))) err(rel, `cloud plugins need the ${s} skill (docs/ADDING-A-CLOUD.md)`);
  let contract = null;
  try {
    contract = JSON.parse(readFileSync(join(dir, "stack.json"), "utf8"));
  } catch {
    return err(rel, "cloud plugins need a stack.json with the guarded commands");
  }
  const guards = contract?.config?.guardedCommands;
  if (!Array.isArray(guards) || !guards.length) err(`${rel}/stack.json`, "a released cloud plugin lists its provider's destructive commands in config.guardedCommands");
}

// guardedCommands (any plugin's stack.json, contract-wide or per profile): setup copies them into the project config and
// core's shell-guard compiles each pattern case-insensitively. loadConfig drops a pattern longer than 300 characters, and
// shell-guard skips an invalid one, so either mistake would silently remove the guard in every project.
function validateGuards(guards, where, err) {
  if (guards === undefined) return;
  if (!Array.isArray(guards)) return err(where, "config.guardedCommands must be an array");
  for (const g of guards) {
    if (typeof g?.pattern !== "string" || !["ask", "confirm", "deny"].includes(g?.decision) || typeof g?.reason !== "string") {
      err(where, "guardedCommands entries need pattern, decision (ask, confirm or deny) and reason");
      continue;
    }
    if (g.pattern.length > 300) err(where, `guardedCommands pattern ${g.pattern.slice(0, 40)}… is longer than 300 characters; core's config loader drops it`);
    try {
      new RegExp(g.pattern, "i"); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- validating a repo-owned pattern
    } catch {
      err(where, `guardedCommands pattern ${g.pattern} is not a valid regular expression`);
    }
  }
}

// CI fragments (ADR-0010) are shipped workflow content: actions pinned to a SHA (checked with the
// workflows) and container images pinned to a digest, because a tag can be repointed too.
export function unpinnedImages(text) {
  return text
    .split(/\r?\n/)
    .map((line, i) => ({ image: /^\s*image:\s*["']?([^"'\s#]+)/.exec(line)?.[1], line: i + 1 }))
    .filter(({ image }) => image && !/@sha256:[0-9a-f]{64}$/.test(image));
}

function validateCiFragments(dir, rel, where, ci, err) {
  if (ci === undefined) return;
  if (!ci || typeof ci !== "object" || Array.isArray(ci)) return err(where, "ci must be an object");
  for (const [kind, entries] of Object.entries(ci)) {
    if (!CI_KINDS.includes(kind)) {
      err(where, `ci.${kind} is unknown; use ${CI_KINDS.join(", ")}`);
      continue;
    }
    for (const e of Array.isArray(entries) ? entries : []) {
      if (typeof e?.file !== "string" || !e.file.startsWith("ci/") || !e.file.endsWith(".yml")) {
        err(where, `ci.${kind} entries need a file under ci/ ending in .yml`);
        continue;
      }
      const path = join(dir, e.file);
      if (!existsSync(path)) {
        err(where, `ci.${kind}: ${e.file} does not exist`);
        continue;
      }
      const text = readFileSync(path, "utf8");
      if (kind === "services" && !/^[A-Za-z0-9_-]+:\s*$/m.test(text.split(/\r?\n/).find((l) => l && !l.startsWith("#")) ?? "")) err(`${rel}/${e.file}`, "a services fragment starts with the service name (name:)");
      if (kind !== "services" && !/^- /m.test(text)) err(`${rel}/${e.file}`, "a steps fragment is a list of steps (- uses: / - run:)");
      for (const { image, line } of unpinnedImages(text)) err(`${rel}/${e.file}:${line}`, `image "${image}" is not pinned to a sha256 digest`);
    }
  }
}

// Tags and branches can be repointed by an action's owner, so every `uses:` in this repo's workflows and
// in the workflow templates we ship is pinned to a full commit SHA (Dependabot keeps the pins current).
const USES_RE = /^\s*-?\s*uses:\s*["']?([^"'\s#]+)/;
export function unpinnedActions(text) {
  return text
    .split(/\r?\n/)
    .map((line, i) => ({ ref: USES_RE.exec(line)?.[1], line: i + 1 }))
    .filter(({ ref }) => ref && !ref.startsWith("./") && !ref.startsWith("docker://") && !/@[0-9a-f]{40}$/.test(ref));
}

function workflowFiles(root) {
  const out = [];
  const wf = join(root, ".github", "workflows");
  if (existsSync(wf)) for (const f of readdirSync(wf)) if (/\.ya?ml$/.test(f)) out.push(join(".github", "workflows", f));
  const visit = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const child = join(rel, e.name);
      if (e.isDirectory()) visit(child);
      else if ((/\.ya?ml\.tmpl$/.test(e.name) && /[\\/]workflows[\\/]/.test(child)) || (/\.ya?ml$/.test(e.name) && /^plugins[\\/][^\\/]+[\\/]ci[\\/]/.test(child))) out.push(child);
    }
  };
  if (existsSync(join(root, "plugins"))) visit("plugins");
  return out;
}

function validateActionPins(root, err) {
  for (const rel of workflowFiles(root)) {
    for (const { ref, line } of unpinnedActions(readFileSync(join(root, rel), "utf8")))
      err(`${rel.replace(/\\/g, "/")}:${line}`, `action "${ref}" is not pinned to a full commit SHA`);
  }
}

// Scripts we install into projects (`skills/*/templates/**/*.mjs.tmpl`) run under governance's semgrep `p/default`
// scan, which blocks a RegExp built from a non-literal. Each such line carries a `nosemgrep` with the rule id and a
// reason after `--`, or the project's CI turns red on first setup (stack-web's bundle-budget did, found in the C7 trial).
const NOSEMGREP_REGEXP = /nosemgrep:\s*javascript\.lang\.security\.audit\.detect-non-literal-regexp\.detect-non-literal-regexp\s+--\s+\S/;
export function unannotatedRegExp(text) {
  return text
    .split(/\r?\n/)
    .map((src, i) => ({ src, line: i + 1 }))
    .filter(({ src }) => /\bnew RegExp\(\s*[^"'\s/)]/.test(src) && !NOSEMGREP_REGEXP.test(src))
    .map(({ line }) => line);
}

function validateShippedRegExp(root, err) {
  if (!existsSync(join(root, "plugins"))) return;
  const visit = (rel) => {
    for (const e of readdirSync(join(root, rel), { withFileTypes: true })) {
      const child = join(rel, e.name);
      if (e.isDirectory()) visit(child);
      else if (/\.m?js\.tmpl$/.test(e.name) && /[\\/]templates[\\/]/.test(child))
        for (const line of unannotatedRegExp(readFileSync(join(root, child), "utf8")))
          err(`${child.replace(/\\/g, "/")}:${line}`, "RegExp built from a non-literal; semgrep p/default blocks it in the project's CI. Add `// nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- <why it is safe>`");
    }
  };
  visit("plugins");
}

function validateHooks(dir, rel, err, warn) {
  const p = join(dir, "hooks", "hooks.json");
  if (!existsSync(p)) return;
  const hooks = readJson(p, err);
  if (!hooks) return;
  const where = `${rel}/hooks/hooks.json`;
  if (!hooks.hooks || typeof hooks.hooks !== "object")
    return err(where, 'must wrap the event map in a top-level "hooks" key');
  for (const [event, groups] of Object.entries(hooks.hooks)) {
    if (!Array.isArray(groups)) {
      err(where, `${event} must be an array`);
      continue;
    }
    for (const group of groups) {
      for (const h of group.hooks ?? []) {
        if (h.type === "command" && typeof h.command === "string") {
          if (/(^|[^"])\$\{CLAUDE_PLUGIN_ROOT\}/.test(h.command))
            warn(where, `${event}: quote \${CLAUDE_PLUGIN_ROOT} in shell-form commands`);
        }
      }
    }
  }
}

function validateSkills(dir, rel, err) {
  const skillsDir = join(dir, "skills");
  if (!existsSync(skillsDir)) return;
  for (const skill of readdirSync(skillsDir)) {
    const skillDir = join(skillsDir, skill);
    if (!statSync(skillDir).isDirectory()) continue;
    const where = `${rel}/skills/${skill}/SKILL.md`;
    const file = join(skillDir, "SKILL.md");
    if (!existsSync(file)) {
      err(where, "missing");
      continue;
    }
    const fm = frontmatter(readFileSync(file, "utf8"));
    if (!fm) {
      err(where, "missing YAML frontmatter");
      continue;
    }
    if (fm.name !== skill) err(where, `frontmatter name "${fm.name}" must equal directory "${skill}"`);
    if (!fm.description) err(where, "frontmatter description is required");
    else if (fm.description.length > MAX_SKILL_DESCRIPTION)
      err(where, `description exceeds ${MAX_SKILL_DESCRIPTION} characters`);
    yamlScalarRisk(fm, where, err);
  }
}

/** Skill names that a grader in evals/<case>/graders/ proves were invoked (tool_used on Skill, not a "never" check). */
export function evaluatedSkills(dir, plugin) {
  const evalsDir = join(dir, "evals");
  const found = new Set();
  if (!existsSync(evalsDir)) return found;
  const skillsDir = join(dir, "skills");
  const skills = existsSync(skillsDir) ? readdirSync(skillsDir) : [];
  for (const c of readdirSync(evalsDir)) {
    const graders = join(evalsDir, c, "graders");
    if (c === "results" || !existsSync(graders) || !existsSync(join(evalsDir, c, "prompt.md"))) continue;
    for (const g of readdirSync(graders).filter((f) => f.endsWith(".md"))) {
      const fm = frontmatter(readFileSync(join(graders, g), "utf8")) ?? {};
      if (fm.type !== "tool_used" || fm.tool !== "Skill" || !fm.input_match || fm.max === "0") continue;
      let re;
      try {
        re = new RegExp(fm.input_match); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- the pattern comes from this repo's own eval files, matched against a short fixed string
      } catch {
        continue;
      }
      for (const s of skills) if (re.test(JSON.stringify({ skill: `${plugin}:${s}` }))) found.add(s);
    }
  }
  return found;
}

// ADR-0015 (PLAN §5): no model-invocable skill ships without an eval case that proves it triggers.
// Running the cases costs model calls (scripts/evals.mjs); this structural check is free and runs in CI.
// Skeleton plugins (0.0.x) are exempt until their first release.
function validateEvals(dir, rel, name, version, dependsOnCore, err) {
  if (typeof name !== "string" || String(version).startsWith("0.0.")) return;
  // An eval session loads only the plugins a case lists, and a plugin whose dependency is missing does not load
  // at all: every case of a plugin that depends on core must load core too, or its skills silently never run.
  for (const suite of ["evals", "evals-output"]) {
    const evalsDir = join(dir, suite);
    if (!existsSync(evalsDir)) continue;
    for (const c of readdirSync(evalsDir)) {
      const prompt = join(evalsDir, c, "prompt.md");
      if (!existsSync(prompt)) continue;
      const listed = (frontmatter(readFileSync(prompt, "utf8")) ?? {}).plugins ?? "";
      if (!listed.includes('"../.."')) err(`${rel}/${suite}/${c}/prompt.md`, 'set plugins: ["../.."] so the case loads this plugin when scripts/evals.mjs runs it from plugins/ (ADR-0015)');
      if (dependsOnCore && !listed.includes('"../../../core"')) err(`${rel}/${suite}/${c}/prompt.md`, 'add "../../../core" to plugins: this plugin depends on core and does not load without it (ADR-0015)');
    }
  }
  const skillsDir = join(dir, "skills");
  if (!existsSync(skillsDir)) return;
  const covered = evaluatedSkills(dir, name);
  for (const skill of readdirSync(skillsDir)) {
    const file = join(skillsDir, skill, "SKILL.md");
    if (!existsSync(file)) continue;
    const fm = frontmatter(readFileSync(file, "utf8")) ?? {};
    if (fm["disable-model-invocation"] === "true") continue;
    if (!covered.has(skill)) err(`${rel}/skills/${skill}`, `model-invocable skill has no eval case: add evals/<case>/ with a tool_used grader on Skill matching "${name}:${skill}" (ADR-0015)`);
  }
}

function validateAgents(dir, rel, err) {
  const agentsDir = join(dir, "agents");
  if (!existsSync(agentsDir)) return;
  for (const file of readdirSync(agentsDir).filter((f) => f.endsWith(".md"))) {
    const where = `${rel}/agents/${file}`;
    const fm = frontmatter(readFileSync(join(agentsDir, file), "utf8"));
    if (!fm) {
      err(where, "missing YAML frontmatter");
      continue;
    }
    if (fm.name !== file.replace(/\.md$/, "")) err(where, "frontmatter name must equal file name");
    if (!fm.description) err(where, "frontmatter description is required");
    yamlScalarRisk(fm, where, err);
  }
}

// In an unquoted YAML value " #" starts a comment (the rest is silently dropped) and ": " is a syntax
// error. Our minimal reader would not notice, but Claude Code's YAML parser would.
function yamlScalarRisk(fm, where, err) {
  for (const [key, value] of Object.entries(fm.__raw ?? {})) {
    if (/^["']/.test(value)) continue;
    if (/\s#/.test(value)) err(where, `${key}: unquoted " #" starts a YAML comment and cuts the value; rephrase or quote it`);
    else if (/:\s/.test(value)) err(where, `${key}: unquoted ": " is invalid YAML; rephrase or quote it`);
  }
}

// Minimal frontmatter reader: top-level `key: value` pairs, quoted or plain, single line.
export function frontmatter(text) {
  const m = /^---\r?\n([\s\S]*?)\r?\n---/.exec(text);
  if (!m) return null;
  const out = {};
  const raw = {};
  for (const line of m[1].split(/\r?\n/)) {
    const kv = /^([A-Za-z0-9_-]+):\s*(.*)$/.exec(line);
    if (!kv) continue;
    raw[kv[1]] = kv[2];
    out[kv[1]] = kv[2].replace(/^(["'])(.*)\1$/, "$2").trim();
  }
  Object.defineProperty(out, "__raw", { value: raw, enumerable: false });
  return out;
}

function readJson(path, err) {
  if (!existsSync(path)) {
    err(path, "file not found");
    return null;
  }
  try {
    return JSON.parse(readFileSync(path, "utf8"));
  } catch (e) {
    err(path, `invalid JSON (${e.message})`);
    return null;
  }
}

const isMain = process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url);
if (isMain) {
  const root = resolve(process.argv[2] ?? join(fileURLToPath(import.meta.url), "..", ".."));
  const { errors, warnings, budget } = validateRepo(root);
  const cost = Object.entries(budget)
    .filter(([, c]) => c.descriptions || c.constitution)
    .map(([n, c]) => `${n} ${c.descriptions}${c.constitution ? `+${c.constitution}` : ""}`);
  console.log(`always-on tokens (descriptions[+constitution], limit ${MAX_ALWAYS_ON_TOKENS}): ${cost.join(", ")}`);
  for (const w of warnings) console.warn(`warning  ${w}`);
  for (const e of errors) console.error(`error    ${e}`);
  console.log(errors.length ? `\nValidation failed: ${errors.length} error(s), ${warnings.length} warning(s)` : `Validation passed (${warnings.length} warning(s))`);
  process.exit(errors.length ? 1 : 0);
}
