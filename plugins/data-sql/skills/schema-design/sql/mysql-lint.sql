-- What a review of this schema should look at. Reads only the catalog of the current database. Columns: rule, object, detail.
-- InnoDB creates an index for every foreign key, so there is no rule for that.
select 'no-primary-key' as rule_name, t.table_name as object, 'InnoDB adds a hidden one, and replication gets slow' as detail
from information_schema.tables t
where t.table_schema = database() and t.table_type = 'BASE TABLE' and not exists (
  select 1 from information_schema.table_constraints k where k.table_schema = t.table_schema and k.table_name = t.table_name and k.constraint_type = 'PRIMARY KEY')
union all
select 'not-innodb', t.table_name, concat(t.engine, ' has no transactions or no foreign keys')
from information_schema.tables t where t.table_schema = database() and t.table_type = 'BASE TABLE' and t.engine <> 'InnoDB'
union all
select 'id-without-foreign-key', concat(c.table_name, '.', c.column_name), 'a reference nobody checks; an id of another system is fine'
from information_schema.columns c join information_schema.tables t using (table_schema, table_name)
where c.table_schema = database() and t.table_type = 'BASE TABLE' and c.column_name like '%\_id' and c.column_name <> 'public_id' and not exists (
  select 1 from information_schema.key_column_usage k
  where k.table_schema = c.table_schema and k.table_name = c.table_name and k.column_name = c.column_name and k.referenced_table_name is not null)
union all
select 'inexact-money', concat(c.table_name, '.', c.column_name), concat(c.data_type, '; use decimal, or integer minor units')
from information_schema.columns c
where c.table_schema = database() and c.data_type in ('float', 'double')
  and regexp_like(c.column_name, 'price|amount|total|cost|balance|fee|tax|salary|discount', 'i')
union all
select 'timestamp-2038', concat(c.table_name, '.', c.column_name), 'timestamp ends in 2038 and follows the time zone of the session; use datetime(6) in UTC'
from information_schema.columns c where c.table_schema = database() and c.data_type = 'timestamp'
union all
select 'small-primary-key', concat(c.table_name, '.', c.column_name), concat(c.data_type, ' ends at two or four billion, failed inserts count too; use bigint')
from information_schema.columns c where c.table_schema = database() and c.extra like '%auto_increment%' and c.data_type <> 'bigint'
union all
select 'three-byte-text', concat(c.table_name, '.', c.column_name), concat(c.character_set_name, '; use utf8mb4')
from information_schema.columns c where c.table_schema = database() and c.character_set_name not in ('utf8mb4', 'ascii', 'binary')
union all
select 'redundant-index', concat(r.table_name, '.', r.redundant_index_name), concat('covered by ', r.dominant_index_name)
from sys.schema_redundant_indexes r where r.table_schema = database()
order by 1, 2;
