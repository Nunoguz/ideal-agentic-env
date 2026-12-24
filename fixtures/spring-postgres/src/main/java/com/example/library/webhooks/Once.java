package com.example.library.webhooks;

import java.util.function.Supplier;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Transactional;

/** Runs work once per key: the key, the effect and the answer are in one transaction. */
@Service
public class Once {

  public record Answer(int status, String body) {}

  public enum Kind { FIRST, REPEAT, MISMATCH }

  /** The answer is null for MISMATCH. */
  public record Result(Kind kind, Answer answer) {}

  private record Row(String requestHash, Integer status, String body) {}

  private final JdbcClient jdbc;

  Once(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  @Transactional
  public Result run(String scope, String key, String requestHash, Supplier<Answer> work) {
    // PostgreSQL: a second request with the same key waits here until the first has committed or rolled back.
    int inserted = jdbc.sql("INSERT INTO once_key (scope, request_key, request_hash) VALUES (?, ?, ?) ON CONFLICT DO NOTHING")
        .params(scope, key, requestHash).update();
    if (inserted == 0) {
      Row known = jdbc.sql("SELECT request_hash, status, body FROM once_key WHERE scope = ? AND request_key = ?")
          .params(scope, key).query(Row.class).single();
      return known.requestHash().equals(requestHash)
          ? new Result(Kind.REPEAT, new Answer(known.status(), known.body()))
          : new Result(Kind.MISMATCH, null);
    }
    Answer answer = work.get();
    if (answer.status() >= 500) throw new IllegalStateException("A failed request is not stored."); // rolls back
    jdbc.sql("UPDATE once_key SET status = ?, body = ? WHERE scope = ? AND request_key = ?")
        .params(answer.status(), answer.body(), scope, key).update();
    return new Result(Kind.FIRST, answer);
  }
}
