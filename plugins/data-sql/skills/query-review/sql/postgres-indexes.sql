-- Large tables that are read from start to end, and indexes nobody reads. Counted since the last statistics reset; a replica has its own numbers.
select 'read-whole' as finding, s.schemaname || '.' || s.relname as object, s.seq_scan as times, pg_size_pretty(pg_relation_size(s.relid)) as size,
  round(s.seq_tup_read::numeric / s.seq_scan) || ' rows each time' as detail
from pg_stat_user_tables s
where s.seq_scan > 0 and s.seq_tup_read / s.seq_scan > 10000
union all
select 'unused-index', s.schemaname || '.' || s.indexrelname, s.idx_scan, pg_size_pretty(pg_relation_size(s.indexrelid)), 'on ' || s.relname
from pg_stat_user_indexes s join pg_index i on i.indexrelid = s.indexrelid
where s.idx_scan = 0 and not i.indisunique and pg_relation_size(s.indexrelid) > 1024 * 1024
  and not exists (select from pg_constraint k where k.conindid = s.indexrelid)
order by 1, 3 desc, 2;
