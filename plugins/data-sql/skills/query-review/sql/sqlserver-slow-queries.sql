-- The statements that cost the most in the last 7 days, all calls together. Needs Query Store (on by default in new databases since 2022) and
-- VIEW DATABASE STATE. Durations are kept in microseconds. A statement without parameters shows its values: do not copy personal data out.
SET NOCOUNT ON;
SELECT TOP (20)
  CAST(100 * SUM(s.avg_duration * s.count_executions) / SUM(SUM(s.avg_duration * s.count_executions)) OVER () AS decimal(5, 1)) AS percent_of_time,
  SUM(s.count_executions) AS calls,
  CAST(SUM(s.avg_duration * s.count_executions) / SUM(s.count_executions) / 1000 AS decimal(12, 1)) AS mean_ms,
  CAST(MAX(s.max_duration) / 1000.0 AS decimal(12, 1)) AS max_ms,
  CAST(SUM(s.avg_rowcount * s.count_executions) / SUM(s.count_executions) AS decimal(18, 1)) AS rows_per_call,
  CAST(SUM(s.avg_logical_io_reads * s.count_executions) / SUM(s.count_executions) AS bigint) AS pages_per_call, -- 8 kB each; many pages for few rows: a missing index
  COUNT(DISTINCT p.plan_id) AS plans, -- several, and one is much slower: a plan problem, not an index
  q.query_id,
  LEFT(REPLACE(REPLACE(MAX(t.query_sql_text), CHAR(10), ' '), CHAR(13), ' '), 300) AS query
FROM sys.query_store_runtime_stats s
JOIN sys.query_store_runtime_stats_interval i ON i.runtime_stats_interval_id = s.runtime_stats_interval_id
JOIN sys.query_store_plan p ON p.plan_id = s.plan_id
JOIN sys.query_store_query q ON q.query_id = p.query_id
JOIN sys.query_store_query_text t ON t.query_text_id = q.query_text_id
WHERE i.start_time > DATEADD(day, -7, SYSUTCDATETIME()) AND q.is_internal_query = 0
GROUP BY q.query_id
ORDER BY SUM(s.avg_duration * s.count_executions) DESC;
