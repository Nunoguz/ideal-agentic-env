# ADR-0007: Migration safety: immutability in CI, linting with our own rule set

- **Status:** Accepted
- **Date:** 2026-11-23

## Context

Item 12 of the constitution and core's edit-guard say: "A merged migration is never changed." But that rule lived only
in the **Rule** layer. It stopped Claude, not people or other tools. Under CLAUDE.md's layering rule, anything
described as "must never happen" must also be enforced in CI.

The second risk is migrations that are not merged yet but are dangerous. They cause outages or data loss silently:

- building an index without `CONCURRENTLY`,
- adding a constraint without `NOT VALID`,
- adding a `NOT NULL` column without a default,
- changing a column's type in place,
- breaking running code with `DROP` or `RENAME`.

The plan suggested **squawk** for Postgres: an Apache-2.0 linter that reads SQL with a real parser.

## Decision

1. **Immutability and linting in one script.** data-sql:setup installs a dependency-free Node script,
   `migration-check.mjs`, under the project's `.github/scripts/`. `.github/**` is a protected path, so the script is
   owned through CODEOWNERS. Setup also adds the script to the `verify.fast` steps, so Claude's Stop hook, the
   developer's terminal and CI run the same check (PLAN §2: one verify command).
2. **The immutability rule.**
   - If a file that exists on the base branch and matches the `migrations` globs is changed, renamed or deleted, the
     check turns red.
   - The base is `origin/$GITHUB_BASE_REF` on a PR and the merge base with the default branch locally. On a push to
     `main` the check is skipped: that commit's PR already ran it, and change-audit catches commits that reach `main`
     without a PR.
   - Files that their own tool updates are exceptions (`migrationsMutable`): Drizzle's `meta/_journal.json`, Prisma's
     `migration_lock.toml`, EF Core's `*ModelSnapshot.cs` and Flyway's repeatable `R__*.sql` migrations. The same list
     was added to core's edit-guard; a test keeps the two lists identical.
3. **Our own small rule set for linting.** Only migrations added or changed since the base are checked; old
   migrations produce no red.

   | Rule | Dialect |
   | --- | --- |
   | `index-concurrently` | PostgreSQL |
   | `add-column-not-null` | all |
   | `set-not-null` | PostgreSQL |
   | `alter-column-type` | all |
   | `constraint-not-valid` | PostgreSQL |
   | `drop-or-rename` | all |
   | `destructive-dml` | all |

   - Operations on a table created in the same file produce no finding, so the new-table SQL Drizzle generates passes
     clean.
   - A finding that really is safe is accepted in the file with a reason:
     `-- migration-check: allow <rule> <reason>`. The reason is visible in the PR.
   - A missing `lock_timeout` is only a warning.
4. **squawk is not adopted for now.** Why:
   - The check running locally and in CI **with the same command** is a principle. squawk could do that only by
     downloading a binary onto every developer machine, either a sha256-verified download or an npm package's
     postinstall download; both add a supply-chain step on every machine.
   - Running it only in CI means a separate workflow and more minutes, and the rules would drift from local verify.
   - The patterns we want to find are limited and well defined. A tested, dependency-free rule set catches them.

## Consequences

**Positive**

- "A merged migration never changes" now lives in the Law layer too.
- No extra binary, workflow or Actions minutes.
- The rules are ours and tested. They also work on MySQL and SQL Server; only the PostgreSQL-specific rules switch off.

**Negative and risks**

- A regex-based rule is less precise than a real parser. Dynamic SQL, `DO $$ ... $$` blocks and unusual spellings can
  slip through. It is a safety net; the `db-reviewer` agent and human review continue.
- If the check cannot find the base branch (the first commit, a shallow clone), it skips itself and says so. In CI it
  fetches the base itself.
- `CONCURRENTLY` does not run inside a transaction. With tools that run migrations in a transaction (for example
  Drizzle's migrator), the finding is resolved by a separate non-transactional step or a justified `allow`.

## Alternatives considered

- **squawk in CI with a pinned binary:** to be reconsidered in phase 5, as an extra CI job that runs only when a
  migration changes (a `paths` filter).
- **Only the core hook:** leaves every path other than Claude open (people, IDEs, other tools).

## Addendum: EF Core migrations (2026-11-23, phase 4)

EF Core migrations are C# files (`Migrations/<timestamp>_<name>.cs`), not SQL. We could apply the same rules to EF Core
in two ways:

1. Generate SQL with `dotnet ef migrations script` and run it through the existing rules. That needs the `dotnet-ef`
   tool, a build and a database provider: heavy for `verify --fast`, and extra setup both locally and in CI.
2. Read the C# file through its `MigrationBuilder` calls.

**Decision:** the second. `migration-check` parses the `migrationBuilder.<Operation>(...)` calls in the `Up()` body by
balancing parentheses. The rule ids are the same as for SQL: `drop-or-rename`, `add-column-not-null`,
`alter-column-type`, `set-not-null`, `index-concurrently`, `constraint-not-valid`. Text inside
`migrationBuilder.Sql("...")` goes through the SQL rules. Operations on a table created in the same migration are exempt,
as in SQL. `Down()` is not read, because it reverts `Up()`. `*.Designer.cs` and `*ModelSnapshot.cs` are generated by the
tool.

On SQL Server, an index built without `ONLINE = ON` is a **warning**, not an error: the option exists only in the
Enterprise edition and Azure SQL.

Limits: interpolated (`$"..."`) SQL is not read, and the SQL the ORM generates is not itself checked. So the
`efcore.md` rule asks for the output of `dotnet ef migrations script --idempotent` to be reviewed in the PR.

## Links

- [ADR-0003](0003-law-layer-on-github-free.md), [ADR-0006](0006-stack-contract.md),
  `plugins/data-sql/skills/setup/templates/.github/scripts/migration-check.mjs.tmpl`
