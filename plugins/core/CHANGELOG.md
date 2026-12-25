# Changelog — core

## 1.23.0

- **Open environment change requests show at the start of a session.** The session status now says how many entries of
  `docs/ENV_REQUESTS.md` are still open and names the first three, so a request written by `/core:env-request` is no longer
  forgotten. Claude mentions them once and does not act on them unless asked. Closed or declined entries and a missing file add nothing.

## 1.22.0

- **`/core:init` and `/core:plugins` offer the new `game` plugin** ([ADR-0037](../../docs/adr/0037-game-plugin.md)): real-time 2D games in the
  browser. It is detected from `phaser`. A new `REVIEW.md` of such a project asks for the rules of the game to stay in the simulation.

## 1.21.0

- **Files reached through an MCP server get the same protection as Claude Code's own file tools**
  ([ADR-0036](../../docs/adr/0036-files-through-mcp-tools.md)). `mcp-guard` now blocks reading, uploading or copying a secret file such as
  `.env`, asks before a protected path such as `.claude/settings.json` changes, blocks changes to a merged migration, and checks written
  text for secrets. It also watches `ReadMcpResourceTool`. Your own `secretFiles` and `protectedPaths` count. You may see new questions
  when an MCP tool writes to `.github/` or `.claude/`.

## 1.20.0

- **`/core:plugins` offers Apple's `xcode` plugin in a native Xcode project**, after its content was read
  ([ADR-0035](../../docs/adr/0035-plugins-from-a-platforms-maker.md), amendment). Never ticked for you. React Native, Expo and Flutter projects do not get it.
- An Xcode project that Unity or Unreal exported no longer makes the game a `stack-mobile` project.
- The README names a gap: core does not check file paths in MCP tools.

## 1.19.0

- **`/core:plugins` offers the engine maker's own plugin in a Unity or Unreal project** ([ADR-0035](../../docs/adr/0035-plugins-from-a-platforms-maker.md)):
  `unity` and `unreal-engine-skills-for-claude-code` from the official catalog. Nothing is ticked for you. It first says what each
  one costs, what it may do, and whether the catalog still holds the version we read. Apple's `xcode` plugin is not offered yet: its
  content has not been read.
- **Fixed: a Unity or Unreal project was taken for a .NET project**, because the engines write `.sln` and `.csproj` files. A project
  that got `stack-dotnet` this way can remove it with `/core:plugins --remove stack-dotnet`.

## 1.18.0

Both skills are optional and typed by the user only, so they cost no always-on context. An update adds neither to a project.

- **`/core:quality`: limits for the code a branch adds or changes** ([ADR-0033](../../docs/adr/0033-quality-limits.md)), as the
  last step of `verify --full`: test coverage of the changed lines (lcov, Cobertura, JaCoCo), new copies of existing blocks, and
  functions that a change makes too complex (ESLint JSON or SARIF). Untouched old code never fails. A report that is missing or
  older than the code is an error. `/core:update` refreshes the script where it is installed.
- **`/core:go-live`: is this ready for production?** A record, `docs/go-live.md`, with eleven lines such as a restore test, rollback,
  alerts, load, limits, secrets, privacy and store items. Each is open, proven or not applicable. Its script refuses "proven" without
  evidence that exists and a recent date.

## 1.17.0

- **`/core:init` and `/core:plugins` offer `appsec`** (experimental): security headers and cookies proven on the running app,
  SECURITY.md and security.txt. A fourth question, "Checks", holds it together with `ui-audit`. Its setup runs after the
  stacks', because its header check needs their build. `REVIEW.md` gets a line for loosened headers when it is chosen.

## 1.16.0

- **`/core:init` writes a `REVIEW.md`**, the file `/code-review` reads for what matters in this project (Claude Code 2.1.333
  or newer; older versions ignore it). Its risks follow the chosen plugins. Reviews read it from the default branch, so it counts after the merge.
  It is a protected path: Claude asks before editing it. An existing project gets a note from `/core:update` with the one command that adds it.
