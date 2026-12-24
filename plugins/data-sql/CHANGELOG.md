# Changelog — data-sql

## 1.4.0

- **`query-review` finds the slow queries** (coverage plan D3): SQL for `pg_stat_statements`, MySQL's statement digests and Query Store, sorted by total time; tables that are
  read from start to end and unused indexes; and who holds connections. Two references: `slow-queries.md` and `pool-sizing.md`.
- `db-explore`'s role script has the grants these files need.
- This repository's CI plants a slow query on each database, finds it with these files, adds the index and compares.

## 1.3.0

- **New skill `schema-design`** (coverage plan D2): questions, patterns and a read-only lint of the catalog for PostgreSQL, MySQL and SQL Server.
- **New skill `seed-data`**: reference, demo, test and volume data, always invented. SQL that makes 200,000 orders for query plans and load tests.
- **`seed-check`**, a new step of `verify.fast`: e-mail addresses, phone numbers, cards, IBANs and Turkish identity numbers that can belong to a real person, and
  database dumps, stop a new or changed seed file. Files already on the base branch are not checked (`--all` does).
- This repository's CI runs the example schema, the lint and the volume data on PostgreSQL, MySQL 9.7 and 8.4, and SQL Server (`scripts/data-sql-check.mjs`).
- The MySQL rule says that `MD5()` is gone in 9.7.
- After the update, run `/data-sql:setup --refresh`.

## 1.2.0

- **MySQL gets what the plugin promised.** Until now the `mysql` profile only set the dialect: no rule was installed and
  `migration-check` had no MySQL lock checks.
  - New rule `mysql.md`: online and offline schema changes, metadata locks, implicit commits, types and collations,
    locking and deadlocks, and where MariaDB differs.
  - `migration-check` on MySQL and MariaDB: `table-copy` (foreign key, `CHECK`, stored column, `FULLTEXT` or `SPATIAL`
    index, character set conversion, dropped primary key); `CHANGE`, `RENAME TABLE` and `ALTER ... RENAME` as renames;
    `CHANGE` as a type change; every clause of an `ALTER TABLE` is read. `ALGORITHM=INSTANT`, or
    `ALGORITHM=INPLACE, LOCK=NONE`, is accepted. Warnings for a missing `lock_wait_timeout`, a missing algorithm and
    several schema changes in one migration.
  - A MySQL job service for CI, pinned by digest, for Node and .NET drivers. MySqlConnector, MySql.Data, Pomelo and
    Oracle's EF Core provider are detected.
  - This repository's CI runs the rule's claims against a real MySQL (`scripts/mysql-ddl-check.mjs`).
- Without `dataSql.dialect`, `migration-check` takes the database from Prisma's `migration_lock.toml` or Drizzle's
  `meta/_journal.json`. A Prisma project on MySQL, SQL Server or SQLite was checked with PostgreSQL's rules before.
- After the update, run `/data-sql:setup --refresh`. New findings can appear on MySQL projects, only for migrations that
  are not merged yet.

## 1.1.5

- `setup`'s argument hint lists every profile. The Flyway rule says to turn migration at startup off where the deployment runs migrations in their own step.
- The Prisma rule says to install an explicit stable version: npm's `latest` tag for `prisma` has pointed to a release candidate.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 1.1.4

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.1.3

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  This plugin's setup output does not change.

## 1.1.2

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 1.1.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.1.0

