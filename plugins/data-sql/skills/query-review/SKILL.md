---
name: query-review
description: Find and fix slow SQL - the most expensive queries from pg_stat_statements, Query Store or MySQL digests, query plans, missing or redundant indexes, N+1, unbounded scans, pagination, connection pool size. Use when a query, endpoint or the whole database is slow, connections run out, before adding an index, or when reviewing repository code.
---

# Review queries and indexes

## 0. No suspect yet

- **"The database is slow", or nobody knows which query:** `references/slow-queries.md`, with SQL for PostgreSQL, MySQL and SQL Server in `sql/`.
- **"Too many connections", timeouts while waiting for a connection, pool size:** `references/pool-sizing.md`.

## 1. Find the real queries

Read the repository or ORM code and write down the SQL it actually sends. For an ORM, enable its query logging locally or use its `toSQL()` / debug output. Look for:
- a query inside a loop (N+1),
- `select *`,
- a missing `limit`,
- `order by` without a unique tiebreaker,
- `like '%x'`,
- a function call on an indexed column (`lower(email) = $1` needs an expression index).

## 2. Read the plan

Run `explain (analyze, buffers)` (PostgreSQL), `explain analyze` (MySQL 8), or the actual execution plan (SQL Server). Run it only against a **local or disposable** database seeded with production-like volume (`seed-data`); never against production from a session. Check:
- seq scans on large tables,
- row estimates far from the actual counts (stale statistics),
- sorts spilling to disk,
- nested loops over large inputs.

## 3. Decide on indexes

- An index must serve a query that exists. Name the query it serves.
- Put the equality columns first, then the range or sort column. Use a partial index when the query always filters the same way.
- Remove redundant indexes, for example `(a)` when `(a, b)` exists. Every index slows writes and costs storage.
- Add the index in a migration using the `migration` skill (concurrently).

## 4. Report

For each finding, report:
- the query,
- the evidence (plan lines, timings),
- the change,
- the expected effect.

Say what you could not measure, for example when no production-like data was available.
