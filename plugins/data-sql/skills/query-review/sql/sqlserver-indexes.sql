-- Indexes the optimizer missed, and indexes nobody reads. Counted since the server started. A missing index is a hint: never create one per row.
SET NOCOUNT ON;
SELECT 'missing-index' AS finding, OBJECT_NAME(d.object_id) AS object, s.user_seeks + s.user_scans AS times,
  CONCAT('equal: ', d.equality_columns, '; range: ', d.inequality_columns, '; include: ', d.included_columns, '; gain ', CAST(s.avg_user_impact AS int), ' %') AS detail
FROM sys.dm_db_missing_index_details d
JOIN sys.dm_db_missing_index_groups g ON g.index_handle = d.index_handle
JOIN sys.dm_db_missing_index_group_stats s ON s.group_handle = g.index_group_handle
WHERE d.database_id = DB_ID()
UNION ALL
SELECT 'unused-index', OBJECT_NAME(i.object_id) + '.' + i.name, 0, CONCAT(u.user_updates, ' writes paid for it')
FROM sys.indexes i JOIN sys.tables t ON t.object_id = i.object_id
LEFT JOIN sys.dm_db_index_usage_stats u ON u.object_id = i.object_id AND u.index_id = i.index_id AND u.database_id = DB_ID()
WHERE i.type = 2 AND i.is_unique = 0 AND COALESCE(u.user_seeks + u.user_scans + u.user_lookups, 0) = 0
ORDER BY 1, 3 DESC, 2;
