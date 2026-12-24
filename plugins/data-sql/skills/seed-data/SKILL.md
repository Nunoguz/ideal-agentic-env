---
name: seed-data
description: Create seed, demo and test data that is invented, repeatable and safe to publish - reference data, demo accounts, test factories, and hundreds of thousands of rows for query plans and load tests. Never a copy of production. Use when asked for seed, sample, dummy, demo or test data, to fill a local or staging database, or to reproduce something with production-like data.
---

# Seed and test data

## The rule

**All of it is invented.** No rows from production, not even with changed names: birthday, postcode and order dates still name a person. Asked for "a copy of production",
explain that and offer volume data (below) with the same numbers and distribution. Those may come from aggregates through `db-explore`: counts, percentages, largest
group; never rows.

`seed-check` in `verify --fast` stops real-looking addresses, phone numbers, cards, IBANs, Turkish identity numbers and database dumps in seed files. Values that belong
to nobody:

| Value | Use |
| --- | --- |
| E-mail | `anna@example.com`, or any name ending in `.test`. Never `test@gmail.com`: it belongs to somebody |
| Phone | `+1 202 555 0142`, `+44 7700 900123`. Turkey has no reserved range |
| Card, IBAN | the payment company's test cards; `GB82 WEST 1234 5698 7654 32` |
| T.C. kimlik no | `10000000146` |
| Names, texts | invented ones that also contain `ğ ş İ ı`, `O'Brien`, an emoji, 200 characters, right-to-left text: they find more bugs than "Test 1" |

## Four kinds, four places

1. **Reference data** (countries, roles, plans): part of the product. A migration, also in production, written so that it can run twice.
2. **Demo data** (a shop you can click through): a seed script for local and staging, run by one command.
3. **Test data:** each test makes its own rows, with a small factory that fills everything the test does not care about. Shared rows tie tests together.
4. **Volume data:** for query plans and load tests, made by the database itself.

## Demo script

- **Refuse production.** It runs only when the host is this machine, or a named staging host **and** a flag says so. `NODE_ENV` alone is not a check: it is often
  missing exactly where it matters.
- **The same result every time:** a fixed random seed, a fixed "today", ids or natural keys you choose.
- **Can run twice:** upsert on the natural key (`on conflict`, `on duplicate key update`), or delete its own rows first. Never `truncate` on tables that may hold others.
- **Sign-in:** passwords from the environment or generated and printed once, never a fixed one: seeded admin accounts have reached production before.
- One transaction, parents first. Through the application's own code where rules live there.
- No side effects: mail, payment and webhooks off.

## Volume data

`sql/postgres-volume.sql`, `sql/mysql-volume.sql` and `sql/sqlserver-volume.sql` in this skill fill the example schema of `schema-design` with 200,000 orders in a few seconds.
CI runs them. Adapt them to the project's tables:

- As many rows as production has, or will have in a year.
- **Uneven, as reality is:** a few customers with most of the orders, 90 % of the rows in one status. An even distribution hides bad plans.
- Nothing random: `n * 7919 % count` looks random and is the same on every machine.
- Refresh the statistics at the end (`analyze`, `analyze table`, `sp_updatestats`).
- For more than a million rows drop the secondary indexes first, or load in batches.

Do not store generated data in the repository: store the script.

Show the user the command, the target host and what will be written before it runs anywhere but this machine.
