-- What a review of this schema should look at. Reads only the catalog. Columns: rule, object, detail.
with tables as (
  select c.oid, n.nspname || '.' || c.relname as name
  from pg_class c join pg_namespace n on n.oid = c.relnamespace
  where c.relkind in ('r', 'p') and not c.relispartition and n.nspname <> 'information_schema' and n.nspname !~ '^pg_'
), cols as (
  select t.oid, t.name, a.attnum, a.attname as col, format_type(a.atttypid, a.atttypmod) as type
  from tables t join pg_attribute a on a.attrelid = t.oid
  where a.attnum > 0 and not a.attisdropped
), idx as (
  select i.*, t.name, c.relname as index, c.relam, (i.indkey::int2[])[0:i.indnkeyatts - 1] as keys
  from pg_index i join tables t on t.oid = i.indrelid join pg_class c on c.oid = i.indexrelid
), fk as (
  select k.oid, k.conname, k.conkey, t.name, t.oid as rel
  from pg_constraint k join tables t on t.oid = k.conrelid
  where k.contype = 'f' and k.conparentid = 0
)
select 'no-primary-key' as rule, name as object, 'rows cannot be named, and replication cannot update them' as detail
from tables t where not exists (select from pg_constraint k where k.conrelid = t.oid and k.contype = 'p')
union all
select 'foreign-key-without-index', fk.name || '.' || fk.conname, 'a delete or key change in the parent reads the whole table'
from fk where not exists (
  select from idx where idx.indrelid = fk.rel and idx.indpred is null and idx.indisvalid
    and (select array_agg(k order by k) from unnest(idx.keys[1:cardinality(fk.conkey)]) k) = (select array_agg(k order by k) from unnest(fk.conkey) k))
union all
select 'id-without-foreign-key', c.name || '.' || c.col, 'a reference nobody checks; an id of another system is fine'
from cols c where c.col ~ '_id$' and c.col <> 'public_id' and not exists (select from fk where fk.rel = c.oid and c.attnum = any(fk.conkey))
union all
select 'inexact-money', c.name || '.' || c.col, c.type || '; use numeric, or integer minor units'
from cols c where c.type in ('real', 'double precision', 'money') and c.col ~* 'price|amount|total|cost|balance|fee|tax|salary|discount'
union all
select 'timestamp-without-zone', c.name || '.' || c.col, 'means another moment on a server in another zone; use timestamptz'
from cols c where c.type ~ '^timestamp.*without time zone$'
union all
select 'small-primary-key', c.name || '.' || c.col, c.type || ' ends at two billion or less, failed inserts count too; use bigint'
from cols c join pg_constraint k on k.conrelid = c.oid and k.contype = 'p' and k.conkey = array[c.attnum]
where c.type in ('integer', 'smallint') and pg_get_serial_sequence(quote_ident(split_part(c.name, '.', 1)) || '.' || quote_ident(split_part(c.name, '.', 2)), c.col) is not null
union all
select 'json-as-text', c.name || '.' || c.col, 'json keeps the text and has no index; use jsonb'
from cols c where c.type = 'json'
union all
select 'redundant-index', a.name || '.' || a.index, 'covered by ' || b.index
from idx a join idx b on b.indrelid = a.indrelid and b.indexrelid <> a.indexrelid and b.relam = a.relam and b.indisvalid
where not a.indisunique and a.indnatts = a.indnkeyatts and a.indpred is null and b.indpred is null and a.indexprs is null and b.indexprs is null
  and a.keys = b.keys[1:a.indnkeyatts]
  and (a.indclass::oid[])[0:a.indnkeyatts - 1] = (b.indclass::oid[])[0:a.indnkeyatts - 1]
  and (a.indoption::int2[])[0:a.indnkeyatts - 1] = (b.indoption::int2[])[0:a.indnkeyatts - 1]
  and (b.indnkeyatts > a.indnkeyatts or b.indisunique or a.indexrelid > b.indexrelid)
union all
select 'not-validated', t.name || '.' || k.conname, 'old rows may break it; run validate constraint'
from pg_constraint k join tables t on t.oid = k.conrelid where not k.convalidated
order by 1, 2;
