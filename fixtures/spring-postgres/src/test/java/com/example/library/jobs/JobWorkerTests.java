package com.example.library.jobs;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import com.example.library.TestcontainersConfiguration;
import com.example.library.jobs.internal.JobWorker;
import java.time.Duration;
import java.time.Instant;
import java.util.List;
import java.util.Map;
import java.util.Queue;
import java.util.concurrent.ConcurrentLinkedQueue;
import java.util.concurrent.Executors;
import java.util.stream.IntStream;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.transaction.IllegalTransactionStateException;
import org.springframework.transaction.support.TransactionTemplate;

/** What happens to jobs when things fail, stop in the middle, and run in parallel. */
@SpringBootTest(properties = {"library.jobs.enabled=false", "library.jobs.timeout=500ms", "library.jobs.max-attempts=3"})
@Import({TestcontainersConfiguration.class, JobWorkerTests.TestHandler.class})
class JobWorkerTests {

  interface Work {
    void run(Job job) throws Exception;
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class TestHandler {
    static volatile Work work;

    @Bean
    JobHandler handler() {
      return new JobHandler() {
        @Override
        public String kind() {
          return "test";
        }

        @Override
        public void run(Job job) throws Exception {
          work.run(job);
        }
      };
    }
  }

  @Autowired Jobs jobs;
  @Autowired JobWorker worker;
  @Autowired JdbcClient jdbc;
  @Autowired TransactionTemplate transaction;
  private final Queue<String> seen = new ConcurrentLinkedQueue<>();

  @BeforeEach
  void empty() {
    jdbc.sql("TRUNCATE job").update();
    TestHandler.work = job -> seen.add(job.payload());
  }

  private void enqueue() {
    transaction.executeWithoutResult(t -> jobs.enqueue("test", "{\"id\": 1}"));
  }

  private Map<String, Object> row() {
    return jdbc.sql("SELECT *, run_at > CURRENT_TIMESTAMP AS later FROM job").query().singleRow();
  }

  private void makeDue() {
    jdbc.sql("UPDATE job SET run_at = CURRENT_TIMESTAMP - interval '1 second'").update();
  }

  @Test
  void aJobExistsOnlyWhenItsTransactionWasCommitted() {
    assertThatThrownBy(() -> transaction.executeWithoutResult(t -> {
      jobs.enqueue("test", "{}");
      throw new IllegalStateException("refused");
    })).hasMessage("refused");
    assertThat(worker.runDue()).isZero();
    assertThatThrownBy(() -> jobs.enqueue("test", "{}")).isInstanceOf(IllegalTransactionStateException.class);
    enqueue();
    assertThat(worker.runDue()).isOne();
    assertThat(worker.runDue()).isZero();
    assertThat(seen).containsExactly("{\"id\": 1}");
  }

  @Test
  void workersShareTheJobsAndEachRunsOnce() {
    transaction.executeWithoutResult(t -> IntStream.range(0, 40).forEach(i -> jobs.enqueue("test", String.valueOf(i))));
    try (var threads = Executors.newFixedThreadPool(4)) {
      for (int i = 0; i < 4; i++) threads.submit(() -> {
        while (worker.runDue() > 0) Thread.onSpinWait();
      });
    }
    assertThat(seen).containsExactlyInAnyOrderElementsOf(IntStream.range(0, 40).mapToObj(String::valueOf).toList());
  }

  @Test
  void aFailedJobWaitsAndIsGivenUpInTheEnd() {
    enqueue();
    TestHandler.work = job -> {
      seen.add("run");
      throw new java.io.IOException("the mail server is away");
    };
    worker.runDue();
    assertThat(worker.runDue()).as("not at once").isZero();
    assertThat(row()).containsEntry("last_error", "IOException: the mail server is away");
    for (int i = 0; i < 4; i++) {
      makeDue();
      worker.runDue();
    }
    assertThat(seen).hasSize(3);
    assertThat(row().get("dead_at")).isNotNull();
  }