- `scaffold.mjs --only <file>` writes a single scaffold file.
- `/core:plugins` offers Anthropic's `claude-security`, a whole-codebase scan the user starts, for projects with sensitive data
  ([ADR-0024](../../docs/adr/0024-platform-alignment-2.md), amendment). `security-guidance` stays out.

## 1.15.1

- `/core:init` no longer calls `stack-mobile`, `ui-audit` and `growth` experimental: all three are 1.x now.

## 1.15.0

- `/core:init` and `/core:plugins` offer the new experimental `ai-features` plugin, for products that call a language model
  ([ADR-0030](../../docs/adr/0030-ai-features-plugin.md)). It is never detected, only picked. `/core:update` refreshes its setup like the others'.

## 1.14.0

- **shell-guard asks before a release tag is pushed** (`git push origin v1.2.3`, `--tags`, `--follow-tags`, `refs/tags/...`): others keep a pushed tag, and in many projects it
  deploys. `git push --tags` went through without a question before.

## 1.13.0

- **New skill `debug`** (coverage plan C1): from a bug report to a proven cause: reproduce, narrow down, prove, regression test. Its `repeat.mjs` runs a command many
  times, prints the failure rate of a flaky test and keeps the first failing output.
- The descriptions of `adr`, `env-request` and `plan` are shorter, so the always-on cost stays inside the budget.

## 1.12.1

- The official-plugins list says what `pre-pr` really runs: `/code-review`, not `/simplify`.
- The CI workflow that `/core:init` scaffolds sets up Node 24 (npm 11) instead of Node 22. An existing `ci.yml` is not changed; raise its `node-version` by hand.

## 1.12.0

- New safety hook **`mcp-guard`** (PreToolUse on `mcp__*`, fail closed). `gh pr merge` asked first, but the same merge
  through a GitHub MCP server did not. Merges, releases, deleting repositories, branches or databases, secrets,
  deploys, migrations and writes to a protected branch now ask; destructive SQL and shell commands sent through an MCP
  tool follow shell-guard's rules. Read tools pass without a prompt
  ([ADR-0029](../../docs/adr/0029-mcp-guard.md)). Restart Claude Code after the update to load the hook.

## 1.11.0

- **Teammates must install the plugins themselves, and the docs now say so.** Since Claude Code 2.1.349 an interactive
  session does not load a project's plugins until they are installed on that machine, and it shows this only in
  `/plugin`'s Errors tab. A clone that worked on an older version loses core's hooks after an update of Claude Code.
  The fix, once per machine: `claude plugin install core --marketplace Nunoguz/ideal-agentic-env`, then `/core:update` and a
  restart.
- The session start warns when the project enables plugins of this marketplace that are not installed (worktrees count
  as their main checkout).
- The scaffolded `CLAUDE.md` has a "Required plugins" section, so Claude says when core itself is missing. Existing
  projects: `/core:update` notes that the section is absent and offers it.

## 1.10.0

- `/core:init`, `/core:plugins` and `/core:update` know the experimental `ui-audit` plugin (a whole-app UI and UX audit
  with evidence). It is never detected; it is offered unticked in the "Data, operations and growth" question. Its setup
  runs after the stacks' and design's. Before, `bootstrap.mjs` rejected the name, so `ui-audit` had to be installed and
  set up by hand.

## 1.9.2

- `bootstrap.mjs` (`/core:init`, `/core:plugins`) detects the project's stacks in every run, so `--detect` and `--add`
  dry runs report the same `detected` list. Before, an `--add` run skipped detection and printed `detected: (none)`.
  `--add` is still an explicit pick and does not add detected stacks on its own. When a detected stack is neither
  picked nor removed, the run adds a note naming it and the `--add`/`--remove` flag that settles it. That way a run
  like `--add creative` in a React project can no longer drop `stack-web` without saying so (creative trial, R16).
- `/core:init` no longer offers `creative` as experimental: it has been stable since 1.0.0.

## 1.9.1

