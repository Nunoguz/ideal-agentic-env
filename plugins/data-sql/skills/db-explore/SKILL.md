---
name: db-explore
description: Look at real data safely - connect through a read-only role (DATABASE_URL_READONLY), prefer a branch or staging copy over production, aggregate or mask personal data, and explain slow queries with EXPLAIN on real data. If no read-only access exists, give the SQL to create one and stop. Use when the user asks to look at the data in a table, count or check records, or why a query is slow on real data.
---

# Explore a database safely

Claude reads data only through a read-only role; writing to a shared database is the user's action, and destructive
commands against production need their typed confirmation (core's confirm gate). Never print secrets or connection
strings.

## 1. Access

1. Read the variable name from `dataSql.readonlyUrlEnv` in `.claude/ideal-agentic-env.json` (default
   `DATABASE_URL_READONLY`) and check that it is set, without printing it: `test -n "$DATABASE_URL_READONLY" && echo set`.
2. If it is not set, stop. Give the user the SQL to create a read-only role from `references/readonly-roles.md` for their
   database (PostgreSQL, MySQL or SQL Server), tell them to store the URL in their environment or secret manager (never
   in the repository), and wait.
3. Never fall back to the read-write `DATABASE_URL`, and never ask for a password in chat.

## 2. Which database

Prefer a database branch (Neon, Supabase), a staging copy or a restored snapshot over production. The "Trusted
environment" section of the project's `CLAUDE.md` says which hosts are production. When the target is production, say
so before running anything, and keep queries light: `LIMIT`, no full scans of large tables in business hours, a
statement timeout (`SET statement_timeout = '15s'` on PostgreSQL).

## 3. Query

- Start from the schema (migrations, Prisma or Drizzle schema, `\d table`) and write the question as SQL.
- **Personal data:** never print personal data columns in full. Count, aggregate, or mask (`left(email, 2) || '…'`).
  Columns listed in governance's data inventory (`docs/compliance/data-inventory.md`) are personal; when unsure, treat a
  column as personal.
- **Slow queries:** `EXPLAIN (ANALYZE, BUFFERS)` runs the query; use plain `EXPLAIN` first on production. Propose the
  index or rewrite and hand it to the `migration` skill; never create an index from this skill.
- Run reads with the client's read-only connection, for example
  `psql "$DATABASE_URL_READONLY" -c "SELECT count(*) FROM orders WHERE customer_id IS NULL"`.

## 4. Report

The question, the SQL, the result (aggregated), and what it means. Name what you could not check.
