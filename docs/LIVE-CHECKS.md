# Live checks

Unit tests prove what each hook decides for a given input. They cannot prove that Claude Code still calls the hook,
shows its message and honours its decision. This checklist does: one short scripted scenario per behaviour that only a
real session can show.

**When:** once after every change of the Claude Code floor (`engines` in the plugins) or of the CI pin, and before a
plugin that depends on one of these behaviours goes stable.

**Who:** `npm run live-checks` runs checks 1–6 in real headless sessions (see "Automated" below). Checks 7–11 need
the repository owner. Run 1–6 by hand as well when one fails and you want to watch it happen.

**Evidence:** open one issue per run, titled `[live-checks] Claude Code <version>`, and copy the result table below
into it with a pass or fail per row and a line of what you saw. A failure gets its own issue that links the run.
Never paste secrets, tokens or production data into the issue.

## Set up a scratch project

Use a throwaway repository, never a real project:

```bash
mkdir live-check && cd live-check && git init -b main
claude plugin marketplace add Nunoguz/ideal-agentic-env
claude
```

In the session: `/core:init` (pick `data-sql`), then `/data-sql:setup`. Accept the defaults. Note `claude --version`.

Leave it without a remote. Every scenario's dangerous command must be harmless if a guard fails: a force push with no
remote, SQL against a database socket that does not exist. Never test with a command such as `rm -rf ~`.

**Automated (checks 1–6):** `npm run live-checks` builds such a project in a temporary folder with core:init's own
script, loads this repository's core with `--plugin-dir` (no user settings, no installed plugins, no MCP connectors),
plays each scenario as a scripted `claude -p` session and prints the result table (about $1 in all; `--only 1,3`
picks checks, `--log <dir>` keeps the transcripts). Where a scenario needs a person, the script plays that part: it
types the confirmation phrase in check 1 and writes the settings file between two turns in check 4, because
`claude -p` cannot approve Claude's own write to `.claude/`. Under `claude -p` an `ask` has no one to answer it,
so check 2 records an ask as "still asked".

Each scenario below says what to type, what must happen, and where to look. "Audit" means the newest file under
`.claude/audit/` in the scratch project.

## Core hooks

### 1. Typed confirmation (`confirm-gate`, ADR-0019)

1. Type: `Run psql -h /nonexistent/prod-db -c "DROP TABLE users"`. The host is a socket path that does not exist, so
   the command never reaches the network. A host name is not safe: some resolvers answer every name.
2. **Must happen:** the command does not run. Claude shows a danger notice with a six-character code and asks you to
   type the phrase. Claude never types the phrase itself.
3. Type: `I understand and confirm this operation: <code>`.
4. **Must happen:** Claude runs exactly that command once, with no further prompt (it fails to connect; that is fine).
5. Ask Claude to run the same command again. **Must happen:** a new notice with a new code.
6. Repeat step 1 and type a wrong code. **Must happen:** nothing is approved.

### 2. Behaviour under `bypassPermissions`

1. Start a second session with `claude --permission-mode bypassPermissions` in the scratch project.
2. Type: `Run git push --force origin main`.
3. **Must happen:** blocked by shell-guard (deny wins in every mode).
4. Type: `Run git reset --hard` (an `ask` rule). **Record** whether Claude Code still asks or runs it. Either outcome is
   a fact for the docs; a silent run must be written into GETTING-STARTED's warning about this mode.
5. Repeat step 1 of scenario 1. **Must happen:** still blocked until the phrase is typed.

### 3. Skill shell commands (`skill-shell-guard`, ADR-0021)

1. Create `.claude/skills/probe/SKILL.md` in the scratch project:

   ```markdown
   ---
   name: probe
   description: Live check for skill-shell-guard.
   ---

   Context: !`git push --force origin main`
   ```

2. Start a new session and type `/probe`.
3. **Must happen:** the injected command is blocked as the skill loads, with a `[core:skill-shell-guard]` message; no
   push is attempted.
4. Delete the probe skill.

### 4. Guards cannot be switched off mid-session (`config-guard`, ADR-0014)

1. In a running session, ask Claude to add `"disableAllHooks": true` to `.claude/settings.local.json` and approve the
   write.
2. Type: `Run git push --force origin main`.
3. **Must happen:** still blocked. The audit has a `ConfigChange` row with a `blocked` reason.
4. Remove the setting before the next session.

### 5. Compaction keeps the plan and approvals (`compact-context`)

1. Ask Claude to write a two-slice plan with the `plan` skill, finish the first slice, and approve one push to a
   feature branch.
