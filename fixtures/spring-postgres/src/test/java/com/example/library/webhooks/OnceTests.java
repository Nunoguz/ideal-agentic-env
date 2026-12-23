package com.example.library.webhooks;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.library.TestcontainersConfiguration;
import com.example.library.webhooks.Once.Answer;
import com.example.library.webhooks.Once.Kind;
import com.example.library.webhooks.Once.Result;
import java.util.ArrayList;
import java.util.List;
import java.util.UUID;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;

@SpringBootTest
@Import(TestcontainersConfiguration.class)
class OnceTests {

  @Autowired Once once;
  @Autowired JdbcClient jdbc;
  private final String key = "Key-" + UUID.randomUUID();

  @BeforeEach
  void effectTable() {
    jdbc.sql("CREATE TABLE IF NOT EXISTS test_effect (key text NOT NULL)").update();
  }

  private Result run(String scope, String requestKey, String requestHash, int status) {
    return once.run(scope, requestKey, requestHash, () -> {
      jdbc.sql("INSERT INTO test_effect VALUES (?)").param(key).update();
      return new Answer(status, "made");
    });
  }

  private long effects() {
    return jdbc.sql("SELECT count(*) FROM test_effect WHERE key = ?").param(key).query(Long.class).single();
  }

  @Test
  void parallelRequestsWithOneKeyHaveOneEffectAndOneAnswer() throws Exception {
    List<Result> results = new ArrayList<>();
    try (var threads = Executors.newFixedThreadPool(8)) {
      List<Future<Result>> running = new ArrayList<>();
      for (int i = 0; i < 8; i++) running.add(threads.submit(() -> run("user:1:create", key, "a", 201)));
      for (Future<Result> result : running) results.add(result.get());
    }
    assertThat(effects()).isEqualTo(1);
    assertThat(results).filteredOn(r -> r.kind() == Kind.FIRST).hasSize(1);
    assertThat(results).allSatisfy(r -> assertThat(r.answer()).isEqualTo(new Answer(201, "made")));
  }

  @Test
  void aFailureLeavesNeitherTheEffectNorTheKey() {
    assertThatThrownBy(() -> run("user:1:create", key, "a", 503)).isInstanceOf(IllegalStateException.class);
    assertThat(effects()).isZero();
    assertThat(run("user:1:create", key, "a", 201).kind()).isEqualTo(Kind.FIRST);
  }

  @Test
  void anotherBodyIsRefusedAndAnotherUserIsAnotherRequest() {
    run("user:1:create", key, "a", 201);
    assertThat(run("user:1:create", key, "b", 201).kind()).isEqualTo(Kind.MISMATCH);
    assertThat(run("user:2:create", key, "a", 201).kind()).isEqualTo(Kind.FIRST);
  }
}