  @Test
  void theWaitGrowsHasALimitAndDiffersBetweenJobs() {
    assertThat(IntStream.of(1, 2, 3, 20).mapToObj(n -> JobWorker.retryDelay(n, 0).toSeconds())).containsExactly(10L, 20L, 40L, 3600L);
    assertThat(JobWorker.retryDelay(1, 1)).hasSeconds(5);
  }

  @Test
  void anErrorThatAnotherTryCannotRepairEndsTheJob() {
    enqueue();
    TestHandler.work = job -> {
      throw new PermanentJobException("the reader is gone");
    };
    worker.runDue();
    assertThat(row().get("dead_at")).isNotNull();
  }

  @Test
  void aDeadWorkersJobGoesToAnotherOneAndNotForever() {
    enqueue();
    jdbc.sql("UPDATE job SET attempts = 1, run_at = CURRENT_TIMESTAMP + interval '1 minute'").update(); // taken, and then killed
    assertThat(worker.runDue()).isZero();
    makeDue(); // the lease is over
    worker.runDue();
    assertThat(seen).hasSize(1);

    jdbc.sql("UPDATE job SET attempts = 3, finished_at = NULL").update(); // killed its worker three times
    makeDue();
    worker.runDue();
    assertThat(seen).hasSize(1);
    assertThat(row().get("dead_at")).isNotNull();
  }

  @Test
  void aHandlerThatHangsIsInterrupted() throws Exception {
    enqueue();
    TestHandler.work = job -> {
      try {
        Thread.sleep(60_000);
      } catch (InterruptedException e) {
        seen.add("interrupted");
      }
    };
    Instant started = Instant.now();
    worker.runDue();
    assertThat(Duration.between(started, Instant.now())).isLessThan(Duration.ofSeconds(5));
    Thread.sleep(100);
    assertThat(seen).containsExactly("interrupted");
    assertThat(row()).containsEntry("finished_at", null).containsEntry("later", true);
  }

  @Test
  void aWorkerWhoseLeaseHasEndedCannotCloseTheNewerAttempt() {
    enqueue();
    TestHandler.work = job -> jdbc.sql("UPDATE job SET attempts = attempts + 1").update(); // meanwhile another worker took it
    worker.runDue();
    assertThat(row()).containsEntry("finished_at", null);
  }

  @Test
  void aPlannedJobIsOneJobAndWaitsForItsTime() {
    for (int i = 0; i < 3; i++) transaction.executeWithoutResult(t -> jobs.schedule("test", "{}", Instant.now().plusSeconds(60), "report:2026-12-23"));
    assertThat(jdbc.sql("SELECT count(*) FROM job").query(Long.class).single()).isOne();
    assertThat(worker.runDue()).isZero();
  }

  @Test
  void aKindThisVersionDoesNotKnowStaysForTheOneThatDoes() {
    transaction.executeWithoutResult(t -> jobs.enqueue("newer", "{}"));
    assertThat(worker.runDue()).isZero();
    assertThat(row()).containsEntry("attempts", 0);
  }

  @Test
  void theLoopRunsJobsAndStopsAfterTheRunningOne() throws Exception {
    JobProperties properties = new JobProperties(true, Duration.ofSeconds(5), 3, 1, Duration.ofMillis(10));
    JobHandler slow = new JobHandler() {
      @Override
      public String kind() {
        return "test";
      }

      @Override
      public void run(Job job) throws Exception {
        seen.add("started");
        Thread.sleep(200);
        seen.add("finished");
      }
    };
    JobWorker own = new JobWorker(jdbc, List.of(slow), properties);
    enqueue();
    own.start();
    while (seen.isEmpty()) Thread.sleep(5);
    own.stop();
    assertThat(seen).containsExactly("started", "finished");
    assertThat(row().get("finished_at")).isNotNull();
    assertThat(own.isRunning()).isFalse();
  }
}
