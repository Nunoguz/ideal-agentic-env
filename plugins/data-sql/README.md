# data-sql

> **Status:** Stable, 1.4.0.

Relational database discipline: safe migrations, index and query review, row-level security, and safe access to real
data. PostgreSQL, MySQL (and MariaDB) and SQL Server.

## What it does

- **Law layer: `migration-check`.** `/data-sql:setup` installs `.github/scripts/migration-check.mjs` and adds it to
  `verify.fast`, so Claude's Stop hook, the developer's terminal and CI run the same check:
  - **Immutability:** a migration that exists on the base branch and is changed, renamed or deleted fails. This rule
    used to live only in core's hook; now CI enforces it too.
  - **Lint:** long locks and silent data loss in new migrations: an index without `CONCURRENTLY`, a constraint without
    `NOT VALID`, a `NOT NULL` column without a default, an in-place type change, `DROP`/`RENAME`, `TRUNCATE`, or
    `DELETE`/`UPDATE` without `WHERE`.
  - A finding that is really safe is accepted in the file with a reason: `-- migration-check: allow <rule> <reason>`.
- **Law layer: `seed-check`.** Also in `verify.fast`: a new or changed seed file with values that can belong to a real person (e-mail, phone, card, IBAN,
  Turkish identity number), or a copy made by a database dump, fails. Folders: `seed`, `seeds`, `seeders`, `fixtures`, `testdata`, and `dataSql.seedPaths`. A
  harmless value is accepted in `dataSql.seedAccept` with a reason. It cannot recognise names and addresses of people.
- **Guards on destructive commands** ([ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md)).
  Setup writes them into `.claude/ideal-agentic-env.json`, and core's shell-guard enforces them:
  - **Ask:** SQL clients (`psql`, `pgcli`, `mysql`, `mariadb`, `mycli`, `sqlcmd`, `sqlite3`) running SQL that changes
    data, schema or permissions; `prisma migrate deploy|reset`, `prisma db push`, `drizzle-kit push`,
    `flyway migrate|clean|repair|undo`, `liquibase update|rollback|drop-all`, `dotnet ef database update|drop`.
  - **Typed confirmation:** the same SQL, a SQL script file, or a command that wipes the database (`flyway clean`,
    `prisma migrate reset`, `prisma db push --force-reset`, `liquibase drop-all`, `dotnet ef database drop`) against a
    production-looking target (`prod` or `production` in the command line or a leading environment assignment). The
    command is blocked with a danger notice; it runs only after the user types
    `I understand and confirm this operation: <code>` (or `Anladım ve bu işlemi onaylıyorum: <code>`) in their own
    message. The code works once, for that exact command, for 10 minutes.
  - Core already denies `DROP DATABASE`/`DROP SCHEMA` and asks before `DROP TABLE`, `TRUNCATE` and `DELETE` without
    `WHERE` in any command.
- **Rules (path-scoped):** SQL, migrations, PostgreSQL, MySQL, SQL Server, Drizzle, Prisma, EF Core and Flyway. They load only
  when SQL, migration and schema files are touched (for EF Core, `DbContext`, configuration and repository files).
- **EF Core:** `migration-check` checks EF Core migrations (`Migrations/*.cs`, except `Designer.cs` and
  `ModelSnapshot`) through their `MigrationBuilder` calls, with the same rule ids as SQL: `DropColumn`/`RenameColumn`,
  an `AlterColumn` type change, a non-concurrent `CreateIndex` (Npgsql `IsCreatedConcurrently()`), a foreign key on an
  existing table, and SQL inside `migrationBuilder.Sql("...")`. Only `Up()` is read. Accept with
  `// migration-check: allow <rule> <reason>`.
- **MySQL and MariaDB:** the `mysql.md` rule and lock checks of their own. `migration-check` stops a change that copies
  the table or blocks writes (a type change, a foreign key, `CHECK`, a stored column, a `FULLTEXT` or `SPATIAL` index, a
  character set conversion), renames through `CHANGE` and `RENAME TABLE`, and a `NOT NULL` column without a default,
  which MySQL fills with `0` or `''`. A statement with `ALGORITHM=INSTANT`, or `ALGORITHM=INPLACE, LOCK=NONE`, passes,
  because the server then refuses to copy the table. This repository's CI runs each of these claims against a real
  MySQL 9.7 and 8.4. MariaDB gets the same checks; they were not run against a MariaDB server.
