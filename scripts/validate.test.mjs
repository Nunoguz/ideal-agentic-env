import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { validateRepo, frontmatter, unpinnedActions, statusVersion, routineSkillProblems, turkishProse, unannotatedRegExp } from "./validate.mjs";

const REPO_ROOT = resolve(fileURLToPath(import.meta.url), "..", "..");

function fixture({ marketplace, plugins = {} }) {
  const root = mkdtempSync(join(tmpdir(), "iae-validate-"));
  mkdirSync(join(root, ".claude-plugin"));
  writeFileSync(join(root, ".claude-plugin", "marketplace.json"), JSON.stringify(marketplace));
  for (const [name, files] of Object.entries(plugins)) {
    for (const [rel, content] of Object.entries(files)) {
      const p = join(root, "plugins", name, rel);
      mkdirSync(resolve(p, ".."), { recursive: true });
      writeFileSync(p, typeof content === "string" ? content : JSON.stringify(content));
    }
  }
  return root;
}

const ENGINES = { "claude-code": ">=2.1.332" };

const SCOPE = "\n## What it does not cover\n\n- x\n";

const okPlugin = (name, extra = {}) => ({
  ".claude-plugin/plugin.json": { name, version: "1.0.0", description: "d", engines: ENGINES },
  "README.md": `# r\n\n> **Status:** Stable, 1.0.0.\n${SCOPE}`,
  "CHANGELOG.md": "## 1.0.0\n",
  ...extra,
});

const mp = (plugins, overrides = {}) => ({
  name: "test-mp",
  description: "d",
  owner: { name: "o" },
  plugins,
  ...overrides,
});

function run(spec) {
  const root = fixture(spec);
  try {
    return validateRepo(root);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
}

test("this repository passes validation", () => {
  const { errors } = validateRepo(REPO_ROOT);
  assert.deepEqual(errors, []);
});

test("valid minimal marketplace passes", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a", description: "d" }]),
    plugins: { a: okPlugin("a") },
  });
  assert.deepEqual(errors, []);
});

test("reserved marketplace and plugin names are rejected", () => {
  const { errors } = run({
    marketplace: mp([{ name: "claude-x", source: "./plugins/claude-x" }], { name: "claude-code-plugins" }),
    plugins: { "claude-x": okPlugin("claude-x") },
  });
  assert.ok(errors.some((e) => e.includes('"claude-code-plugins" is reserved')));
  assert.ok(errors.some((e) => e.includes('"claude-x" is reserved')));
});

test("manifest name must equal entry name", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("b") },
  });
  assert.ok(errors.some((e) => e.includes("must equal marketplace entry name")));
});

test("version in both entry and plugin.json is rejected", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a", version: "1.0.0" }]),
    plugins: { a: okPlugin("a") },
  });
  assert.ok(errors.some((e) => e.includes("set in both")));
});

test("source escaping the root is rejected", () => {
  const { errors } = run({ marketplace: mp([{ name: "a", source: "./plugins/../x" }]) });
  assert.ok(errors.some((e) => e.includes("must not contain ..")));
});

test("unlisted plugin directory is an orphan", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a"), b: okPlugin("b") },
  });
  assert.ok(errors.some((e) => e.includes("plugins/b") && e.includes("not listed")));
});

test("changelog must contain the current version", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a", { "CHANGELOG.md": "## 0.9.0\n" }) },
  });
  assert.ok(errors.some((e) => e.includes('"## 1.0.0"')));
});

test("CLAUDE.md inside a plugin is rejected", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a", { "CLAUDE.md": "x" }) },
  });
  assert.ok(errors.some((e) => e.includes("never loaded")));
});

test("hooks.json without top-level hooks key is rejected", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a", { "hooks/hooks.json": { PreToolUse: [] } }) },
  });
  assert.ok(errors.some((e) => e.includes('top-level "hooks" key')));
});