- The `.githooks/pre-push` hook that `/core:init` scaffolds lets a new project make its first push of `main` to an
  empty remote (for example right after `gh repo create --source . --push`). Before, it blocked that push and left
  only `--no-verify`, because no pull request can target a branch that does not exist yet. The push is allowed only
  when every protected branch in it is being created and `git ls-remote --heads` shows the remote has no branches at
  all; the hook prints a line saying so. Every other direct push to a protected branch is still blocked, and the hook
  fails closed: when the remote cannot be listed, the push is blocked. Existing projects pick it up by copying the
  template over their `.githooks/pre-push`, since init never overwrites a file.

## 1.9.0

- `/core:init` keeps an existing `AGENTS.md` loading. Claude Code reads `AGENTS.md` only while no `CLAUDE.md` exists,
  so the `CLAUDE.md` that init created (for example next to the Expo template's `AGENTS.md`) silently turned it off.
  A `CLAUDE.md` that init creates now imports it (`@AGENTS.md` under the title). An existing `CLAUDE.md` is still never
  edited; when it lacks the import, init's report says so
  ([ADR-0027](../../docs/adr/0027-expo-first-run.md)).

## 1.8.0

- `/core:init`, `/core:plugins` and `/core:update` know the experimental `creative` plugin. It is never detected; it is offered unticked in the "Frontend and mobile" question. Picking it also brings `design`, whose setup runs first, and `design` cannot be removed while `creative` stays. Before, `bootstrap.mjs` rejected the name, so `creative` had to be installed and set up by hand.
- To keep four options per question, `growth` moved to the third question, now "Data, operations and growth".

## 1.7.1

- `/core:plugins` knows every plugin Anthropic publishes in `claude-plugins-official`. It now offers `lua-lsp` to projects with Lua sources, and `code-modernization` when the user wants to move legacy code to another language or architecture, or the project is on a platform no stack plugin here upgrades. Seven more are listed as not offered, with the reason: `claude-code-setup`, `mcp-tunnels`, `project-artifact`, `champion-kit`, `math-olympiad`, `math-proof` and `cwc-makers`.
- The `architect` agent no longer caps its answer at 400 words. It keeps the answer to what the decision needs (the options, the recommendation, what would change it), because the answer lands in the calling session's context. Found by `/doctor prompt-audit`.

## 1.7.0

- The audit trail now records what the guards stopped or asked about. When shell-guard, skill-shell-guard, edit-guard or read-guard denies a call, asks about it, holds it for typed confirmation or lets it run after the phrase, `.claude/audit/` gets a row with the guard, its decision, the path or programs, a command hash and the rule's reason. It never stores the full command, the danger notice or a path outside the project. Before, a blocked attempt left a trace only in the session's output. A failed audit write never changes a guard's decision.

## 1.6.1

- `/core:init`, `/core:plugins` and `/core:update` no longer leave a diff in `.claude/settings.json` when `claude plugin install` or `update` rewrites it with the keys reordered and nothing else changed: the project's own bytes are put back. A real change, such as a newly enabled plugin, stays as Claude Code wrote it.
- `/core:update` explains, when asked, why a managed file under `.github/` still names an older release: the mark names the release that last changed the file's content, and a release that left it unchanged does not rewrite it ([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)).

## 1.6.0

- `pre-pr` runs Claude Code's built-in reviews instead of re-implementing them: the built-in `code-review` skill (explicit level, `medium` by default) for every diff that changes more than documentation, comments or formatting, and the built-in `security-review` skill when the diff touches auth, permissions, personal data, external input, crypto, infrastructure or CI. The `reviewer` and `security-auditor` subagents add the project's own passes; if a built-in skill is missing they cover its part as before ([ADR-0024](../../docs/adr/0024-platform-alignment-2.md)).
- `reviewer` now checks a change against the plan, the constitution and the project rules; general review requests go to the built-in `/code-review`.
- `/core:plugins` offers Anthropic's own plugins that fit the project and repeat nothing here (for example `skill-creator`, language servers for Python, Go or Rust, `mcp-server-dev`), unticked and only on the user's choice. The reviewed list, and the plugins not offered with their reasons, are in `skills/plugins/references/official-plugins.md`.
- The audit trail records the acting model when Claude Code sends it (2.1.345 and newer).

## 1.5.0

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).
- New safety hook **`skill-shell-guard`** (PreSkillShellCommand, fail closed). A skill or command can inject shell commands that run as it loads, and PreToolUse hooks never saw them. They now get shell-guard's rules: a command shell-guard denies, asks about or wants typed confirmation for is not run, because this event can block but cannot ask; Claude is told to run it as a normal command, where the user is asked. Safe commands run as before.

