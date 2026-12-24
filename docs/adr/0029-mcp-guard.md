# ADR-0029: The same guard for MCP tools as for the shell

- **Status:** Accepted (core 1.12.0)
- **Date:** 2026-12-22
- **Extended by:** [ADR-0036](0036-files-through-mcp-tools.md) (files that a tool names)
- **Related:** [ADR-0002](0002-cross-platform-hooks.md), [ADR-0019](0019-read-only-database-access-and-confirmation.md),
  R2 of [the refresh plan](../plans/2026-12-refresh.md)

## Context

core's safety hooks matched the shell, read and edit tools only. `gh pr merge` asked the user; `merge_pull_request` on a
GitHub MCP server did not, and neither did `DROP TABLE` sent to a database server. This marketplace ships no MCP server
(the admission policy prefers a CLI), but a project, a plugin or a claude.ai connector can add one, and the
constitution's law on irreversible actions does not depend on the route.

## Decision

1. **`mcp-guard`: PreToolUse on `mcp__.*`, fail closed** (`onFailure: "block"`, and a crash denies), dormant outside
   set-up projects, recorded in the audit trail like the other guards.
2. **It asks; it does not deny,** for merges, releases, deleting something valuable (repository, branch, database,
   bucket, cluster and similar), secrets, deploys, migrations and file writes to a protected branch. That is what
   shell-guard answers for the same actions.
3. **It reads the tool's name and input, not the server's name.** Whoever adds a server names it, and claude.ai
   connectors can appear under an id.
4. **SQL and shell text in the input goes through shell-guard's rules,** so `DROP DATABASE` is denied here too. A
   command that needs typed confirmation is denied with a pointer to the Bash tool, because the approval is bound to an
   exact shell command.
5. **Few false prompts.** A tool whose name starts with a read verb passes. Deleting comments, labels, messages or list
   items does not ask. A `query` counts as SQL only when it starts like SQL and the tool runs queries.

## Consequences

- One Node process (tens of milliseconds) per MCP call in set-up projects.
- A tool with an unclear name (`execute`, `call_api`) and an opaque payload is not recognised. The guard is a safety net;
  branch protection, CI and least-privilege credentials stay the boundary.
- A project that wants a stricter or looser answer for one tool uses Claude Code's own `permissions` rules, which
  accept MCP tools and, from 2.1.352, one of their parameters.

## Rejected

- **A list of known servers and tools:** precise, but out of date the week a server renames a tool.
- **Asking for every MCP write:** people stop reading prompts that appear all the time.
- **Permission rules in the scaffolded settings:** they need exact server names, which differ per machine.
