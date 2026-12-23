-- Large tables that are read from start to end, and indexes nobody reads. Counted since the server started.
-- A query that reads a whole index instead of the table is not in this list: see examined_per_call in mysql-slow-queries.sql.
select 'read-whole' as finding, object_name as object, count_read as rows_read, 'without an index' as detail
from performance_schema.table_io_waits_summary_by_index_usage
where object_schema = database() and index_name is null and count_read > 100000
union all
select 'unused-index', concat(u.object_name, '.', u.index_name), u.count_star, 'writes still pay for it'
from performance_schema.table_io_waits_summary_by_index_usage u
join information_schema.statistics s on s.table_schema = u.object_schema and s.table_name = u.object_name and s.index_name = u.index_name and s.seq_in_index = 1
where u.object_schema = database() and u.index_name <> 'PRIMARY' and u.count_read = 0 and s.non_unique = 1
order by 1, 3 desc, 2;