## 1.4.0

- **Typed confirmation for irreversible commands** ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)). `guardedCommands` accept a third decision, `confirm`. shell-guard blocks such a command and shows the user a danger notice (what will run, why it is stopped, a backup and target checklist) with a one-time code; Claude is told to show it, ask, and never type the phrase. The new **`confirm-gate`** hook (UserPromptSubmit) reads the user's own message: `I understand and confirm this operation: <code>` or `Anladım ve bu işlemi onaylıyorum: <code>` approves exactly that command once, within 10 minutes, in that session, with no further prompt. A deny rule still wins.
- Project rules now also see leading environment assignments (`DATABASE_URL=... prisma migrate reset`), appended after the program and its arguments, so a rule can recognize the target an assignment names.

## 1.3.2

- `/core:init` and `/core:plugins` offer the new experimental `growth` plugin (search and AI search checks for websites, [ADR-0022](../../docs/adr/0022-growth-plugin.md)). It is never detected, only picked. `/core:update` refreshes its setup like the other plugins', after the stack plugins so its `seo` verify step runs after `build`.

## 1.3.1

- The `CLAUDE.md` that `/core:init` scaffolds has a **Trusted environment** section: the source organization, registries, cloud accounts, clusters and internal services the project trusts, and which of them are production. Auto mode's safety classifier reads `CLAUDE.md`, while its `autoMode` rules cannot be set from project settings. New scaffolds only; add the section by hand to an existing `CLAUDE.md` ([ADR-0016](../../docs/adr/0016-optional-claude-review-workflow.md)).

## 1.3.0

