# Connections and pool size

A larger pool rarely makes a service faster. The database has a few cores and disks; more statements at once than they can work on only wait inside the database instead of outside.

## How many

1. **Needed:** busy connections = requests per second × seconds each holds a connection. 200 requests/s × 0.02 s = 4 at the same time. Twice that for peaks.
2. **Useful for the database:** in total about 2 to 4 active statements per core. More is slower. Measure it with the `load-test` skill of the stack.
3. **Allowed:** (instances × pool) + workers + migrations + an administrator < `max_connections`. Count the instances **during a deployment** (old and new together) and at the top
   of the autoscaler. This sum is what breaks in production, usually during a deployment.

Example: 100 allowed, 10 kept free, up to 6 instances, 12 while deploying: 90 / 12 = a pool of 7. When 7 is less than step 1 needs, hold connections for a shorter time first,
then put a pooler in front.

## Settings that matter more than the size

- **Waiting for a connection has a limit** (2 to 5 s), then the request fails with 503. Defaults: `pg` waits for ever (`connectionTimeoutMillis: 0`), HikariCP 30 s, ADO.NET 15 s,
  `mysql2` queues without a limit (`queueLimit: 0`).
- **Default sizes:** `pg` 10, `mysql2` 10, HikariCP 10, Microsoft.Data.SqlClient and Npgsql 100 **per connection string**: ten instances are a thousand.
- **A statement has a limit:** `statement_timeout` (PostgreSQL), `max_execution_time` (MySQL, only `select`), `CommandTimeout` (.NET, 30 s).
- **An open transaction that does nothing has a limit:** `idle_in_transaction_session_timeout = '30s'` (PostgreSQL).
- **Connections end before the network ends them:** maximum lifetime below the limit of the proxy, the firewall and the database's `wait_timeout`.
- Background jobs get a pool of their own, or at most half of the shared one.

## "The pool is empty"

Nearly always connections are held too long, not too few. Run `sql/<database>-connections.sql`:

| You see | Cause |
| --- | --- |
| `idle in transaction`, or `Sleep` with a long transaction | the code waits for something else inside a transaction: an HTTP call, a mail, a user |
| waiting for a lock | one long transaction blocks the others: find it by `longest_transaction_s` |
| all active, the CPU is full | slow queries: `slow-queries.md`. A larger pool makes it worse |
| all idle, and the service waits | a connection that is not given back: a missing `release()`, `using` or `close` on the error path |
| two connections per request | a second one is taken while the first is held. Under load all wait for each other for ever: a deadlock in the pool |

## Poolers and serverless

- PgBouncer in **transaction mode** gives a connection back after every transaction. What belongs to a session breaks: `set` (use `set local`), advisory locks of a session,
  `listen`, temporary tables, and prepared statements before PgBouncer 1.21. Migrations and `listen` use the direct address.
- Serverless functions: each instance has its own pool, so a pool of 1 and a pooler in front (RDS Proxy, PgBouncer, the provider's pooled address).
- Virtual threads (Java) and async code start thousands of requests at once: the pool is then the only limit. Keep it, with a short wait.