test("unquoted CLAUDE_PLUGIN_ROOT warns", () => {
  const hooks = { hooks: { Stop: [{ hooks: [{ type: "command", command: "${CLAUDE_PLUGIN_ROOT}/x.sh" }] }] } };
  const { warnings } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a", { "hooks/hooks.json": hooks }) },
  });
  assert.ok(warnings.some((w) => w.includes("quote")));
});

test("skill frontmatter name must match directory", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a", { "skills/plan/SKILL.md": "---\nname: other\ndescription: x\n---\n" }) },
  });
  assert.ok(errors.some((e) => e.includes('must equal directory "plan"')));
});

test("frontmatter parses quoted and plain values", () => {
  assert.deepEqual(frontmatter('---\nname: plan\ndescription: "Use when: planning"\n---\nbody'), {
    name: "plan",
    description: "Use when: planning",
  });
  assert.equal(frontmatter("no frontmatter"), null);
});

test("shared files must match their vendored copies", () => {
  const root = fixture({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: { a: okPlugin("a", { "hooks/lib/x.mjs": "export const x = 2;\n" }) },
  });
  try {
    mkdirSync(join(root, "shared"));
    writeFileSync(join(root, "shared", "x.mjs"), "export const x = 1;\n");
    writeFileSync(join(root, "shared", "manifest.json"), JSON.stringify({ files: { "x.mjs": ["plugins/a/hooks/lib/x.mjs", "plugins/a/missing.mjs"] } }));
    const { errors } = validateRepo(root);
    assert.ok(errors.some((e) => e.includes("plugins/a/hooks/lib/x.mjs") && e.includes("differs")));
    assert.ok(errors.some((e) => e.includes("plugins/a/missing.mjs") && e.includes("missing copy")));
    writeFileSync(join(root, "plugins", "a", "hooks", "lib", "x.mjs"), "export const x = 1;\r\n");
    writeFileSync(join(root, "plugins", "a", "missing.mjs"), "export const x = 1;\n");
    assert.deepEqual(validateRepo(root).errors, [], "CRLF checkouts are not drift");
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("unquoted YAML comment markers and colons in frontmatter are rejected", () => {
  const { errors } = run({
    marketplace: mp([{ name: "a", source: "./plugins/a" }]),
    plugins: {
      a: okPlugin("a", {
        "skills/take/SKILL.md": "---\nname: take\ndescription: Use when the user says take issue #N\n---\n",
        "skills/other/SKILL.md": "---\nname: other\ndescription: Use when: always\n---\n",
        "skills/quoted/SKILL.md": '---\nname: quoted\ndescription: "Use for issue #N: quoted is fine"\n---\n',
      }),
    },
  });
  assert.ok(errors.some((e) => e.includes("skills/take/") && e.includes("YAML comment")));
  assert.ok(errors.some((e) => e.includes("skills/other/") && e.includes("invalid YAML")));
  assert.ok(!errors.some((e) => e.includes("skills/quoted/")));
});

test("workflow actions must be pinned to a full commit SHA", () => {
  const text = [
    "    steps:",
    "      - uses: actions/checkout@v5",
    "      - uses: actions/setup-node@a0853c24544627f65ddf259abe73b1d18a591444 # v5.0.0",
    '      - uses: "pnpm/action-setup@main"',
    "      - uses: ./.github/actions/local",
    "      - uses: docker://alpine:3",
  ].join("\n");
  assert.deepEqual(unpinnedActions(text), [
    { ref: "actions/checkout@v5", line: 2 },
    { ref: "pnpm/action-setup@main", line: 4 },
  ]);
});

// ---------- stack contract and context budget ----------

const skill = (name, description, extra = "") => `---\nname: ${name}\ndescription: ${description}\n${extra}---\n\n# ${name}\n`;
const stackPlugin = (name, overrides = {}) =>
  okPlugin(name, {
    "stack.json": { profiles: { base: { paths: ["**/*.ts"], rules: ["base.md"] } }, lsp: { binary: "x-ls" } },
    "rules/base.md": "# rules\n",
    ".lsp.json": { x: { command: "x-ls", extensionToLanguage: { ".ts": "typescript" } } },
    "skills/setup/SKILL.md": skill("setup", "Set up.", "disable-model-invocation: true\n"),
    "skills/setup/scripts/setup.mjs": "// setup\n",
    "skills/scaffold/SKILL.md": skill("scaffold", "Scaffold.", "disable-model-invocation: true\n"),
    "skills/test/SKILL.md": skill("test", "Test."),
    "skills/upgrade-deps/SKILL.md": skill("upgrade-deps", "Upgrade.", "disable-model-invocation: true\n"),
    "evals/test-trigger/prompt.md": '---\nplugins: ["../.."]\n---\n\nwrite tests\n',
    "evals/test-trigger/graders/g.md": `---\ntype: tool_used\ntool: Skill\ninput_match: '"skill"\\s*:\\s*"(?:${name}:)?test"'\n---\n`,
    ...overrides,
  });
const runOne = (name, files) => run({ marketplace: mp([{ name, source: `./plugins/${name}`, description: "d" }]), plugins: { [name]: files } });

test("a complete stack plugin passes", () => {
  assert.deepEqual(runOne("stack-x", stackPlugin("stack-x")).errors, []);
});

test("a released stack plugin without stack.json fails; a 0.0.x skeleton is exempt", () => {
  const released = okPlugin("stack-y");
  assert.match(runOne("stack-y", released).errors.join("\n"), /need a stack\.json contract/);
  const skeleton = { ...okPlugin("stack-y"), ".claude-plugin/plugin.json": { name: "stack-y", version: "0.0.1", description: "d", engines: ENGINES }, "CHANGELOG.md": "## 0.0.1\n", "README.md": `# s\n\n> **Status:** Experimental, 0.0.1, skeleton.\n${SCOPE}` };
  assert.deepEqual(runOne("stack-y", skeleton).errors.filter((e) => !/\[experimental\]/.test(e)), []);
});

test("stack contract errors: missing rule file, orphan rule, missing skills, model-invocable setup", () => {
  const files = stackPlugin("stack-z", {
    "stack.json": { profiles: { base: { paths: ["**/*.ts"], rules: ["missing.md"] } }, lsp: { binary: "x" } },
    "rules/orphan.md": "# o\n",
    "skills/setup/SKILL.md": skill("setup", "Set up."),
  });
  delete files["skills/upgrade-deps/SKILL.md"];
  const text = runOne("stack-z", files).errors.join("\n");
  assert.match(text, /rule rules\/missing\.md does not exist/);
  assert.match(text, /orphan\.md: not used by any profile/);
  assert.match(text, /need the upgrade-deps skill/);
  assert.match(text, /set disable-model-invocation: true/);
});

test("templateProfiles must name existing templates and profiles of the contract", () => {
  const contract = (templateProfiles) => ({ profiles: { base: { paths: ["**/*.ts"], rules: ["base.md"] } }, lsp: { binary: "x-ls" }, templates: true, templateProfiles });
  const files = (tp) => stackPlugin("stack-t", { "stack.json": contract(tp), "skills/setup/templates/.github/scripts/a.mjs.tmpl": "// a\n" });
  assert.deepEqual(runOne("stack-t", files({ ".github/scripts/a.mjs": ["base"] })).errors, []);
  const text = runOne("stack-t", files({ ".github/scripts/a.mjs": ["web"], ".github/scripts/b.mjs": ["base"] })).errors.join("\n");
  assert.match(text, /templateProfiles\.\.github\/scripts\/a\.mjs must list profiles of this contract/);
  assert.match(text, /templates\/\.github\/scripts\/b\.mjs\.tmpl does not exist/);
  const verify = stackPlugin("stack-t", { "stack.json": { ...contract(undefined), verify: { full: [{ name: "x", script: "x", profiles: ["web"] }] } } });
  assert.match(runOne("stack-t", verify).errors.join("\n"), /verify\.full x: profiles must list profiles of this contract/);
  const optional = stackPlugin("stack-t", { "stack.json": { ...contract(undefined), optional: { routines: { dir: "skills/setup/optional/routines" } } } });
  assert.match(runOne("stack-t", optional).errors.join("\n"), /optional\.routines needs a dir that exists/);
});

test("guardedCommands are checked in any plugin's stack.json, contract-wide and per profile", () => {
  const withGuards = (config, profileConfig) =>
    stackPlugin("stack-g", { "stack.json": { profiles: { base: { paths: ["**/*.ts"], rules: ["base.md"], ...(profileConfig ? { config: profileConfig } : {}) } }, lsp: { binary: "x-ls" }, config } });
  const good = [{ pattern: "^eas submit\\b", decision: "ask", reason: "submitting to a store" }];
  assert.deepEqual(runOne("stack-g", withGuards({ guardedCommands: good })).errors, []);
  const text = runOne(
    "stack-g",
    withGuards(
      { guardedCommands: [{ pattern: "([", decision: "ask", reason: "r" }, { pattern: "^x", decision: "block", reason: "r" }, { pattern: `^${"a".repeat(300)}`, decision: "ask", reason: "r" }] },
      { guardedCommands: "^eas" },
    ),
  ).errors.join("\n");
  assert.match(text, /\(\[ is not a valid regular expression/);
  assert.match(text, /need pattern, decision \(ask, confirm or deny\) and reason/);
  assert.match(text, /longer than 300 characters/);
  assert.match(text, /profiles\.base: config\.guardedCommands must be an array/);
});

test("the always-on budget counts model-invocable skills and agents only", () => {
  const long = "x".repeat(1020);
  const files = okPlugin("big", {
    "skills/a/SKILL.md": skill("a", long),
    "skills/b/SKILL.md": skill("b", long),
    "skills/c/SKILL.md": skill("c", long),
    "skills/hidden/SKILL.md": skill("hidden", long, "disable-model-invocation: true\n"),
    "agents/r.md": `---\nname: r\ndescription: ${long}\n---\n`,
    "evals/x/prompt.md": '---\nplugins: ["../.."]\n---\n\ngo\n',
    "evals/x/graders/g.md": `---\ntype: tool_used\ntool: Skill\ninput_match: '"skill":"big:(a|b|c)"'\n---\n`,
  });
  const { errors, budget } = runOne("big", files);
  assert.equal(budget.big.descriptions, Math.ceil((4 * 1020 + 4) / 4));
  assert.match(errors.join("\n"), /always-on skill and agent descriptions cost ~1021 tokens \(limit 900\)/);
  delete files["agents/r.md"];
  assert.deepEqual(runOne("big", files).errors, []);
});

test("maturity (ADR-0012): 0.x is tagged experimental in the catalog and the README; 1.x is not", () => {
  const young = (readme) => okPlugin("a", { ".claude-plugin/plugin.json": { name: "a", version: "0.3.0", description: "d", engines: ENGINES }, "CHANGELOG.md": "## 0.3.0\n", "README.md": readme + SCOPE });
  const untagged = run({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "d" }]), plugins: { a: young("# a\n\n> **Status:** Stable.\n") } });
  assert.ok(untagged.errors.some((e) => /experimental \(ADR-0012\): start the description/.test(e)));
  assert.ok(untagged.errors.some((e) => /Status:\*\* Experimental/.test(e)));
  const tagged = run({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "[experimental] d" }]), plugins: { a: young("# a\n\n> **Status:** Experimental, 0.3.0.\n") } });
  assert.deepEqual(tagged.errors, []);
  const stableTagged = run({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "[experimental] d" }]), plugins: { a: okPlugin("a") } });
  assert.ok(stableTagged.errors.some((e) => /is stable \(ADR-0012\)/.test(e)));
});