- New skill `db-explore`: looks at real data only through a read-only role (`DATABASE_URL_READONLY`, named in `dataSql.readonlyUrlEnv`), prefers a branch or staging copy, aggregates or masks personal data, explains slow queries. Without read-only access it gives the SQL to create a role (PostgreSQL, MySQL, SQL Server; `references/readonly-roles.md`) and stops ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)).
- Guarded commands, written by `/data-sql:setup`: SQL clients changing data, schema or permissions and migration tools (`prisma migrate deploy|reset`, `prisma db push`, `drizzle-kit push`, `flyway`, `liquibase`, `dotnet ef database update|drop`) ask first. Against a production-looking target, those SQL commands, SQL script files and the commands that wipe a database need the user's typed confirmation (core 1.4.0). Re-run `/data-sql:setup` to add them to an existing project.
- The README is now in English.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.2.0 it brings only the items in this section.
- **Flyway:** a new `flyway` profile and the `flyway.md` rule (forward-only, numbering, no `clean`, `ddl-auto=validate`, the database module). JVM drivers (`org.postgresql:postgresql`, `mssql-jdbc`, `mysql-connector-j`, MariaDB) and the Spring Boot JDBC/JPA starters detect the `sql`, `postgres`, `sqlserver` and `mysql` profiles. In a JVM project no database service is added to CI (tests use Testcontainers); setup says so, and says when Testcontainers is missing.
- README: SQL Server's native client packages did not join the default license allowlist (the repository owner's decision); an example of a per-project, expiring `[[PackageOverrides]]` entry.
- The shared setup library (`stack-lib.mjs`) was updated: Maven/Gradle manifests, a `dependencyPrefixes` condition, verify commands per platform, conditional Dependabot entries. The LSP check no longer runs the binary; it looks it up on PATH. This plugin's behaviour did not change.

## 0.2.0

- **EF Core:** a new `efcore` profile and the `efcore.md` rule (reviewing migrations and applying them in the deploy step, no `EnsureCreated`, `AsNoTracking`, N+1, injection through `FromSqlRaw`, `ExecuteUpdate`/`ExecuteDelete` skipping interceptors, concurrency tokens). `migration-check` checks EF Core migrations through their `MigrationBuilder` calls and runs the SQL inside `Sql("...")` through the SQL rules.
- **SQL Server:** the `sqlserver` profile now installs the `sqlserver.md` rule and is also detected through `Microsoft.EntityFrameworkCore.SqlServer`/`Microsoft.Data.SqlClient`. `migration-check` warns about an index built without `ONLINE = ON`. A SQL Server 2025 (Developer) job service in `ci.yml`.
- **PostgreSQL:** also detected through Npgsql and `Npgsql.EntityFrameworkCore.PostgreSQL`.
- `setup`: the CI scripts it installs are now managed files ([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)). `--refresh` updates them unless they were changed by hand; `--print <path>` shows the content to be written; `--adopt <path>` replaces an unmarked or hand-changed copy with the user's approval.
- `setup`: a rule file whose only change is the version in its mark is not counted as "outdated"; `--refresh` makes no needless change.
- The shared setup code moved to stack contract v2 ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)): `.csproj` manifests, `sdk`/`fileContains` conditions, the `{solution}` placeholder and `ci.yml` blocks.
- `setup`: in a project with a PostgreSQL driver (pg, postgres, Npgsql) it adds a digest-pinned PostgreSQL job service to `ci.yml` and says in a note how to set the connection.

## 0.1.1

- Setup no longer adds the same formatter again for files another plugin already formats; it adds only the extensions not yet covered. Before, with stack-node and stack-web installed together, prettier ran twice on `.ts` files (shared `stack-lib.mjs`).
- `migration-check`: the `lock_timeout` warning now appears only for migrations that change an existing table. Before, it also appeared on the first migration Drizzle generates (adding an FK to a table created in the same file).

## 0.1.0

- `migration-check.mjs` (installed under the project's `.github/scripts/`, a `verify.fast` step):
  - enforces the immutability of merged migrations in CI too;
  - lints new migrations for lock and data-loss risks. A finding is accepted only with a justified `allow` note ([ADR-0007](../../docs/adr/0007-migration-safety.md)).
- `stack.json` profiles:
  - `sql`, `postgres`, `mysql`, `sqlserver`, `drizzle`, `prisma`;
  - the database kind is written to `dataSql.dialect`;
  - Drizzle's migration folder is added to the protected paths.
- Rules: `sql.md`, `migrations.md`, `postgres.md`, `drizzle.md`, `prisma.md`.
- Skills: `setup`, `migration`, `query-review`, `rls`.
- Agent: `db-reviewer` (read-only).

## 0.0.1

- Skeleton created (phase 0).
