---
name: schema-design
description: Design the tables for a new feature or product, or review an existing schema - entities, keys, constraints, types, history and deletion, tenants, indexes from the real queries - and check it with a read-only lint of the catalog (PostgreSQL, MySQL, SQL Server). Use when asked to model data, design a schema or tables, draw an ER diagram, or whether a schema is sound.
---

# Design a schema

A rule the database does not keep will be broken by the code that comes next year. Code changes in a day; a schema with rows in it does not.

## 1. Ask what the data means

- The nouns, in the words the business uses, and what makes two of them the same: "one account per address, or per person?"
- For each pair: how many of one belong to one of the other, and can it be none? Can it change later?
- What must never happen? "Two bookings of one room at the same time." Each answer becomes a constraint.
- The ten most frequent questions the screens ask, and the numbers: rows now, rows per month.
- What is personal data, how long may it be kept, and what happens to it when somebody asks for deletion? A new personal column belongs in
  `docs/compliance/data-inventory.md`.

Ask the user what you cannot find in the repository. One wrong "always" costs more than one question.

## 2. Draft

Read `references/patterns.md`: it decides the usual questions (keys, money, status, deleting, history, trees, tenants, JSON) and names the SQL file with the same
patterns for this database, which this plugin's CI proves on a real server.

1. One table per noun, one fact in one place. A copied value is a decision: `unit_price` in an order line is the price of that day, not a cache.
2. Every rule from step 1 as `not null`, `check`, `unique`, foreign key or exclusion constraint. Write down the ones only code can keep, and where.
3. Indexes for the questions of step 1 and for every foreign key. No index "in case".
4. Try to break it: write the row that must not exist, for each rule. That becomes the test.

## 3. Show it before writing it

A Mermaid `erDiagram` with keys and the important columns, the list of rules and which constraint keeps each, and the decisions with the alternative you did not
take. Wait for the user's yes: this is the cheap moment to change it.

## 4. Build and check

1. Write the migration with the `migration` skill, in the project's tool. An existing table is changed with expand and contract.
2. Apply it to a **local or disposable** database and run the lint:

   | Database | File in this skill |
   | --- | --- |
   | PostgreSQL | `sql/postgres-lint.sql` |
   | MySQL | `sql/mysql-lint.sql` |
   | SQL Server | `sql/sqlserver-lint.sql` |

   It reads only the catalog, so a read-only role may also run it on an existing database (`db-explore`). It lists tables without a primary key, foreign keys
   without an index, references nobody checks, inexact money, date types that lose the zone, keys that run out and redundant indexes. A finding is a question,
   not an order: say for each one what you did or why it is right as it is.
3. Integration tests: one refused row per rule. Put rows for them in with the `seed-data` skill.
4. Keep the diagram and the decisions in `docs/data-model.md`, and an ADR for what is hard to change: the kind of key, tenants, deletion.

To review an existing schema, run the lint first, then ask the questions of step 1 of what is there.
