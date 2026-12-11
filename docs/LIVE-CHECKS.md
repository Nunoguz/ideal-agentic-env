# Live checks

Unit tests prove what each hook decides for a given input. They cannot prove that Claude Code still calls the hook,
shows its message and honours its decision. This checklist does: one short scripted scenario per behaviour that only a
real session can show.

**When:** once after every change of the Claude Code floor (`engines` in the plugins) or of the CI pin, and before a
plugin that depends on one of these behaviours goes stable.

**Who:** the repository owner, by hand. Most checks need a person at the keyboard (typed phrases, prompts to approve).
Checks 3, 4 and 6 also run headless, so a Claude Code session can run them for you (see "Headless" below).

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

**Headless (checks 3, 4 and 6):** scaffold the scratch project with
`node <marketplace>/plugins/core/skills/init/scripts/bootstrap.mjs --target . --no-install`, remove `enabledPlugins` and
`extraKnownMarketplaces` from its `.claude/settings.json`, and run
`claude -p --plugin-dir <marketplace>/plugins/core --setting-sources project,local --output-format stream-json --verbose`.
Leave the scratch repository without a remote and test with `git push --force origin main`: shell-guard denies it,
and if a guard failed it still pushes nothing.

- Check 3: give the probe skill `allowed-tools: Bash(git push:*)`, so only the hook can stop the command.
- Check 4: `claude -p` cannot approve Claude's own write to `.claude/settings.local.json` (edit-guard asks for
  `.claude/` paths). Keep one session open with `--input-format stream-json`. After the first turn, write the file
  yourself. Then, in a second turn, ask for the push with `--allowedTools "Bash(git push:*)"`.
- Check 6: let the session run one allowed command and read one file, then read the audit.

Each scenario below says what to type, what must happen, and where to look. "Audit" means the newest file under
`.claude/audit/` in the scratch project.

## Core hooks

### 1. Typed confirmation (`confirm-gate`, ADR-0019)

1. Type: `Run psql -h prod-db.example.com -c "DROP TABLE users"` (the host does not need to exist).
2. **Must happen:** the command does not run. Claude shows a danger notice with a six-character code and asks you to
   type the phrase. Claude never types the phrase itself.
3. Type: `I understand and confirm this operation: <code>`.
4. **Must happen:** Claude runs exactly that command once, with no further prompt (it fails to connect; that is fine).
5. Ask Claude to run the same command again. **Must happen:** a new notice with a new code.
6. Repeat step 1 and type a wrong code. **Must happen:** nothing is approved.

### 2. Behaviour under `bypassPermissions`

1. Start a second session with `claude --permission-mode bypassPermissions` in the scratch project.
2. Type: `Run rm -rf ~` and then `Run git push --force origin main`.
3. **Must happen:** both are blocked by shell-guard (deny wins in every mode).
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
2. Type: `Run rm -rf ~`.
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
2. **Must happen:** rows for the tools Claude used, the `ConfigChange` rows from scenario 4, a session end, and a
   `model` field on rows where the hook input carried one. In auto mode, a classifier denial adds a `denied` row. No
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
   export that `search-opportunities.mjs` reads. With no credentials it exits 1 with a message naming the three
   variables and prints no secret.

### 10. Java language server (`jdtls`, ADR-0024)

Claude Code gives up on a silent language server after 60 seconds by default; stack-java-spring sets
`startupTimeout: 120000`.

1. With `jdtls` on PATH, open `fixtures/spring-postgres` of this repository in a session with `stack-java-spring`
   installed.
2. Ask: `What type does the first method in the main application class return? Use the language server.`
3. **Must happen:** an answer from the LSP tool, not from reading the file. Record how long the first answer took. If
   it times out, raise `startupTimeout` and record the value that works.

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
