# Read-only database roles for agents

The user (or their database admin) runs these; Claude never creates roles itself. Use a strong generated password from
a secret manager, and store the resulting URL as `DATABASE_URL_READONLY` outside the repository. Neon and Supabase also
recommend read-only access for agents, plus branches; a branch does not replace a read-only role.

## PostgreSQL

```sql
CREATE ROLE agent_readonly LOGIN PASSWORD :'password';     -- psql variable, never a literal in a file
ALTER ROLE agent_readonly SET default_transaction_read_only = on;
ALTER ROLE agent_readonly SET statement_timeout = '15s';
GRANT CONNECT ON DATABASE app TO agent_readonly;
GRANT USAGE ON SCHEMA public TO agent_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO agent_readonly;
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO agent_readonly;
```

PostgreSQL 14+ also has the predefined role `pg_read_all_data` (`GRANT pg_read_all_data TO agent_readonly;`), which
covers every schema. Row-level security still applies to the role; tables with personal data can get a policy or a
masked view instead of a direct grant.

## MySQL 8

```sql
CREATE USER 'agent_readonly'@'%' IDENTIFIED BY '<from your secret manager>';
GRANT SELECT, SHOW VIEW ON app.* TO 'agent_readonly'@'%';
ALTER USER 'agent_readonly'@'%' WITH MAX_USER_CONNECTIONS 2;
```

## SQL Server

```sql
CREATE LOGIN agent_readonly WITH PASSWORD = '<from your secret manager>';
USE app;
CREATE USER agent_readonly FOR LOGIN agent_readonly;
ALTER ROLE db_datareader ADD MEMBER agent_readonly;
DENY EXECUTE TO agent_readonly;
```

Connect with `ApplicationIntent=ReadOnly` when the database has a readable secondary.

## Check it

Connect as the role and try a write in a transaction that is rolled back; it must fail:
`BEGIN; CREATE TABLE agent_write_test (id int); ROLLBACK;`
