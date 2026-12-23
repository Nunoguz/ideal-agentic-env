package com.example.library.jobs.internal;

import com.example.library.jobs.Job;
import com.example.library.jobs.JobHandler;
import com.example.library.jobs.JobProperties;
import com.example.library.jobs.PermanentJobException;
import java.sql.Types;
import java.time.Duration;
import java.util.List;
import java.util.Map;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.ExecutionException;
import java.util.concurrent.ExecutorService;
import java.util.concurrent.Executors;
import java.util.concurrent.Future;
import java.util.concurrent.ThreadLocalRandom;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.TimeoutException;
import java.util.function.Function;
import java.util.stream.Collectors;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Component;

/** Takes jobs that are due and runs them. Every instance of the service may have one. */
@Component
public class JobWorker implements SmartLifecycle {

  private static final Logger log = LoggerFactory.getLogger(JobWorker.class);
  private final JdbcClient jdbc;
  private final Map<String, JobHandler> handlers;
  private final JobProperties properties;
  private volatile CountDownLatch stop;
  private Thread loop;

  public JobWorker(JdbcClient jdbc, List<JobHandler> handlers, JobProperties properties) {
    this.jdbc = jdbc;
    this.handlers = handlers.stream().collect(Collectors.toMap(JobHandler::kind, Function.identity()));
    this.properties = properties;
  }

  /** Runs what is due, side by side. Returns how many there were. */
  public int runDue() {
    if (handlers.isEmpty()) return 0;
    // SKIP LOCKED: workers do not wait for each other. Only kinds this version knows: during a deployment the old one runs too.
    List<Job> jobs = jdbc.sql("""
            UPDATE job SET attempts = attempts + 1, run_at = CURRENT_TIMESTAMP + :lease * interval '1 millisecond'
            WHERE id IN (SELECT id FROM job
                         WHERE run_at <= CURRENT_TIMESTAMP AND finished_at IS NULL AND dead_at IS NULL AND kind IN (:kinds)
                         ORDER BY run_at LIMIT :limit FOR UPDATE SKIP LOCKED)
            RETURNING id, kind, payload::text AS payload, attempts""")
        .param("lease", properties.timeout().toMillis() * 2).param("kinds", handlers.keySet()).param("limit", properties.concurrency())
        .query(Job.class).list();
    try (ExecutorService threads = Executors.newVirtualThreadPerTaskExecutor()) {
      for (Job job : jobs) threads.submit(() -> run(job));
    }
    return jobs.size();
  }

  private void run(Job job) {
    try {
      // More attempts than allowed: the last worker died with this job in its hands. Do not let it kill another one.
      if (job.attempts() > properties.maxAttempts()) {
        bury(job, new IllegalStateException("The worker stopped during the last attempt."));
        return;
      }
      Throwable error = attempt(job);
      if (error == null) {
        close(job, "finished_at = CURRENT_TIMESTAMP, last_error = :error", null, 0);
      } else if (error instanceof PermanentJobException || job.attempts() >= properties.maxAttempts()) {
        bury(job, error);
      } else {
        close(job, "run_at = CURRENT_TIMESTAMP + :delay * interval '1 millisecond', last_error = :error", error,
            retryDelay(job.attempts(), ThreadLocalRandom.current().nextDouble()).toMillis());
      }
    } catch (RuntimeException e) {
      log.error("Job {} ({}) could not be closed; it runs again after its lease", job.id(), job.kind(), e);
    }
  }

  private Throwable attempt(Job job) {
    ExecutorService thread = Executors.newVirtualThreadPerTaskExecutor();
    try {
      Future<?> running = thread.submit(() -> {
        handlers.get(job.kind()).run(job);
        return null;
      });
      running.get(properties.timeout().toMillis(), TimeUnit.MILLISECONDS);
      return null;
    } catch (ExecutionException e) {
      return e.getCause();
    } catch (TimeoutException e) {
      return new TimeoutException("It took longer than " + properties.timeout() + ".");
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
      return e;
    } finally {
      thread.shutdownNow(); // interrupts a handler that takes too long, and does not wait for it
    }
  }

  private void bury(Job job, Throwable error) {
    close(job, "dead_at = CURRENT_TIMESTAMP, last_error = :error", error, 0);
    log.error("Job {} ({}) was given up after {} attempts", job.id(), job.kind(), job.attempts(), error); // wakes somebody
  }

  /** Names the attempt: a worker whose lease has ended changes nothing, because the job has a newer attempt. */
  private void close(Job job, String set, Throwable error, long delay) {
    String text = error == null ? null : error.getClass().getSimpleName() + ": " + error.getMessage();
    jdbc.sql("UPDATE job SET " + set + " WHERE id = :id AND attempts = :attempts AND finished_at IS NULL")
        .param("id", job.id()).param("attempts", job.attempts()).param("delay", delay)
        .param("error", text == null ? null : text.substring(0, Math.min(500, text.length())), Types.VARCHAR).update();
  }

  /** 10 s, 20 s, 40 s and so on, at most an hour, and up to half of it off, so that jobs that failed together do not return together. */
  public static Duration retryDelay(int attempts, double random) {
    double millis = Math.min(3_600_000, 10_000 * Math.pow(2, attempts - 1));
    return Duration.ofMillis((long) (millis * (1 - random / 2)));
  }

  @Override
  public void start() {
    if (!properties.enabled()) return;
    CountDownLatch stopped = new CountDownLatch(1);
    stop = stopped;
    loop = Thread.ofPlatform().name("jobs").start(() -> loop(stopped));
  }

  private void loop(CountDownLatch stopped) {
    try {
      boolean ended = false;
      while (!ended) {
        int found = 0;
        try {
          found = runDue();
        } catch (RuntimeException e) {
          log.warn("Jobs could not be read; trying again", e); // the database is away
        }
        long pause = found == properties.concurrency() ? 0 : (long) (properties.idle().toMillis() * (0.5 + ThreadLocalRandom.current().nextDouble()));
        ended = stopped.await(pause, TimeUnit.MILLISECONDS);
      }
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  /** Running jobs are finished first. The connection pool closes after this. */
  @Override
  public void stop() {
    stop.countDown();
    try {
      loop.join(properties.timeout().plusSeconds(1));
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
    loop = null;
  }

  @Override
  public boolean isRunning() {
    return loop != null;
  }
}