test("a README says what the plugin does not cover, as a list", () => {
  const readme = (end) => runOne("a", okPlugin("a", { "README.md": `# a\n\n> **Status:** Stable, 1.0.0.\n${end}` })).errors.join("\n");
  assert.match(readme(""), /README\.md: needs a "## What it does not cover" section/);
  assert.match(readme("\n## What it does not cover\n\n## Next\n"), /needs a "## What it does not cover"/);
  assert.equal(readme("\n## What it does not cover or promise\n\n- Cloud.\n"), "");
});

// ---------- engines and the core dependency (ADR-0014) ----------

test("engines: required, >=X.Y.Z, not below the floor, not above the CI pin", () => {
  const withEngines = (engines) => okPlugin("a", { ".claude-plugin/plugin.json": { name: "a", version: "1.0.0", description: "d", ...(engines && { engines }) } });
  assert.match(runOne("a", withEngines(null)).errors.join("\n"), /engines\["claude-code"\] must be ">=X.Y.Z"/);
  assert.match(runOne("a", withEngines({ "claude-code": "^2.1.332" })).errors.join("\n"), /must be ">=X.Y.Z"/);
  assert.match(runOne("a", withEngines({ "claude-code": ">=2.1.290" })).errors.join("\n"), /below 2\.1\.332/);
  const root = fixture({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "d" }]), plugins: { a: withEngines({ "claude-code": ">=2.1.400" }) } });
  try {
    assert.deepEqual(validateRepo(root).errors, []);
    mkdirSync(join(root, ".github", "workflows"), { recursive: true });
    writeFileSync(join(root, ".github", "workflows", "validate.yml"), "      - run: npm install -g @anthropic-ai/claude-code@2.1.326\n");
    assert.match(validateRepo(root).errors.join("\n"), /newer than the Claude Code that CI validates with \(2\.1\.326\)/);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("with a core plugin in the catalog, every other plugin depends on core", () => {
  const entries = [{ name: "core", source: "./plugins/core", description: "d" }, { name: "b", source: "./plugins/b", description: "d" }];
  const missing = run({ marketplace: mp(entries), plugins: { core: okPlugin("core"), b: okPlugin("b") } });
  assert.deepEqual(missing.errors, ['plugins/b/.claude-plugin/plugin.json: must list "core" in dependencies (ADR-0014)']);
  const b = okPlugin("b", { ".claude-plugin/plugin.json": { name: "b", version: "1.0.0", description: "d", engines: ENGINES, dependencies: ["core"] } });
  assert.deepEqual(run({ marketplace: mp(entries), plugins: { core: okPlugin("core"), b } }).errors, []);
});

// ---------- eval coverage (ADR-0015) ----------

const CASE = '---\nplugins: ["../.."]\n---\n\ngo\n';
const grader = (match, extra = "") => `---\ntype: tool_used\ntool: Skill\ninput_match: '${match}'\n${extra}---\n`;

test("every model-invocable skill needs an eval case that proves it triggers", () => {
  const base = {
    "skills/plan/SKILL.md": skill("plan", "Plan."),
    "skills/setup/SKILL.md": skill("setup", "Set up.", "disable-model-invocation: true\n"),
  };
  const missing = runOne("a", okPlugin("a", base));
  assert.deepEqual(missing.errors, ['plugins/a/skills/plan: model-invocable skill has no eval case: add evals/<case>/ with a tool_used grader on Skill matching "a:plan" (ADR-0015)']);
  const never = runOne("a", okPlugin("a", { ...base, "evals/x/prompt.md": CASE, "evals/x/graders/g.md": grader('"skill"\\s*:\\s*"(?:a:)?plan"', "min: 0\nmax: 0\n") }));
  assert.equal(never.errors.length, 1, "a never-invoked check does not count as coverage");
  const ok = runOne("a", okPlugin("a", { ...base, "evals/x/prompt.md": CASE, "evals/x/graders/g.md": grader('"skill"\\s*:\\s*"(?:a:)?plan"') }));
  assert.deepEqual(ok.errors, []);
});

test("eval cases load their plugin, and core when the plugin depends on it", () => {
  const files = (prompt, deps) => okPlugin("a", {
    ".claude-plugin/plugin.json": { name: "a", version: "1.0.0", description: "d", engines: ENGINES, ...(deps && { dependencies: deps }) },
    "evals/x/prompt.md": prompt,
    "evals/x/graders/g.md": grader('"skill":"a:x"'),
  });
  assert.match(runOne("a", files("go\n")).errors.join("\n"), /set plugins: \["\.\.\/\.\."\]/);
  assert.match(runOne("a", files(CASE, ["core"])).errors.join("\n"), /add "\.\.\/\.\.\/\.\.\/core" to plugins/);
  assert.deepEqual(runOne("a", files('---\nplugins: ["../..", "../../../core"]\n---\n\ngo\n', ["core"])).errors, []);
});

test("README status line names the plugin's version, exactly or as <major>.x when stable", () => {
  assert.equal(statusVersion("> **Status:** Stable, 1.2.3. Required.", "1.2.3"), null);
  assert.equal(statusVersion("> **Status:** Stable, 1.x. Required.", "1.2.3"), null);
  assert.match(statusVersion("> **Durum:** Stabil, 1.x.", "1.0.0"), /must name the version/, "Turkish labels are gone");
  assert.equal(statusVersion("> **Status:** Experimental, 0.6.0. Becomes stable later.", "0.6.0"), null);
  assert.match(statusVersion("> **Status:** Experimental, 0.4.2.", "0.6.0"), /names 0\.4\.2, but plugin\.json says 0\.6\.0: write "0\.6\.0"$/);
  assert.match(statusVersion("> **Status:** Experimental, 0.x.", "0.6.0"), /names 0\.x/, "0.x is too vague for an experimental plugin");
  assert.match(statusVersion("> **Status:** Stable, 2.x.", "1.4.0"), /names 2\.x, but plugin\.json says 1\.4\.0: write "1\.4\.0" or "1\.x"/);
  assert.match(statusVersion("> **Status:** Stable.", "1.0.0"), /must name the version/);

  const stale = run({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "d" }]), plugins: { a: okPlugin("a", { "README.md": "# a\n\n> **Status:** Stable, 1.0.0.\n", ".claude-plugin/plugin.json": { name: "a", version: "1.0.1", description: "d", engines: ENGINES }, "CHANGELOG.md": "## 1.0.1\n" }) } });
  assert.ok(stale.errors.some((e) => /plugins\/a\/README\.md: the status line names 1\.0\.0, but plugin\.json says 1\.0\.1/.test(e)));
});

