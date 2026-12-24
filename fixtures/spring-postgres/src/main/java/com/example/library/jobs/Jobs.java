package com.example.library.jobs;

import java.time.Instant;
import java.time.ZoneOffset;
import java.sql.Types;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Plans work for later, in the transaction that changes the data: both are saved, or neither. */
@Service
public class Jobs {

  private final JdbcClient jdbc;

  Jobs(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** MANDATORY: without a transaction it throws, instead of losing the job one day. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void enqueue(String kind, String payload) {
    insert(kind, payload, null, null);
  }

  /** The same `uniqueKey` twice is one job. Every instance may plan the daily report. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void schedule(String kind, String payload, Instant runAt, String uniqueKey) {
    insert(kind, payload, runAt, uniqueKey);
  }

  private void insert(String kind, String payload, Instant runAt, String uniqueKey) {
    jdbc.sql("""
            INSERT INTO job (kind, payload, run_at, unique_key)
            VALUES (:kind, :payload::jsonb, COALESCE(:runAt, CURRENT_TIMESTAMP), :uniqueKey) ON CONFLICT (unique_key) DO NOTHING""")
        .param("kind", kind).param("payload", payload).param("uniqueKey", uniqueKey, Types.VARCHAR)
        .param("runAt", runAt == null ? null : runAt.atOffset(ZoneOffset.UTC), Types.TIMESTAMP_WITH_TIMEZONE).update();
  }
}
