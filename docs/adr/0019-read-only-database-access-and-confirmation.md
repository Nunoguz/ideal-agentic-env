# ADR-0019: Read-only database access for agents, typed confirmation for irreversible commands, and API contracts

- **Status:** Accepted
- **Date:** 2026-12-02
- **Related:** [ADR-0002](0002-cok-platformlu-hook-tasarimi.md), [ADR-0007](0007-migration-guvenligi.md), [ADR-0014](0014-engines-and-dependencies.md), PR 3 of [the mobile, game, backend and product plan](../plans/2026-12-mobile-game-backend-product.md)

## Context

Teams want Claude to look at real data ("why is this query slow on real data", "how many users have no orders") and
to run migrations. Both can destroy data that cannot be recovered. Neon and Supabase recommend read-only access for
agents, plus branches; a branch does not replace read-only access.

The plan's open question 4 asked whether destructive SQL against a production-looking database should be `deny` or
`ask`. The owner chose `ask`, with a condition: people approve prompts without reading them, so one careless "yes" must
not be enough. The command must stop with an unmistakable danger notice, and run only after the user proves they
understood by typing a confirmation phrase, the way GitHub asks for the repository name before deleting it.

What Claude Code offers (hooks reference and permission modes, read on 2026-12-02):
- The permission dialog is yes or no; it has no text field and no styling. Approving a PreToolUse `ask` runs the
  command at once, so a second step cannot follow it.
- A PreToolUse `deny` reason goes to Claude, not to the user. A top-level `systemMessage` is documented as a warning
  shown to the user; whether every event displays it, and how emoji and multi-line text render, is not documented.
- A UserPromptSubmit hook receives the text the user submitted. It also fires on turns Claude Code starts on its own.
- Whether a hook's `deny` holds in `bypassPermissions` mode is not stated explicitly; deny rules in settings do.

## Decision

1. **Read-only by default.** data-sql's new `db-explore` skill connects only through a read-only role, named by
   `dataSql.readonlyUrlEnv` (default `DATABASE_URL_READONLY`). Without it, the skill gives the SQL to create the role
   (PostgreSQL, MySQL, SQL Server) and stops; it never falls back to the read-write URL. It prefers a branch or a
   staging copy, and never prints personal data columns in full.
2. **A third guard decision, `confirm`.** `guardedCommands` accept `ask`, `confirm` and `deny`; strictness is
   deny > confirm > ask. core's shell-guard turns `confirm` into:
   - **Block with a danger notice:** a `deny` whose `systemMessage` shows the user the command, why it is stopped, a
     checklist (backup or point-in-time recovery, the right target, a branch instead) and the phrase to type with a
     one-time six-character code. The reason tells Claude to show the notice verbatim, ask with "No, cancel" first,
     and never type the phrase.
   - **Typed phrase:** the user types `I understand and confirm this operation: <code>` or
     `Anladım ve bu işlemi onaylıyorum: <code>` in their own message. The new `confirm-gate` hook (UserPromptSubmit)
     turns it into an approval of exactly that command (by hash), in that session, used once, within 10 minutes. The
     phrase is exact; a wrong, expired, used or foreign code approves nothing.
   - **Run:** the identical command then passes shell-guard without another prompt; the typed phrase is a stronger
     check than a click. Any change to the command needs a new confirmation. A `deny` rule still wins.
   - **Fail policy:** shell-guard stays fail closed. confirm-gate is a fail-open hook in form (a crash is logged and
     the prompt goes through), but a crash approves nothing, so the command stays blocked.
3. **data-sql guards.** `ask` for SQL clients running SQL that changes data, schema or permissions, and for migration
   tools (`prisma migrate deploy|reset`, `prisma db push`, `drizzle-kit push`, `flyway migrate|clean|repair|undo`,
   `liquibase update|rollback|drop-all`, `dotnet ef database update|drop`). `confirm` for the same SQL, a SQL script
   file, or a command that wipes a database, when the command line or a leading environment assignment names a
   production-looking target (`prod` or `production` as a word). core already denies `DROP DATABASE` and
   `DROP SCHEMA` and asks before `DROP TABLE`, `TRUNCATE` and `DELETE` without `WHERE`; those rules stay.
4. **API contracts.** stack-node's `api-contract.md`: the OpenAPI document is generated from the route schemas (or
   written first), committed and checked; clients are generated from it; breaking changes are versioned. A
   `contract:check` script becomes the `contract` verify step.

## Consequences

- Destructive commands against production need two deliberate acts that Claude cannot perform for the user: reading
  a notice and typing a phrase with a code that changes every time.
- "Production-looking" is a heuristic on the command line. A command whose target hides behind a neutral variable
  (`psql "$DATABASE_URL" -c ...`) gets `ask`, not `confirm`. The real protection is that agents hold a read-only role
  and no production write credentials; the notice asks about backups for the same reason.
- The danger notice relies on `systemMessage` reaching the user, and on Claude relaying it as instructed. Both were
  tested only through the hook protocol, not in a live session in every client; the owner tries it once in the
  desktop app and the terminal.
- UserPromptSubmit also fires on turns Claude Code starts on its own (for example CI events). Such text would have to
  contain the exact phrase with a fresh random code that exists only in this session; the risk is accepted.
- Whether a hook `deny` holds in `bypassPermissions` mode is not documented; it must be checked before relying on it in
  that mode.
- A skill's inline shell commands bypass shell-guard until PR 5 adds the `PreSkillShellCommand` hook.

## Considered and not done

- **`deny` for production targets.** Blocks legitimate maintenance that a person decided on; they would run it outside
  Claude with no notice at all.
- **A second `ask` dialog.** Two clicks train people to click twice. The native dialog cannot hold a text field.
- **Checking a typed "yes".** Too easy to type without reading; the code ties the phrase to one notice and one command.
- **Reading connection strings to detect production.** The hook would handle secrets; the command line and the
  project's "Trusted environment" section are enough for a warning.