test("a routine template that uses a skill lists Skill(<plugin>:<skill>) under its permissions", () => {
  const plugins = new Set(["work-github", "core"]);
  const routine = (perms, prompt) => `# Routine: r\n\n- **Schedule:** weekly\n- **Permissions (desktop runs):** ${perms}\n\n## Prompt\n\n${prompt}\n`;
  const uses = "1. If the `work-github:triage` skill is available, use its read-only steps.";
  assert.deepEqual(routineSkillProblems(routine("`Bash(gh api *)`, `Skill(work-github:triage)`", uses), plugins), []);
  assert.deepEqual(routineSkillProblems(routine("`Bash(gh api *)`", uses), plugins), [
    "the routine uses the work-github:triage skill: list `Skill(work-github:triage)` under Permissions (Claude Code 2.1.325)",
  ]);
  // A slash command the report recommends to a person, and names outside this marketplace, are not uses.
  assert.deepEqual(routineSkillProblems(routine("`Bash(gh api *)`", "Update the plugin (`/core:update`). Read `node:fs` docs."), plugins), []);
  // Permissions that wrap onto a second line still count.
  const wrapped = "# Routine: r\n\n- **Permissions (desktop runs):** `Bash(gh api *)`, and\n  `Skill(work-github:triage)`\n- **Output:** one issue\n\n## Prompt\n\n" + uses + "\n";
  assert.deepEqual(routineSkillProblems(wrapped, plugins), []);

  const files = { "skills/setup/optional/routines/docs/routines/digest.md.tmpl": routine("`Bash(gh api *)`", "Use the `a:triage` skill.") };
  const r = run({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "d" }]), plugins: { a: okPlugin("a", files) } });
  assert.ok(r.errors.some((e) => /plugins\/a\/skills\/setup\/optional\/routines\/docs\/routines\/digest\.md\.tmpl: the routine uses the a:triage skill/.test(e)));
});

