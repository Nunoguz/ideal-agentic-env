-- Who holds connections, and what they do with them. Needs `process` for other users' connections.
select p.user as role, p.command as state, count(*) as connections,
  coalesce(max(timestampdiff(second, t.trx_started, now())), 0) as longest_transaction_s,
  coalesce(sum(t.trx_state = 'LOCK WAIT'), 0) as waiting_for_a_lock,
  @@max_connections as limit_for_all,
  (select variable_value from performance_schema.global_status where variable_name = 'Max_used_connections') as most_at_once
from performance_schema.processlist p left join information_schema.innodb_trx t on t.trx_mysql_thread_id = p.id
where p.command <> 'Daemon'
group by p.user, p.command
order by connections desc, 1, 2;