- **Which database:** `dataSql.dialect` in the settings. Without it, `migration-check` reads Prisma's
  `migration_lock.toml` or Drizzle's `meta/_journal.json`, and otherwise assumes PostgreSQL.
- **SQL Server:** the `sqlserver.md` rule, and a warning for an index built without `ONLINE = ON` (Standard edition has
  no such option, so it is not an error).
- **CI:** when the project has a PostgreSQL, MySQL or SQL Server driver, a job service pinned to a digest is added to
  `ci.yml` ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)). The SQL Server `sa` password is derived from the
  run id; no password is written to a file. The SQL Server image is the Developer edition, free for development and
  testing.
- **SQL Server and the licence gate:** the native packages of `Microsoft.Data.SqlClient`
  (`Microsoft.Data.SqlClient.SNI.runtime`, `Microsoft.Identity.Client.NativeInterop`) show a non-SPDX ("non-standard")
  licence in OSV-Scanner and stop at governance's licence gate (seen in the fixture CI). They are native components
  Microsoft ships. They were **not** added to the default allowlist (the repository owner's decision, 2026-11-24). Each
  project that uses SQL Server accepts them itself: if that project's owner agrees, an entry with a reason and an end
  date goes into `osv-scanner.toml`, in a reviewed pull request. Vulnerability scanning continues:

  ```toml
  [[PackageOverrides]]
  name = "Microsoft.Data.SqlClient.SNI.runtime"
  ecosystem = "NuGet"
  license.ignore = true
  effectiveUntil = 2027-06-30
  reason = "Microsoft's native SQL Server client component (non-SPDX license), shipped with Microsoft.Data.SqlClient. Accepted by <owner> on <date>. Vulnerability scanning still applies."
  ```

  Repeat the same entry for `Microsoft.Identity.Client.NativeInterop`.
- **Config:** the detected ORM's migration folder is added to the `migrations` list, so core's edit and shell guards
  protect it too. The database type goes into `dataSql.dialect`, and the name of the read-only connection variable into
  `dataSql.readonlyUrlEnv` (default `DATABASE_URL_READONLY`).

## Skills and agent

| Component | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/data-sql:setup` | Applies the contract (`stack.json`) to the project, add-only. |
| `migration` | Automatic | Expand and contract, lock-free DDL, batched backfills. |
| `schema-design` | Automatic | Questions, patterns, a diagram to agree on, and a read-only lint of the catalog. |
| `seed-data` | Automatic | Invented reference, demo, test and volume data. |
| `query-review` | Automatic | Finds the most expensive queries, then query plans, indexes, N+1, pagination and pool size. |
| `rls` | Automatic | PostgreSQL row-level security and tenant isolation, with tests. |
| `db-explore` | Automatic | Looks at real data through a read-only role only, prefers a branch or staging copy, aggregates or masks personal data, explains slow queries. Without read-only access it gives the SQL to create a role and stops. |
| `db-reviewer` | Agent | Reviews migrations and data access code, read-only. |

## Installation

Run `/core:init` first.

```bash
claude plugin install data-sql@ideal-agentic-env --scope project
```

Then run `/data-sql:setup` in Claude Code. The reasons behind the decisions:
[ADR-0007](../../docs/adr/0007-migration-safety.md), [ADR-0019](../../docs/adr/0019-read-only-database-access-and-confirmation.md).

## What it does not cover

- **NoSQL databases,** search engines, data warehouses and streaming.
- **Monitoring over time:** `query-review` reads the counters when you ask. Dashboards and alerts are in `devops-selfhosted`.
- **Full-text search, JSON columns, partitioning and replication.**
- **MariaDB:** it gets the MySQL checks, but they were not run against a MariaDB server.
- **Backups:** see `devops-selfhosted`.