test("Turkish prose is flagged; quoted phrases, legal terms in parentheses and code spans are not", () => {
  assert.deepEqual(turkishProse("# Title\n\nKurulum için önce core.\nPlain English.\nStack sözleşmesi ve setup"), [3, 5]);
  assert.deepEqual(turkishProse("Bir dosya ekle"), [1], "Turkish without special letters");
  for (const ok of [
    'Ask "bu özellik için PRD yaz" to start.',
    "Explicit consent (açık rıza).",
    "The VERBİS registration.",
    "Type `Anladım ve bu işlemi onaylıyorum: <code>`.",
    "A file named profile.md and a veteran reviewer.",
  ])
    assert.deepEqual(turkishProse(ok), [], ok);
});

test("a Turkish document is a warning; eval prompts and dated plans are exempt", () => {
  const root = fixture({ marketplace: mp([{ name: "a", source: "./plugins/a", description: "d" }]), plugins: { a: okPlugin("a", {
    "skills/s/SKILL.md": "---\nname: s\n---\n\nKodu yazdıktan sonra test et.\n",
    "evals/s-trigger/prompt.md": "Bu akış için test yaz\n",
  }) } });
  try {
    mkdirSync(join(root, "docs", "plans"), { recursive: true });
    writeFileSync(join(root, "docs", "plans", "old.md"), "Eski plan ve kararlar\n");
    const { warnings } = validateRepo(root);
    assert.deepEqual(warnings.filter((w) => /Turkish/.test(w)), ["plugins/a/skills/s/SKILL.md: Turkish text on line 5; write it in English (CLAUDE.md)"]);
  } finally {
    rmSync(root, { recursive: true, force: true });
  }
});

