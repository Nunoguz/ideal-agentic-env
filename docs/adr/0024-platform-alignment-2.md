# ADR-0024: Platform alignment, package 2: built-in reviews, official plugins, Claude Code 2.1.335–2.1.345

- **Status:** Accepted
- **Date:** 2026-12-11
- **Related:** [ADR-0014](0014-engines-and-dependencies.md), [ADR-0016](0016-optional-claude-review-workflow.md),
  [ADR-0021](0021-claude-code-floor-2-1-332.md), [ADR-0023](0023-search-console-api-read-only.md), PR N2 of
  [the December follow-up plan](../plans/2026-12-next.md)

## Context

Three things changed since ADR-0021.

1. **Claude Code moved on.** The changelog reaches 2.1.345 (npm `next`); npm `latest` is 2.1.341. The skills page now
   documents `context: fork` with `agent` and `background`, plus `paths`, `when_to_use` and `disallowed-tools`; the
   plugins reference documents `userConfig`; the hooks reference documents an `Interrupt` event (2.1.335); 2.1.345
   adds `model` to the input of tool, permission and Stop hooks and ignores approvals returned by skill, command and
   agent frontmatter hooks; 2.1.325, 2.1.341 and 2.1.345 change how the sandbox asks and what it can read.
   `optionalDependencies` is still missing from the plugins reference.
2. **core re-implemented a built-in.** CLAUDE.md says not to re-implement `/code-review` and `/security-review`, but
   core's pre-pr reviewed diffs only with its own `reviewer` and `security-auditor` subagents. The `reviewer`'s
   description ("when the user asks for a review") also competes with the built-in `/code-review` for the same request.
3. **Nothing pointed to Anthropic's own plugins.** The `claude-plugins-official` catalog, read on 2026-12-11, lists
   316 plugins. About 40 are Anthropic's own (source under `./plugins/` of `anthropics/claude-plugins-official`); the
   rest are vendors' plugins hosted in their own repositories. Some of Anthropic's fill gaps here: `skill-creator`
   for project skills, language servers for languages with no stack plugin, `mcp-server-dev`, `agent-sdk-dev`.
   Others repeat or compete with this marketplace (`feature-dev`, `pr-review-toolkit`, `hookify`, `frontend-design`).
   The owner also asked about third-party packs such as superpowers and marketing skill packs.

## Decision

1. **CI pin 2.1.341** (npm `latest`), not 2.1.345 (`next`). The floor stays 2.1.332 (the plan's §9 decision 3).
2. **pre-pr wraps the built-in reviews.** Unless the diff only touches documentation, comments or formatting, it
   runs the built-in `code-review` skill with an explicit level (`medium` unless the user chose another; never `max` or
   `ultra` unasked) and asks `reviewer` for the project pass. When the diff touches auth, permissions, personal data, external input, crypto, infrastructure or
   CI, it also runs the built-in `security-review` skill and asks `security-auditor` for the project's checklist
   (KVKK/GDPR, secrets, CI and infrastructure). The findings are merged into one list. If a built-in skill is
   missing, the subagent covers its part, as before.
3. **`reviewer` is narrowed** to what only the project knows: the plan's acceptance criteria, the constitution and
   `.claude/rules/`, tests, boundaries and scope. Its description no longer claims general review requests.
   `security-auditor` keeps its checklist: other skills (threat-model) and release checks use it on its own.
4. **Official plugins are offered, never installed unasked.** `/core:plugins` has a step that offers Anthropic's own
   plugins whose "offer when" matches the project, unticked, installed at project scope only on the user's tick.
   The reviewed list and the list of plugins not offered, each with its reason, live in
   `plugins/core/skills/plugins/references/official-plugins.md`. No always-on line is added (`/core:plugins` is not
   model-invocable).
5. **Admission rule, restated.** Anthropic's own plugins from its official catalog may be offered without vendoring,
   as ADR-0016 did for `code-review`, because they come from the platform vendor and run only when a user opts in.
   Every other plugin or skill, including vendor plugins listed in the official catalog and packs such as superpowers
   or marketing skill packs, still needs review, vendoring into `plugins/`, an eval and an ADR. superpowers is not
   offered: its planning and verification workflow overlaps core's and would give conflicting instructions.
   Marketing needs are covered by `growth` (ADR-0022), whose plan records which external advice was rejected and why.
6. **The audit trail records `model`** when Claude Code sends it (2.1.345). Older versions send nothing and the row
   is unchanged, so the floor does not move.
7. **GETTING-STARTED's sandbox section** now says that sandboxed commands ask as usual (`autoAllowBashIfSandboxed`
   skips that, except in auto mode) and cannot read saved SSH keys and cloud logins. The auto mode wording ("Auto
   mode's safety classifier reads it") was re-checked and stays: 2.1.327 and 2.1.339 remove a fallback for sessions
   without the server-side check, not the classifier.
8. **`context: fork` is not adopted** for this marketplace's skills. Tried live on 2026-12-11 (Claude Code 2.1.334,
   `claude -p` with a probe plugin): a forked skill reads its plugin's `references/` files by absolute path and sees
   the project's `CLAUDE.md`, but it does **not** see core's constitution, which the SessionStart hook injects into the
   main session only (the same probe without `context: fork` quoted it). The candidates (`seo-audit`, `threat-model`,
   `query-review`) would also lose the conversation, which says which change to look at. Plugin hooks still run inside
   subagents, so the guards hold; the constitution's guidance would not. Revisit if Claude Code passes SessionStart
   context to forks, or for a skill whose result does not depend on the constitution.