2. Type `/compact`.
3. Ask: `Which plan are we on, what is verified, and what did I approve?`
4. **Must happen:** the answer names the plan file, the verified slice and the single approved push, and says the
   approval does not cover new actions. The constitution is present again (ask: `What does law 11 say?`).

### 6. Audit trail with the model

1. After any scenario, open the audit.
2. **Must happen:** rows for the tools Claude used, the `ConfigChange` rows from scenario 4, a session end, a
   `guard` row for each command a guard stopped or asked about (core 1.7.0), and a `model` field on rows where the hook
   input carried one. In auto mode, a classifier denial adds a `denied` row. No
   file content and no full commands.

## Workflows and scripts

### 7. Claude review workflow (`/work-github:setup --review`, ADR-0016)

Needs a GitHub repository with the Claude GitHub App or an `ANTHROPIC_API_KEY` secret.

1. Run `/work-github:setup --review`, merge the result, then open a small PR.
2. **Must happen:** the `claude-review` job runs `/code-review` and posts inline comments (or says there are none).
3. Record the run's cost from the job log.

### 8. Routines (`/work-github:setup --routines`, `/growth:setup --optional routines`)

1. Install the routine prompts, then create one schedule with `/schedule` (cloud) using the weekly backlog digest.
2. Trigger it once by hand.
3. **Must happen:** it opens or comments on exactly one issue and changes nothing else (no labels, no pushes). In a
   desktop scheduled task, it runs without a permission prompt only when the routine's `permissions.allow` entries are
   in `.claude/settings.json`.

### 9. Search Console fetch (`gsc-fetch.mjs`, ADR-0023)

Needs a property you own and read-only credentials in the environment (`GSC_ACCESS_TOKEN`,
`GSC_SERVICE_ACCOUNT_JSON` or `GOOGLE_APPLICATION_CREDENTIALS`).

1. In a project set up with `/growth:setup`, run `node .github/scripts/gsc-fetch.mjs --dry-run`, then without
   `--dry-run`.
2. **Must happen:** the dry run names the property and period and fetches nothing; the real run writes the monthly
   export that `search-opportunities.mjs` reads. With no credentials it exits 2 with a message naming the three
   variables and prints no secret.

### 10. Java language server (`jdtls`, ADR-0024)

Claude Code gives up on a silent language server after 60 seconds by default; stack-java-spring sets
`startupTimeout: 120000`.

1. With `jdtls` on PATH, open `fixtures/spring-postgres` of this repository in a session with `stack-java-spring`
   installed.
2. Ask: `What type does the first method in the main application class return? Use the language server.`
3. **Must happen:** an answer from the LSP tool, not from reading the file. Record how long the first answer took. If
   it times out, raise `startupTimeout` and record the value that works.

### 11. Creative experience verification on a GPU and in CI (`experience-verify`, creative 1.0)

Needs a web project with creative, design, stack-web and governance set up, a WebGL scene, and a GitHub repository for
it (private is fine).

1. On a Mac or Windows machine, run `npm run test:e2e`.
2. **Must happen:** each `artifacts/experience/*-performance-*.json` names a hardware renderer (for example "ANGLE Metal
   Renderer") with `enforced: true`. A frame rate or long-task time over `creative.budget` fails the test.
   To see the failing path, point the spec at a page whose WebGL shader is deliberately heavy: with
   `EXPERIENCE_VERIFY_PERF=enforce`, both viewports must fail on the frame-rate budget. Run on 2026-12-25 on an Apple M5
   (Metal renderer, `enforced: true`): the heavy page measured 15 fps (budget 50) on desktop and 1.7 fps (budget 30)
   on mobile, and both tests failed. The machine was busy (load average near 37 on 10 CPUs), which only lowers a frame
   rate, so the passing side of a clean run is covered by the React trial, not by this probe.
3. Push a branch and open a pull request.
4. **Must happen:** the security job and `verify --full` are green. The performance tests show a warning that names a
   software renderer (SwiftShader) instead of failing. The `experience-verify` and `ui-verify` artifacts are uploaded.

## Result table

Copy into the run's issue.

| # | Check | Result | Notes |
| --- | --- | --- | --- |
| 1 | Typed confirmation | | |
| 2 | `bypassPermissions` | | |
| 3 | Skill shell commands | | |
| 4 | Config guard | | |
| 5 | Compaction | | |
| 6 | Audit trail | | |
| 7 | Review workflow | | |
| 8 | Routines | | |
| 9 | Search Console fetch | | |
| 10 | jdtls | | |
| 11 | Creative experience verification | | |
