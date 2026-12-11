# ADR-0006: One contract for stack plugins: `stack.json` and a shared setup

- **Status:** Accepted. [ADR-0010](0010-stack-contract-v2.md) extended it with non-npm manifests and CI contributions;
  [ADR-0008](0008-managed-files-and-refresh.md) carried the managed-rules model over to the CI files setup installs.
- **Date:** 2026-11-23

## Context

[PLAN.md §4.5](../PLAN.md) asks every stack plugin to provide the same parts:

- path-scoped rules
- `scaffold`, `test` and `upgrade-deps` skills
- an LSP
- a formatter registered with `format-dispatch`
- a contribution to `scripts/verify`
- guardrails
- a Dependabot ecosystem

In phase 3, four plugins implement this contract: `stack-node`, `stack-web`, `data-sql` and `design`. Five more come in
phase 4.

Constraints:

- **Rules do not load from a plugin.** Claude Code's plugin components have no `rules`. Path-scoped rules work only in
  the project's `.claude/rules/` folder, so a setup step has to write them into the project.
- **Users should get only what they need.** A project with a .NET backend and a Vue frontend should not get React
  rules. In a monorepo, backend rules should not load for frontend files.
- **Context budget.** Every line loaded in every session costs money and attention in every project (PLAN §7).
- **Each plugin carries only its own directory.** Plugins can share code only through copies from `shared/`.

## Decision

1. **The contract is a data file: `<plugin>/stack.json`.**
   - `profiles` defines, for each profile:
     - `detect`: conditions on dependencies, absent dependencies and files. Given an array, any one condition is
       enough.
     - `paths`: where the rules load.
     - `rules`: the profile's rule files.
     - `scope`: `package` or `repo`.
     - `config`: lists and settings to add to the project config.
   - It also has `format`, `verify`, `dependabot`, `lsp` and `templates`.
   - Adding a stack becomes mechanical: `stack.json` + `rules/` + skills.
2. **There is one setup code base.**
   - `shared/stack-lib.mjs` and `shared/stack-setup.mjs` are copied into each plugin's `skills/setup/scripts/`
     (`npm run sync`).
   - No plugin-specific code; only the contract is specific.
3. **Detection is per package.**
   - A profile with `scope: "package"` is evaluated for each `package.json`. Rule paths are prefixed with the package
     directory, for example `apps/api/**/*.ts`.
   - A workspace root alone matches no profile.
   - Brace expressions (`{ts,tsx}`) are expanded when the rule is written, so we do not depend on Claude Code's glob
     behaviour.
4. **Setup is add-only and order-dependent.**
   - It writes rule files under `.claude/rules/<plugin>/`.
   - It only adds to `format`, `verify` and the lists in `.claude/ideal-agentic-env.json`.
   - It adds its own ecosystem to `.github/dependabot.yml`.
   - If a prerequisite file is missing (core:init or governance:setup has not run), it skips that part and says why.
     It never creates another plugin's file from scratch.
5. **Managed rules are marked.**
   - A rule file written by setup carries a `Managed by <plugin> <version>` line.
   - `--refresh` updates only files with that mark.
   - Project-specific rules live in other files and setup never touches them.
6. **Skill invocation and context.**
   - The `setup`, `scaffold` and `upgrade-deps` skills, which change the project, set `disable-model-invocation: true`
     and run only as slash commands.
   - A real session (`claude -p`, 2.1.326) confirmed these skills are not in the model's list, so their descriptions
     add nothing to always-on context. `claude plugin details` still counts them.
7. **LSP.**
   - Each stack plugin carries its own `.lsp.json`.
   - When two plugins register the same extension (stack-web and stack-node, `.ts`), Claude Code uses the first,
     writes a warning for the second and goes on. Also confirmed in a real session.
   - The plugin does not install the LSP binary. Setup checks whether it exists and prints the install command.
8. **The Law layer.** `npm run validate` enforces:
   - **For every `stack-*` plugin above 0.0.x:**
     - the `stack.json` schema,
     - that referenced rule files exist and no rule file is orphaned,
     - the `setup`, `scaffold`, `test` and `upgrade-deps` skills,
     - `.lsp.json` and `lsp.binary`,
     - that `setup` is user-invoked only.
   - **For every plugin, the always-on budget:**
     - at most 900 tokens of descriptions for model-invocable skills and agents,
     - at most 1,000 tokens for the constitution.

## Consequences

**Positive**

- "Take only what you need" holds at two levels:
  - a project installs only the plugins it needs;
  - a plugin writes only the detected profile's rules, and only for that package's paths.
- A rule file enters context only when a matching file is touched. Confirmed in a real session: touching the Next
  package did not load the Node rules.
- Nine plugins share one setup code base. A bug is fixed in one place and spread with `npm run sync`.

**Negative and risks**

- Rules are copied into the project, so a plugin update does not reach them by itself. `--refresh` is needed after each
  upgrade; that is why the CHANGELOG calls out rule changes.
- Detection is heuristic; for example, a package with no frontend dependency counts as `node`. A wrong detection is
  corrected with `--profiles`; that is why the dry run and the user's approval are mandatory.
- `dependabot.yml` is appended to as text, without a YAML parser. If `updates:` is not the last top-level key, setup
  adds nothing and says why.

## Alternatives considered

- **Injecting rules from a hook (PostToolUse `additionalContext`):** no copies, and rules always current. But the rule
  would arrive after the first file was written. Claude Code's own path-scoped rules come earlier and are more reliable.
- **A setup script per plugin:** nine copies would evolve separately, and shared bugs would be fixed nine times.
- **All rules in one file for the whole project:** in a monorepo, backend rules would load for frontend files too,
  against the user's explicit wish.

## Links

- [PLAN.md §4.5](../PLAN.md), [ADR-0002](0002-cross-platform-hooks.md), `shared/stack-lib.mjs`, `scripts/validate.mjs`