- **Claude Code 2.1.323 or newer** (`engines` in `plugin.json`). The safety hooks rely on `"onFailure": "block"` (2.1.295), and `engines` is enforced from 2.1.323 on. Older versions ignore the field and still load core ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)).
- **New safety hook `config-guard`** (ConfigChange, fail closed). A settings change made during a session that sets `disableAllHooks` (user, project or local settings) or disables core in the project's settings does not take effect in that session; it applies when a new session starts. Claude Code shows no message for a blocked change, so the block is recorded in the audit trail. Managed policy changes cannot be blocked.
- **audit-trail records more:** permission denials from auto mode (`PermissionDenied`, with the classifier's rule label), the end of a session (`SessionEnd`, with its reason) and every configuration change (`ConfigChange`, written by config-guard). Still no contents and no full commands. Entries now go to the set-up project's root even when the session starts in a subfolder.
- **New hook `compact-context`** (PreCompact, fail open): asks the compaction summary to keep the active plan and its verified slices, failing checks, and each approval with the single action it covered. After compaction, `session-context` injects the constitution again, as before.

## 1.2.0

- **New skill `/core:update`:** one step to update the environment. It refreshes the marketplace and updates every plugin the project uses at its installed scope, installing any this clone lacks. It re-runs every setup with `--refresh`: managed rules, CI blocks and scripts are refreshed, while files the project edited are kept and listed. Then it runs `verify --fast` and points to the CHANGELOG lines and migration notes that matter (`bootstrap.mjs --update`).

## 1.1.1

- CI lines `core:init` writes: `pnpm/action-setup` v6.1.1 (was v4.4.0) and `actions/setup-python` v7.1.0 (was v5.6.0). Both run on Node.js 24: GitHub-hosted runners are fine, self-hosted runners need v2.327.1 or newer. The inputs used (`python-version`; none for pnpm) are unchanged. New scaffolds only; an existing `ci.yml` is the project's.

## 1.1.0

- **One-step setup.** `/core:init` detects the stack, shows a plugin checklist, installs the chosen plugins at project scope (with `governance` and `work-github`), writes the scaffold, runs every plugin's setup script straight from its installed copy and runs `verify --fast`. `--yes` takes the detected plugins; `--plugins a,b` takes exactly those. It also sets `core.hooksPath` ([ADR-0013](../../docs/adr/0013-one-step-onboarding.md)).
- **New skill `/core:plugins`:** add or remove plugins later. Removing one takes back its rules, `ci.yml` blocks, verify and format entries and unedited managed files; edited files and Dependabot entries stay and are reported. `core`, `governance` and `work-github` cannot be removed.
- **Dormant outside set-up projects.** core can be installed for the user. Its hooks act only below a folder that holds `.claude/ideal-agentic-env.json`; elsewhere they do nothing and the session gets a one-line hint instead of the constitution. Bad hook input still fails closed. Not breaking: hooks only stop blocking in projects that never opted in.
- `scaffold.mjs`: an explicit empty `--stacks` list means no optional plugins (it fell back to detection).
- Docs in English.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.4.0 it brings only the items in this section.
- `init`: Java verify steps use the same names and commands as `stack-java-spring` (`maven compile`, `maven verify`, `gradle compile`, `gradle check`). It no longer writes a Java toolchain step to `ci.yml`; `/stack-java-spring:setup` adds `setup-java` with the build's Java version to the `steps` region.
- `init`: `stack-python` and `data-nosql` left the catalog; init no longer writes them to `enabledPlugins`. Python projects keep their verify steps (ruff, pytest) and the `setup-python` CI step.

## 0.4.0

- `init`: the `.editorconfig` template marks EF Core migrations (`**/Migrations/*.cs`) as generated code. EF writes these files with a BOM, so `dotnet format --verify-no-changes` broke on every new migration.
- `shell-guard`: also applies the `guardedCommands` list from the project config. Each entry carries a regex matched case-insensitively against a command segment (`program arg arg`), a decision (`ask` or `deny`) and a reason. The setups of devops and cloud plugins add their dangerous commands here. An invalid pattern is ignored; it never weakens the built-in rules.
- `init`: no longer writes a .NET toolchain step to `ci.yml`. `/stack-dotnet:setup` adds that step itself, with the NuGet cache, to the `steps` region; the two do not clash.
- `init`: the verify job of the `ci.yml` template has three marked regions: `services`, `steps` and `after`. Stack plugins' setups write their own block into them and update it with `--refresh`; everything outside the regions belongs to the project ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)). Stack setups add the regions themselves to an older `ci.yml` without them.

## 0.3.1

- `init`: stack detection now looks at every `package.json`. Before, only the root file was read; in workspace monorepos `apps/*` and `packages/*` were not seen, Next/Drizzle/Postgres were missed and only `stack-node` was suggested. Found in a real session in the sample app.
- `verify-gate`: if an attempt turns red with exactly the same output as the previous blocked attempt, it allows stopping and shows a warning. That is usually a pre-existing failure unrelated to the task. Before, three rounds were spent on the same failure; for changing failures the three attempts remain.

## 0.3.0

- A `migrationsMutable` list in the config. Files in migration folders that their own tool updates (Drizzle `meta/_journal.json`, Prisma `migration_lock.toml`, EF Core `*ModelSnapshot.cs`, Flyway `R__*.sql`) may change after the merge. A project can add its own entries. data-sql's CI check uses the same list ([ADR-0007](../../docs/adr/0007-migration-safety.md)).
- The glob matcher supports `{a,b}` alternation (for `format` entries, for example `**/*.{ts,tsx}`).
- `init`: the handover step says to run `/<plugin>:setup` for every enabled stack, data and design plugin ([ADR-0006](../../docs/adr/0006-stack-contract.md)).

## 0.2.1

- `shell-guard`: also catches writes to protected paths and merged migrations through the shell. Before, only the Edit/Write tools were checked; commands such as `cat <<EOF > .github/...`, `echo >> CLAUDE.md`, `tee`, `sed -i`, `perl -i`, a `cp`/`mv`/`install` target, `rm`/`truncate`/`touch`, `dd of=` and PowerShell `Set-Content`/`Remove-Item` could get around edit-guard. The same rules now apply: approval for a protected path, refusal for a merged migration. Directory targets (`rm -rf .github`) are recognized too. Found in a real Claude Code session (dogfooding).
- `init`: in a session that cannot give approval (non-interactive) it does not write a protected file another way; it shows the content to the user and stops. It now says explicitly that `--full` runs the `fast` steps first.
- The action pins in the `ci.yml` template were aligned with this repository's workflows (`actions/checkout` v7.0.1, `actions/setup-node` v7.1.0). From now on `npm run validate` fails on drift.

## 0.2.0

- `shell-guard`: asks before a direct push to a protected branch (`main`, `master`, `develop`, `release/*`, `prod*`).
  - Explicit refspecs (`git push origin main`, `HEAD:main`) and the implicit push of the current branch (`git push`, `git push origin HEAD`) are covered.
  - An implicit force push to a protected branch is now refused.
  - It also asks before `git push --all` and a `+refspec`.
  - Why: Free has no branch protection ([ADR-0003](../../docs/adr/0003-law-layer-on-github-free.md)).
- Protected paths grew: all of `.github/**` (before, only `workflows/**` and `CODEOWNERS`) and `.githooks/**`.
- `init`:
  - A new `.githooks/pre-push` template stops direct pushes to a protected branch. `init` sets `core.hooksPath` for the current clone.
  - `.githooks/` added to CODEOWNERS.
  - The setup actions in the `ci.yml` template and those added per stack are now pinned to a full commit SHA (Semgrep `github-actions-mutable-action-tag`).
  - A justified `nosemgrep` for `shell: true` in `format-dispatch` and the `scripts/verify.mjs` template. The commands come from the protected project config, and running `.cmd` on Windows needs a shell.
  - The handover step suggests `/governance:setup` and `/work-github:setup`. The branch protection suggestion now checks whether the plan offers it.
- `plan`: a `#N` in the description was read as a YAML comment and cut off the rest of the description; fixed. Claiming issues moved to work-github's `take-issue` skill.
- `pre-pr`: calls governance's `compliance-auditor` agent for relevant changes. work-github's `pr` skill opens the PR.
- The hook library (`io`, `paths`, `plugin`, `state`) is now copied from `shared/hooks-lib/` at the repository root. The message prefix takes the plugin name from `plugin.json`.

## 0.1.0

- The engineering constitution (`constitution.md`), injected at the start of every session by the SessionStart hook.
- Safety hooks, all fail closed, exec-form Node and Windows/macOS/Linux compatible:
  - `shell-guard`: catches dangerous Bash and PowerShell commands and blocks reading secret files.
  - `read-guard`: closes secret files to the Read and Grep tools.
  - `edit-guard`: asks before writing protected paths, forbids changing a merged migration and looks for secrets in written content.
- Convenience hooks, all fail open:
  - `format-dispatch`: runs the project's formatter on the edited file.
  - `audit-trail`: writes actions to a local trail file without storing content.
  - `verify-gate`: when the session changed something, `verify --fast` must be green before the work ends.
  - `session-context`: summarizes the project's state at the start of a session.
- Skills:
  - `init`: deterministic scaffolding, stack detection and the project template.
  - `plan`, `implement`, `verify`, `pre-pr`.
  - `adr`, `guardrail`, `env-request`.
- Agents: `architect`, `reviewer`, `security-auditor`, `test-engineer`.

## 0.0.1

- Skeleton created (phase 0).
