# ADR-0021: Raise the Claude Code floor to 2.1.332 for PreSkillShellCommand

- **Status:** Accepted
- **Date:** 2026-12-02
- **Supersedes:** the floor in [ADR-0014](0014-engines-and-dependencies.md) (2.1.323)
- **Related:** [ADR-0002](0002-cross-platform-hooks.md), [ADR-0012](0012-v1-versioning-promise.md), [ADR-0019](0019-read-only-database-access-and-confirmation.md), PR 5 of [the mobile, game, backend and product plan](../plans/2026-12-mobile-game-backend-product.md)

## Context

A skill or command can inject shell commands that run as it loads (`` !`command` `` in its body). PreToolUse hooks
never see those commands, so core's shell-guard, and with it every guard, project rule and typed confirmation
(ADR-0019), could be bypassed by a skill, including a third-party one. Claude Code 2.1.332 added the
`PreSkillShellCommand` event (hooks reference, read on 2026-12-02):
- input: `tool_name` (`Bash` or `PowerShell`), `tool_input.command`, `command_name` (the skill), `command_source`,
  `invoked_by`, plus the common fields; matcher `Bash|PowerShell`;
- exit 2, `deny` or `decision: "block"` stops the command; the skill still loads and Claude reads
  `[not run: blocked by hook: <reason>]`;
- `ask`, `defer` or an `updatedInput` also block: the event can refuse a command but cannot approve or change one;
- `onFailure: "block"` keeps a failing hook from letting the command through; the event allows no async hooks.

The plan also proposed `optionalDependencies` (2.1.331). The changelog announces the key, but the plugin reference
and the dependency page document only `dependencies` (strings or `{ name, version, marketplace }`), with no schema for
optional ones.

The plan's question 6 asked when the floor may move. The owner decided on 2026-12-02: now.

## Decision

1. **Floor 2.1.332.** Every plugin states `"engines": { "claude-code": ">=2.1.332" }`; `ENGINES_FLOOR` in
   `scripts/validate.mjs` is 2.1.332; CI validates and runs evals with Claude Code 2.1.334, the newest release.
2. **core's `skill-shell-guard`** (PreSkillShellCommand, fail closed: `onFailure: "block"`, and a crash exits 2). It
   applies shell-guard's rules (dangerous commands, project rules, secret-file reads, shell writes to protected paths
   and merged migrations) to injected commands. Because the event cannot ask, every finding blocks: a `deny` for its
   reason, an `ask` or `confirm` because the user cannot approve a load-time command. The reason tells Claude to run
   the command as a normal tool call, where shell-guard asks the user. The rules live in one shared module
   (`hooks/lib/shell-findings.mjs`) used by both hooks.
3. **`optionalDependencies` is not adopted** until the documentation describes its schema. Plugins keep
   `dependencies: ["core"]`; soft relations stay in prose (for example growth's README pointing to design).
4. **Versions:** core minor (new hook), every other plugin patch, each with a migration note: update Claude Code, then
   run `/core:update`.

## Consequences

- Skills can no longer run a denied, approval-needing or confirmation-needing shell command at load time, in any
  project that has core.
- People on Claude Code older than 2.1.332 stop receiving plugin updates until they update; Claude Code keeps their
  installed versions working. This is why the bump is a patch and not a major version under ADR-0012: nothing changes
  for a project until its people can run the new version. The owner announces the change.
- Local evals need Claude Code 2.1.332 or newer, or the plugins do not load.
- What the user sees for a blocked load-time command (a "Not run in /<skill>" line) and the behaviour with Remote
  Control connected (the reason only in the debug log) come from the documentation and were not tried live.
