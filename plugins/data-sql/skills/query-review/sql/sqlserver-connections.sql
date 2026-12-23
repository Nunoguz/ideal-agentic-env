-- Who holds connections, and what they do with them. Needs VIEW SERVER STATE for other sessions.
SET NOCOUNT ON;
SELECT s.program_name AS application, s.login_name AS role, s.status AS state, COUNT(*) AS connections,
  COALESCE(MAX(DATEDIFF(second, a.transaction_begin_time, SYSDATETIME())), 0) AS longest_transaction_s,
  COUNT(CASE WHEN r.blocking_session_id > 0 THEN 1 END) AS waiting_for_a_lock,
  @@MAX_CONNECTIONS AS limit_for_all
FROM sys.dm_exec_sessions s
LEFT JOIN sys.dm_exec_requests r ON r.session_id = s.session_id
LEFT JOIN sys.dm_tran_session_transactions x ON x.session_id = s.session_id
LEFT JOIN sys.dm_tran_active_transactions a ON a.transaction_id = x.transaction_id
WHERE s.is_user_process = 1 AND s.database_id = DB_ID()
GROUP BY s.program_name, s.login_name, s.status
ORDER BY connections DESC, 1, 3;
