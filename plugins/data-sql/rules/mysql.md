# MySQL rules (data-sql)

Written for MySQL 8.4 and 9.7 (LTS) with InnoDB. MariaDB differs where noted.

## Changing existing tables

- State how the change may run: `ALGORITHM=INSTANT`, or `ALGORITHM=INPLACE, LOCK=NONE`. MySQL then refuses a change it cannot do online, instead of quietly copying the table while writes wait. MariaDB also has `ALGORITHM=NOCOPY`.
- Online: adding a column, adding or dropping a normal index, renaming a column, making a `VARCHAR` longer within the same length byte (255 bytes is the border), changing nullability (rebuilds the table).
- **Not** online: changing a column type, `ADD CHECK`, `DROP PRIMARY KEY` alone, `CONVERT TO CHARACTER SET`, a stored generated column, `FULLTEXT` and `SPATIAL` indexes. On a large table use gh-ost or pt-online-schema-change, or the expand/contract steps from `migrations.md`.
- `ADD FOREIGN KEY` copies the table while `foreign_key_checks` is on. With it off the change runs in place, but MySQL never checks the existing rows: look for orphans first (`left join ... where parent.id is null`), and turn it on again in the same migration.
- `ADD COLUMN ... NOT NULL` without a `DEFAULT` does not fail as it does in PostgreSQL. Existing rows silently get `0` or `''`.
- `SET lock_wait_timeout = 5;` first. The default is a year: one long transaction blocks the `ALTER`, and the waiting `ALTER` blocks every later query on the table.
- Every schema statement commits on its own, even inside `START TRANSACTION`. A migration that fails halfway stays half applied, so put one change to an existing table in each migration.

## Types and schema

- `utf8mb4` everywhere, never `utf8` (`utf8mb3` cannot store emoji). Choose the collation once: the default `utf8mb4_0900_ai_ci` ignores case and accents in comparisons **and in unique keys**. Joined columns need the same collation, or the index is not used. MariaDB has no `utf8mb4_0900_*`; it uses `utf8mb4_uca1400_*`.
- Instants: `datetime(6)` holding UTC. `timestamp` ends in 2038 and converts with the session time zone. Money: `decimal(p, s)`, never `float` or `double`.
- Every table has a short primary key: InnoDB stores rows in its order and repeats it in every other index. `bigint` auto-increment, or a time-ordered UUID in `binary(16)`; random UUIDs scatter inserts.
- Keep strict mode on (`STRICT_TRANS_TABLES`, the default). Without it MySQL cuts values that are too long and stores them.

## Queries and transactions

- The default isolation is `REPEATABLE READ`: `UPDATE`, `DELETE` and `SELECT ... FOR UPDATE` also lock the gaps between index entries, and without an index every row they read. Index the `WHERE` columns of every write.
- Retry the whole transaction on a deadlock (error 1213). On a lock wait timeout (1205) MySQL rolls back only the last statement: roll back yourself, then retry.
- Upsert with `INSERT ... ON DUPLICATE KEY UPDATE`. `REPLACE` deletes the row and inserts a new one, which fires `ON DELETE CASCADE`. `INSERT IGNORE` also hides errors other than duplicates.
- `MD5()` is gone in 9.7 ("FUNCTION app.md5 does not exist"): use `SHA2(x, 256)`, also in generated columns and defaults, before the upgrade from 8.4.
- An index on an expression needs double parentheses: `create index i on users ((lower(email)))`. There are no partial indexes and no row-level security: filter by tenant in one data-access layer and test it.
- `EXPLAIN ANALYZE` really runs the query. Use it on a local copy with production-like volume. MariaDB writes it `ANALYZE SELECT ...`.
