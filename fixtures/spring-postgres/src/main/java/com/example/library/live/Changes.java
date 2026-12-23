package com.example.library.live;

import java.time.Duration;
import java.util.LinkedHashSet;
import java.util.Map;
import java.util.Optional;
import java.util.Set;
import java.util.concurrent.ConcurrentHashMap;
import java.util.concurrent.TimeUnit;
import java.util.concurrent.locks.Condition;
import java.util.concurrent.locks.ReentrantLock;
import org.springframework.jdbc.core.simple.JdbcClient;
import org.springframework.stereotype.Service;
import org.springframework.transaction.annotation.Propagation;
import org.springframework.transaction.annotation.Transactional;

/** Tells a user's open pages that something changed. No content: the page loads it with a normal request that checks its rights. */
@Service
public class Changes {

  public static final String CHANNEL = "changes";
  /** Load everything again: events may have been missed. */
  public static final String ALL = "all";

  private final JdbcClient jdbc;
  private final Map<String, Set<Subscription>> subscriptions = new ConcurrentHashMap<>();

  Changes(JdbcClient jdbc) {
    this.jdbc = jdbc;
  }

  /** In the transaction that changes the data. PostgreSQL sends it at the commit, and not after a rollback. Topics have no space. */
  @Transactional(propagation = Propagation.MANDATORY)
  public void publish(String topic, String userId) {
    jdbc.sql("SELECT pg_notify(?, ?)").params(CHANNEL, topic + " " + userId).query().singleRow();
  }

  /** Empty when the user has too many open pages. */
  public Optional<Subscription> subscribe(String userId, int limit) {
    Subscription subscription = new Subscription(userId);
    Set<Subscription> all = subscriptions.compute(userId, (id, old) -> {
      Set<Subscription> set = old == null ? ConcurrentHashMap.newKeySet() : old;
      if (set.size() < limit) set.add(subscription);
      return set;
    });
    return all.contains(subscription) ? Optional.of(subscription) : Optional.empty();
  }

  public int count(String userId) {
    return subscriptions.getOrDefault(userId, Set.of()).size();
  }

  /** From the listener: a notification of any instance of the service. */
  public void deliver(String topic, String userId) {
    subscriptions.getOrDefault(userId, Set.of()).forEach(s -> s.add(topic));
  }

  public void deliverToAll(String topic) {
    subscriptions.values().forEach(set -> set.forEach(s -> s.add(topic)));
  }

  /** The topics one page has not received yet. A slow page gets each topic once, and memory stays small. */
  public final class Subscription implements AutoCloseable {

    private final String userId;
    private final Set<String> topics = new LinkedHashSet<>();
    private final ReentrantLock lock = new ReentrantLock();
    private final Condition added = lock.newCondition();

    private Subscription(String userId) {
      this.userId = userId;
    }

    private void add(String topic) {
      lock.lock();
      try {
        topics.add(topic);
        added.signal();
      } finally {
        lock.unlock();
      }
    }

    /** Empty when nothing changed for so long. */
    public Optional<String> next(Duration wait) throws InterruptedException {
      lock.lock();
      try {
        for (long left = wait.toNanos(); topics.isEmpty(); left = added.awaitNanos(left)) {
          if (left <= 0) return Optional.empty();
        }
        return Optional.of(((LinkedHashSet<String>) topics).removeFirst());
      } finally {
        lock.unlock();
      }
    }

    @Override
    public void close() {
      subscriptions.computeIfPresent(userId, (id, set) -> {
        set.remove(this);
        return set.isEmpty() ? null : set;
      });
    }
  }
}
