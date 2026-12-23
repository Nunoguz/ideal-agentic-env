# Patterns

`sql/postgres-example.sql`, `sql/mysql-example.sql` and `sql/sqlserver-example.sql` in this skill hold one small shop with most of these patterns. CI creates each on a
real server and proves that every rule refuses its bad row. Copy patterns, not the shop.

## Keys

- **Inside:** `bigint` identity. Small, in order, fast to join. `int` ends at two billion, and failed inserts count.
- **Outside:** a number in an address tells competitors how many orders you have, and invites guessing. Add a `public_id` (random UUID) for addresses and mails. A
  hidden id is no permission check.
- UUID as the primary key when several systems create rows on their own: version 7, which is in time order. Random ones scatter the inserts (worst in MySQL and SQL
  Server, where the table is stored in key order).
- A natural key (`sku`, country code) gets `unique`, and is the primary key only if it can never change. E-mail addresses change.
- A table between two others: both foreign keys as the primary key, and an index that starts with the second one.

## Values

- **Money:** `numeric`/`decimal`, or integer minor units, always with the currency next to it. Never `float`.
- **A moment:** `timestamptz`, `datetime(6)` in UTC, `datetime2` in UTC. **A date** (birthday, due date): `date`. **An appointment in the future:** local time plus the
  name of the zone, because governments change offsets.
- **A yes or no** that has a moment is the moment: `cancelled_at` instead of `is_cancelled`.
- **A status:** text with a `check`, or a small table when users can edit the list. A native `enum` type is hard to shrink. Tie related columns together:
  `check ((status = 'cancelled') = (cancelled_at is not null))`.
- **Null** means "not known" or "does not apply", and nothing else. `not null` unless you can say what null means.
- **Text** has a limit against abuse. Names have no format: no "first name" and "last name" unless a law asks for them.

## Uniqueness

- "Check, then insert" in code lets two requests through at the same moment. `unique`, and handle the error.
- Unique among the active ones: a partial index (PostgreSQL), a filtered index (SQL Server), a unique key on an expression that is null for deleted rows (MySQL).
- Case: `lower(email)` in PostgreSQL. MySQL and SQL Server ignore case by default; MySQL's default also ignores accents.
- No overlap in time (rooms, prices per period): `exclude using gist` in PostgreSQL. MySQL and SQL Server cannot say it: lock the parent row (`for update`, `UPDLOCK`),
  then look, then insert, and test it with two connections.

## Deleting and history

- First choice: really delete, and let the foreign keys decide (`cascade` for parts, `restrict` for references). A right to erasure is a real deletion, or the
  personal columns emptied while the invoice stays.
- `deleted_at` only when somebody needs to restore: every query, unique key and report must know about it. A view for the active rows keeps that in one place.
- **History:** a table that only grows (`order_status_changes`), written in the same transaction as the change. Not a JSON blob of "old" and "new".
- **Prices, addresses, names on an invoice** are copied at that moment: they document what was agreed.

## Shapes that go wrong

- **One reference to several tables** (`owner_type`, `owner_id`): no foreign key can check it. Use one nullable foreign key per kind and a `check` that exactly one is
  set, or a table per kind.
- **Key and value rows** (`attribute`, `value`): every question becomes a pivot. Columns for what is known; one JSON column, checked to be an object, for what is really
  open; a field that is filtered or joined becomes a column.
- **A list in one column** (`"3,7,12"`): a table.
- **`data1`, `data2`, `phone2`:** a table.
- **Trees:** `parent_id` and a recursive query are enough for thousands of rows. Add a path or closure table when measured. Forbid `parent_id = id`; longer
  cycles need a check in the transaction.
- **Counters** on a busy parent (`likes`): every writer waits for the same row. Count rows, or add up in a job.

## Tenants

`tenant_id` on every table of a tenant, first in its indexes and unique keys, and foreign keys over `(tenant_id, id)`, so a row can never point into another
tenant. PostgreSQL then adds row-level security: the `rls` skill.
