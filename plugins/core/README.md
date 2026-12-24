# core

> **Status:** Stable, 1.x. Every project needs it.

The foundation of the environment. It brings:

- an engineering constitution that applies in every session of a set-up project,
- hooks that enforce the rules in code, not in prose,
- the plan → implement → verify → pull request workflow,
- one-step project setup (`/core:init`) and plugin management (`/core:plugins`).

## Install

Node 20 or newer is the only requirement.

```bash
claude plugin marketplace add Nunoguz/ideal-agentic-env
```

```bash
claude plugin install core@ideal-agentic-env
```

This installs core for your user, so `/core:init` is available in every project. **core is dormant until a project is set up:** in a folder without `.claude/ideal-agentic-env.json` (in it or in a parent folder), its hooks do nothing and the session gets one hint line instead of the constitution ([ADR-0013](../../docs/adr/0013-one-step-onboarding.md)).

## Set up a project: `/core:init`

One command:

1. detects the stack and shows a checklist of plugins (detected ones marked),
2. installs the chosen plugins at project scope, plus `governance` and `work-github`,
3. writes the scaffold, add-only: `CLAUDE.md`, `REVIEW.md` (what `/code-review` looks for in this project), `scripts/verify.mjs`, CI, the PR template, `.githooks/pre-push` (and sets `core.hooksPath`), `.claude/settings.json`, `.claude/ideal-agentic-env.json`,
4. runs every chosen plugin's setup script straight from its installed copy,
5. runs `verify --fast`.

`/core:update` updates every plugin the project uses (and installs any this clone lacks), re-runs their setups with `--refresh` and runs `verify --fast`. Files the project edited are kept and reported. `/core:plugins` adds or removes plugins later. Removing a plugin takes back its rules, CI blocks, verify and format entries and unedited managed files. Edited files and Dependabot entries stay and are reported. The script behind both is `skills/init/scripts/bootstrap.mjs`; `--no-install` prints the `claude plugin install` commands instead of running them.

Claude Code (2.1.349 and newer) does not load a project's plugins before they are installed on that machine. A session with core warns when another plugin of the project is missing. For a session without core, the scaffolded `CLAUDE.md` has a "Required plugins" section that makes Claude say so. See [joining a project](../../docs/GETTING-STARTED.md#joining-a-project-that-is-already-set-up).

## Hooks

All hooks run as exec-form Node and behave the same on Windows, macOS and Linux ([ADR-0002](../../docs/adr/0002-cross-platform-hooks.md)). They act only in set-up projects.

**Safety hooks (fail closed):** if the hook crashes, the action is blocked.

- **`shell-guard`** (PreToolUse, Bash and PowerShell):
  - **Blocks:** deleting the root or home directory, piping a download into a shell (`curl | sh`), force-pushing a protected branch, `DROP DATABASE`, reading secret files.
  - **Asks first:** a direct push to a protected branch (also `git push` while on `main`), pushing a version tag, `reset --hard`, force push, `TRUNCATE` and `DELETE` without `WHERE`, `kubectl delete`, `terraform destroy`, `publish`, `gh pr merge`, `sudo`.
  - **Typed confirmation:** a project rule with `"decision": "confirm"` (for example data-sql's rules for destructive commands against a production-looking database) blocks the command and shows a danger notice with a one-time code. It runs only after the user types `I understand and confirm this operation: <code>` (or `Anladım ve bu işlemi onaylıyorum: <code>`) in their own message, once, for that exact command, within 10 minutes. No further prompt follows the typed phrase ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)).
- **`mcp-guard`** (PreToolUse, MCP tools): the same answers when an action comes through an MCP server instead of the shell. **Asks first** for merges, releases, deleting repositories, branches, databases and similar, changing secrets, deploys, database migrations and writes to a protected branch; destructive SQL and shell commands in the input follow shell-guard's rules (`DROP DATABASE` is blocked). It recognises clear tool names, not every server ([ADR-0029](../../docs/adr/0029-mcp-guard.md)). When the input names a file, `read-guard`'s and `edit-guard`'s answers apply: a secret file is not read, uploaded or copied, a protected path **asks first**, a merged migration is blocked ([ADR-0036](../../docs/adr/0036-files-through-mcp-tools.md)). Other reads pass.
- **`skill-shell-guard`** (PreSkillShellCommand, Bash and PowerShell): the shell commands a skill or command injects as it loads get the same rules. This event can block but cannot ask, so anything shell-guard would block, ask about or want typed confirmation for is not run; Claude runs it as a normal command instead, where you are asked ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).
- **`confirm-gate`** (UserPromptSubmit): reads the user's own message for that phrase and approves the matching command. Claude cannot write the user's message, so it cannot approve itself. A crash approves nothing.
- **`read-guard`** (PreToolUse, Read and Grep): blocks reading secret files such as `.env`, `*.pem` and SSH keys; `.env.example` is allowed.
- **`edit-guard`** (PreToolUse, edit tools):
  - **blocks** changes to a merged migration,
  - **blocks** content that contains a secret in a known format,
  - **asks** before writing a protected path: `.claude/`, `.github/`, `.githooks/`, `scripts/verify.mjs`, `CLAUDE.md`, `REVIEW.md`.