test("this repository has no Turkish prose outside the exemptions", () => {
  assert.deepEqual(validateRepo(REPO_ROOT).warnings.filter((w) => /Turkish/.test(w)), []);
});

test("shipped scripts: a RegExp from a non-literal needs a nosemgrep with a reason; literals and annotated lines pass", () => {
  const rule = "javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp";
  const text = [
    "const a = new RegExp(`^${re}$`);",
    `const b = new RegExp(\`^\${re}$\`); // nosemgrep: ${rule} -- globs from the protected config, escaped`,
    `const c = new RegExp(pattern); // nosemgrep: ${rule}`,
    'const d = new RegExp("^literal$");',
    "const e = new RegExp('x', 'i');",
    "const f = /plain/.test(s);",
    "const g = new RegExp(glob);",
  ].join("\n");
  assert.deepEqual(unannotatedRegExp(text), [1, 3, 7]);
});

test("validate fails on an unannotated RegExp in a plugin template script and passes once annotated", () => {
  const plugin = (script) => ({
    marketplace: { name: "m", owner: { name: "o" }, plugins: [{ name: "p", source: "./plugins/p", description: "d" }] },
    plugins: {
      p: {
        ".claude-plugin/plugin.json": { name: "p", version: "0.1.0", description: "d", engines: ENGINES },
        "README.md": "# p\n",
        "CHANGELOG.md": "# Changelog\n\n## 0.1.0\n\n- First.\n",
        "skills/setup/templates/.github/scripts/x.mjs.tmpl": script,
      },
    },
  });
  const bad = fixture(plugin("export const r = (g) => new RegExp(`^${g}$`);\n"));
  const good = fixture(plugin("export const r = (g) => new RegExp(`^${g}$`); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- escaped glob\n"));
  try {
    const where = join("plugins", "p", "skills", "setup", "templates", ".github", "scripts", "x.mjs.tmpl").replace(/\\/g, "/");
    assert.ok(validateRepo(bad).errors.some((e) => e.includes(`${where}:1`) && e.includes("nosemgrep")));
    assert.ok(!validateRepo(good).errors.some((e) => e.includes("nosemgrep")));
  } finally {
    rmSync(bad, { recursive: true, force: true });
    rmSync(good, { recursive: true, force: true });
  }
});
