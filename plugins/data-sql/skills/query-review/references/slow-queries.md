# Find the slow queries

The database already counts every statement. Read that before guessing from the code.

| | PostgreSQL | MySQL | SQL Server |
| --- | --- | --- | --- |
| Source | `pg_stat_statements` | statement digests in `performance_schema` | Query Store |
| Turn on | `shared_preload_libraries = 'pg_stat_statements'`, restart, `create extension pg_stat_statements`. Managed services usually have it loaded | on by default | on in databases created on 2022 or newer; else `ALTER DATABASE app SET QUERY_STORE = ON (OPERATION_MODE = READ_WRITE)` |
| Since | the last reset, or server start | server start; the table is full at 10,000 digests | the last 7 days in the query below |
| Role needs | `pg_read_all_stats` | `select` on `performance_schema`; `process` for connections | `VIEW DATABASE STATE`; `VIEW SERVER STATE` for indexes and connections |
| Files in `sql/` | `postgres-*.sql` | `mysql-*.sql` | `sqlserver-*.sql` |

Turning something on or granting a role is the user's step: give them the statement. Run the files through the read-only role of `db-explore`. They are light, and they are
meant for production: only there are the real numbers. This plugin's CI runs each file on a real server with a planted slow query.

## Read the list

`<database>-slow-queries.sql` sorts by **all calls together**, not by the slowest call: 5 ms called a million times costs more than one report of 10 s.

| You see | Look for |
| --- | --- |
| many pages (or examined rows) for few returned rows | a missing index, or a function around the column |
| very many calls, each fast | N+1 in the code, polling, a value to cache |
| many rows per call | no limit, or columns and rows the code throws away |
| max far above mean | locks (`-connections.sql`), a cold cache, or one large tenant |
| temporary pages or disk tables | a sort or hash without memory; often an index in the right order |
| several plans for one query (SQL Server) | the plan depends on the first parameter; compare the plans before adding an index |

`<database>-indexes.sql` names tables that are read from start to end and indexes nobody reads. Before you drop one: do the counters cover a whole month with its reports, and what do
the replicas say? They count for themselves. An index of a unique key or foreign key stays.

## Then

1. Take the first one or two, not twenty. Find the code that sends it: search for the table and an unusual column. Tag queries with the route name in a comment (sqlcommenter) or set
   `application_name`, if this is hard.
2. Go on with step 2 of `SKILL.md`, with a value that belongs to a **large** customer.
3. After the release compare the same line again: time per call and pages per call. PostgreSQL: note the numbers before, or `pg_stat_statements_reset(userid, dbid, queryid)` for
   that one query, by the user. No improvement: take the index out again.

A statement text can contain values when the code does not use parameters, above all in Query Store. Do not copy personal data into an issue or a pull request, and report the
missing parameters as a finding of its own: it is an injection risk.
