-- Who holds connections, and what they do with them. Without pg_read_all_stats only the own ones have details.
select coalesce(nullif(application_name, ''), '(no name)') as application, usename as role, state, count(*) as connections,
  coalesce(max(extract(epoch from now() - xact_start))::int, 0) as longest_transaction_s,
  count(*) filter (where wait_event_type = 'Lock') as waiting_for_a_lock,
  current_setting('max_connections')::int - current_setting('superuser_reserved_connections')::int as limit_for_all
from pg_stat_activity
where backend_type = 'client backend' and datname = current_database()
group by 1, 2, 3
order by connections desc, 1, 3;
