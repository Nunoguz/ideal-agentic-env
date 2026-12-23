-- The statements that cost the most, all calls together. Needs pg_stat_statements; the role needs pg_read_all_stats.
-- Values are already replaced by $1, $2. Statements about passwords are left out.
select
  round((100 * total_exec_time / nullif(sum(total_exec_time) over (), 0))::numeric, 1) as percent_of_time,
  calls,
  round(mean_exec_time::numeric, 1) as mean_ms,
  round(max_exec_time::numeric, 1) as max_ms,
  round(rows::numeric / calls, 1) as rows_per_call,
  round((shared_blks_hit + shared_blks_read)::numeric / calls) as pages_per_call, -- 8 kB each; many pages for few rows: a missing index
  round(temp_blks_written::numeric / calls) as temp_pages_per_call, -- above 0: a sort or hash did not fit in work_mem
  queryid,
  left(regexp_replace(query, '\s+', ' ', 'g'), 300) as query
from pg_stat_statements
where dbid = (select oid from pg_database where datname = current_database()) and calls > 0 and query !~* 'password'
order by total_exec_time desc
limit 20;
