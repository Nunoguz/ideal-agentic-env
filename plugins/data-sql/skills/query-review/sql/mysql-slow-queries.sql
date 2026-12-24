-- The statements that cost the most, all calls together. Needs performance_schema (on by default) and `select` on it.
-- Times are kept in picoseconds. Values are already replaced by ?.
select
  round(100 * sum_timer_wait / sum(sum_timer_wait) over (), 1) as percent_of_time,
  count_star as calls,
  round(avg_timer_wait / 1e9, 1) as mean_ms,
  round(quantile_95 / 1e9, 1) as p95_ms,
  round(sum_rows_sent / count_star, 1) as rows_per_call,
  round(sum_rows_examined / count_star) as examined_per_call, -- many examined for few sent: a missing index
  round(100 * sum_no_index_used / count_star) as percent_without_index,
  round(sum_created_tmp_disk_tables / count_star, 1) as disk_tables_per_call,
  digest,
  left(digest_text, 300) as query
from performance_schema.events_statements_summary_by_digest
where schema_name = database() and digest_text is not null and digest_text not like '%PASSWORD%'
order by sum_timer_wait desc
limit 20;