- **`config-guard`** (ConfigChange): a settings change made during a session that sets `disableAllHooks` or disables core in the project's settings does not take effect in that session. It applies when you start a new session. Claude Code shows no message for this; the block is recorded in `.claude/audit/` ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)).

**Convenience hooks (fail open):** if the hook crashes, the action goes on.

- **`format-dispatch`** (PostToolUse): runs the project's formatter on the edited file.
- **`audit-trail`** (PostToolUse, PermissionDenied, SessionEnd): records which tool touched which file or program, auto mode denials and session ends under `.claude/audit/`; config-guard adds every configuration change, and the guards add what they denied, asked about or held for typed confirmation, with the rule's reason. Content and full commands are never stored.
- **`verify-gate`** (Stop): after changes in the session, Claude cannot finish until `scripts/verify.mjs --fast` is green. After 3 attempts it stops with a warning.
- **`session-context`** (SessionStart): adds the constitution and the project status (branch, recent plans, setup state), again after each compaction.
- **`compact-context`** (PreCompact): asks the compaction summary to keep the active plan and its verified slices, failing checks, and each approval with the single action it covered.

The blocking patterns are a safety net, not the boundary. The boundary is CI plus branch protection. Where the hosting plan has no branch protection (GitHub Free, private repository), three controls take its place ([ADR-0003](../../docs/adr/0003-law-layer-on-github-free.md)): the `.githooks/pre-push` hook, shell-guard's approval for pushes to a protected branch, and governance's `change-audit` workflow.

## Git hook: `.githooks/pre-push`

`/core:init` installs it and enables it in the current clone. It stops direct pushes to a protected branch. The one exception is the first push to an empty remote (no branches at all), which may create the default branch, because no pull request can target a branch that does not exist yet; if the remote cannot be listed, the push is blocked. Every teammate enables it once per clone:

```bash
git config core.hooksPath .githooks
```

In an emergency `git push --no-verify` bypasses it; governance's `change-audit` still records the push.

## Skills

| Skill | When |
| --- | --- |
| `/core:init` | Setting a project up (typed by the user only) |
| `/core:plugins` | Adding or removing plugins (typed by the user only) |
| `/core:update` | Updating every plugin and refreshing the files they manage (typed by the user only) |
| `/core:quality` | Limits for changed code: coverage, copies, complexity (typed by the user only) |
| `/core:go-live` | Is the project ready for production, line by line with evidence (typed by the user only) |
| `plan` | An approved plan before code (`docs/plans/`) |
| `implement` | Executing an approved plan slice by slice, test first |
| `verify` | Running the checks and finding the root cause of a red one |
| `debug` | From a bug report to a proven cause, a fix and a regression test |
| `pre-pr` | The last gate before a pull request |
| `adr` | Recording a hard-to-reverse decision |
| `guardrail` | Turning a recurring trap into a path-scoped rule, enforced by a test or lint where possible |
| `env-request` | Requesting a change to a protected path instead of making it |

## Agents

- **`architect`** (opus): design options and trade-offs.
- **`reviewer`:** independent review against the plan, the constitution and the project rules; pre-pr pairs it with the built-in `/code-review`.
- **`security-auditor`:** OWASP ASVS-focused security audit.
- **`test-engineer`** (sonnet): writes tests only, never production code.

`architect`, `reviewer` and `security-auditor` have no Edit or Write tools but do have shell access, so their read-only role is an instruction, not a technical limit. Broad code searches use Claude Code's built-in `Explore` agent.

## Project config: `.claude/ideal-agentic-env.json`

```json
{
  "verify": {
    "fast": [{ "name": "lint", "run": "npm run lint" }],
    "full": [{ "name": "test", "run": "npm test" }],
    "timeoutSec": 240
  },
  "format": [{ "glob": "**/*.ts", "run": "npx prettier --write {file}" }],
  "protectedPaths": [],
  "migrations": [],
  "secretFiles": []
}
```

The safety lists (`protectedPaths`, `migrations`, `secretFiles`) can only **add** to the defaults: a broken or malicious config cannot turn protection off. When a command differs between Windows and Unix, give `run` as `{ "posix": "./mvnw verify", "win32": "mvnw.cmd verify" }`.

### Optional: limits for changed code

`/core:quality` adds a `"quality"` section and the step `quality limits`. It compares the branch with the default branch, so an old project stays green ([ADR-0033](../../docs/adr/0033-quality-limits.md)). In CI it fetches the pull request's base itself; a shallow checkout is enough.

```json
"quality": {
  "coverage": { "reports": ["coverage/lcov.info"], "minimum": 80, "ignoreBelow": 10 },
  "duplication": { "lines": 12 },
  "complexity": { "reports": ["reports/eslint.json"], "rules": ["complexity"] }
}
```

## What it does not cover

- **Releases:** they belong to `work-github`'s `release` skill; core only asks before a tag is pushed or a release is created.
- **Whether tests would notice a bug:** the coverage limit counts lines that ran. No mutation testing.
- **Production itself:** `/core:go-live` judges the evidence a person recorded. It opens no link and tests nothing on a server.
- **Code that runs inside a game engine's editor:** the guards do not read C# sent to Unity or Python sent to Unreal.
- **What an MCP server does by itself:** `mcp-guard` sees the files a call names. It does not see a path inside a script, or a search that returns lines of a secret file.
- **Safety beyond Claude's own tools:** the hooks see what Claude runs. CI and branch protection cover everyone else.