9. **Evals grant Bash narrowly.** Bash is an operator-gated tool in `claude plugin eval`: a case's `allowed_tools`
   alone does not enable it, and patterned entries such as `Bash(git *)` there are dropped. `npm run evals` passes
   `--allow-tools "Bash(git:*)" "Bash(node:*)"`, which reach only cases that list `Bash`. The new case
   `core/evals/pre-pr-builtin-review` (a feature branch with a plan, tests and a verify script) proves that pre-pr runs
   the built-in `code-review`; it passed on 2026-12-11 for about $0.46. A first version that said "non-trivial diffs"
   let the model skip the review of a 29-line change, so the rule is now "unless the diff only touches documentation,
   comments or formatting".
10. **Deferred or rejected, with reasons:**
   - `Interrupt` hook: deferred to the next floor bump with a stronger reason (an interrupted turn is a small gain for
     the audit trail; the plan's §9 decision 3).
   - Skill `paths`: not adopted. Plugins are enabled per project by detection, so a stack plugin's skills already
     match the whole project; `paths` would only help in a mixed monorepo. Revisit when one asks.
   - `userConfig`: not adopted. Project-wide choices such as the documents language belong in
     `.claude/ideal-agentic-env.json`, which is shared and reviewed in pull requests, while `userConfig` is per user.
     Secrets such as Search Console credentials stay in the environment (ADR-0023); `${user_config.*}` in skill content
     would put a value into the model's context.
   - `optionalDependencies`: still undocumented; ADR-0021 stands.
   - Skill frontmatter `hooks`: not used. Their approvals are ignored from 2.1.345, and plugin hooks already cover it.
   - LSP: 2.1.333 gives up on silent language servers after 60 seconds by default. stack-java-spring already sets
     `startupTimeout: 120000`; whether jdtls's first answer fits was not tried (jdtls is not installed on the machine
     that wrote this). It moves to the live checks of PR N5.

## Consequences

- A pre-pr run costs more than before (the built-in reviews run besides the subagents), and finds more. Measured on
  2026-12-11 on a one-function diff with a planted off-by-one bug: the built-in `code-review` found it at `low`
  ($0.16) and `medium` ($0.19); its instructions load into the session (no extra agents at these levels), so the
  cost grows with the diff. The level is explicit so the cost is predictable. `security-review` uses the same
  mechanism but was not run live.
- A request like "review this" now goes to the built-in `/code-review`, and the `reviewer` subagent answers "does this
  meet the plan and our rules?".
- Teams with Python, Go, Rust or native mobile code get a language server without a stack plugin here, on request.
- The list of offered plugins is a snapshot. Re-read the catalog when this marketplace changes its floor, and record
  additions in this ADR's successor.
- *Update (2026-12-11, core 1.7.1):* a second read of the catalog on the same day found nine of Anthropic's plugins in
  neither table. `lua-lsp` and `code-modernization` are offered; the other seven are listed as not offered, with
  reasons. Every one of Anthropic's 41 plugins is now in one of the two tables.

## Amendment (2026-12-24): `claude-security` is offered

The list put `claude-security` next to `security-guidance` and rejected both, because a second reviewer on every Stop
doubles cost and noise. That is true of `security-guidance` only. `claude-security` runs when a person starts it and
confirms, scans a whole codebase instead of a diff, checks its own findings, and never applies a patch by itself
([its documentation](https://code.claude.com/docs/en/claude-security), read on 2026-12-24). `/core:plugins` now offers it, never pre-ticked,
for projects with sensitive data or before a public release, and says first that a scan uses a lot of the plan's usage.
It was not run here. Its GitHub Actions job needs paid API access and is not offered.

## Amendment (2026-12-24): plugins from a platform's own maker

[ADR-0035](0035-plugins-from-a-platforms-maker.md) adds one exception to decision 5: a plugin by the maker of a platform that no plugin
here covers may be offered from the official catalog after we have read it.
