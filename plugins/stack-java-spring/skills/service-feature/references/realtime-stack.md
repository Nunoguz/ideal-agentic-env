# Live updates in Spring Boot

Read `realtime.md` first: it holds the decisions, the rules and the test list. The files are compiled by this plugin's CI and tested over HTTP on PostgreSQL.

`SseEmitter` is not used here: with it the end of a stream runs through the security filters a second time, and every heartbeat needs a scheduler. With
virtual threads a simple loop is enough.

```java file=spring-postgres/src/main/java/com/example/library/live/Changes.java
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
```

```java file=spring-postgres/src/main/java/com/example/library/live/LiveProperties.java
package com.example.library.live;

import java.time.Duration;
import org.springframework.boot.context.properties.ConfigurationProperties;
import org.springframework.boot.context.properties.bind.DefaultValue;

@ConfigurationProperties("library.live")
public record LiveProperties(@DefaultValue("20s") Duration heartbeat, @DefaultValue("15m") Duration maxAge, @DefaultValue("10") int perUser) {}
```

```java file=spring-postgres/src/main/java/com/example/library/live/internal/ChangeListener.java
package com.example.library.live.internal;

import com.example.library.live.Changes;
import java.sql.Connection;
import java.sql.SQLException;
import java.sql.Statement;
import javax.sql.DataSource;
import org.postgresql.PGConnection;
import org.postgresql.PGNotification;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.context.SmartLifecycle;
import org.springframework.stereotype.Component;

/** Holds one connection of the pool for the whole process, however many pages are open. */
@Component
class ChangeListener implements SmartLifecycle {

  private static final Logger log = LoggerFactory.getLogger(ChangeListener.class);
  private final DataSource dataSource;
  private final Changes changes;
  private volatile Thread thread;

  ChangeListener(DataSource dataSource, Changes changes) {
    this.dataSource = dataSource;
    this.changes = changes;
  }

  private void loop() {
    boolean first = true;
    while (isRunning()) {
      try (Connection connection = dataSource.getConnection(); Statement statement = connection.createStatement()) {
        statement.execute("LISTEN " + Changes.CHANNEL);
        // What happened while nobody listened is lost: everybody loads everything again.
        if (!first) changes.deliverToAll(Changes.ALL);
        first = false;
        listen(connection);
        statement.execute("UNLISTEN *"); // the connection goes back to the pool
      } catch (SQLException e) {
        log.warn("The connection for changes ended; connecting again", e);
        pause();
      }
    }
  }

  private void listen(Connection connection) throws SQLException {
    PGConnection postgres = connection.unwrap(PGConnection.class);
    for (int quiet = 0; isRunning(); quiet++) {
      PGNotification[] notifications = postgres.getNotifications(500);
      for (PGNotification n : notifications == null ? new PGNotification[0] : notifications) {
        String[] parts = n.getParameter().split(" ", 2);
        changes.deliver(parts[0], parts[1]);
      }
      // A connection that a firewall has dropped is silent, not broken: ask from time to time.
      if (quiet % 40 == 39 && !connection.isValid(5)) throw new SQLException("The database does not answer.");
    }
  }

  private void pause() {
    try {
      Thread.sleep(1000);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  @Override
  public void start() {
    Thread started = Thread.ofPlatform().name("changes").daemon().unstarted(this::loop);
    thread = started;
    started.start();
  }

  @Override
  public void stop() {
    Thread stopping = thread;
    thread = null;
    try {
      stopping.join(6000);
    } catch (InterruptedException e) {
      Thread.currentThread().interrupt();
    }
  }

  @Override
  public boolean isRunning() {
    return thread != null;
  }
}
```

```java file=spring-postgres/src/main/java/com/example/library/live/internal/ChangeController.java
package com.example.library.live.internal;

import com.example.library.live.Changes;
import com.example.library.live.Changes.Subscription;
import com.example.library.live.LiveProperties;
import jakarta.servlet.http.HttpServletResponse;
import java.io.IOException;
import java.io.OutputStream;
import java.nio.charset.StandardCharsets;
import java.security.Principal;
import java.time.Duration;
import java.util.Optional;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.context.event.ContextClosedEvent;
import org.springframework.context.event.EventListener;
import org.springframework.http.MediaType;
import org.springframework.web.bind.annotation.GetMapping;
import org.springframework.web.bind.annotation.RestController;

/**
 * Server-sent events. The method stays in its loop while the page is open: that needs spring.threads.virtual.enabled, otherwise
 * two hundred open pages occupy all threads of the server.
 */
@RestController
class ChangeController {

  private final Changes changes;
  private final LiveProperties properties;
  private volatile boolean closing;

  ChangeController(Changes changes, LiveProperties properties) {
    this.changes = changes;
    this.properties = properties;
  }

  /** Before the server waits for its requests: these would never end by themselves. */
  @EventListener(ContextClosedEvent.class)
  void close() {
    closing = true;
    changes.deliverToAll(Changes.ALL); // wakes the loops
  }

  @GetMapping(path = "/api/changes", produces = MediaType.TEXT_EVENT_STREAM_VALUE)
  void streamChanges(Principal user, HttpServletResponse response) throws InterruptedException {
    Optional<Subscription> opened = changes.subscribe(user.getName(), properties.perUser());
    if (opened.isEmpty()) {
      response.setStatus(429);
      return;
    }
    // The page connects again by itself, and the session is checked again: a sign-out takes effect.
    long end = System.nanoTime() + (long) (properties.maxAge().toNanos() * (0.9 + ThreadLocalRandom.current().nextDouble() / 10));
    try (Subscription subscription = opened.get()) {
      response.setContentType("text/event-stream;charset=UTF-8");
      response.setHeader("Cache-Control", "no-store");
      response.setHeader("X-Accel-Buffering", "no"); // nginx would hold the events back
      write(response, "retry: 2000\n\nevent: changed\ndata: \"" + Changes.ALL + "\"\n\n"); // whatever changed while the page was away
      while (!closing) {
        Duration left = Duration.ofNanos(end - System.nanoTime());
        if (!left.isPositive()) return;
        Optional<String> topic = subscription.next(left.compareTo(properties.heartbeat()) < 0 ? left : properties.heartbeat());
        write(response, topic.map(t -> "event: changed\ndata: \"" + t + "\"\n\n").orElse(": \n\n")); // proxies close silent connections
      }
    } catch (IOException e) {
      // The page was closed.
    }
  }

  private static void write(HttpServletResponse response, String text) throws IOException {
    OutputStream out = response.getOutputStream();
    out.write(text.getBytes(StandardCharsets.UTF_8));
    out.flush();
  }
}
```

## Use

- `changes.publish("reservations", reader)` in the `@Transactional` method that changes the data.
- `spring.threads.virtual.enabled: true`. Without it two hundred open pages occupy every thread of Tomcat, and the service stops answering.
- Never keep a transaction open in the stream (`spring.jpa.open-in-view: false`): each page would hold a database connection.
- The PostgreSQL driver in compile scope. Through PgBouncer in transaction mode `LISTEN` seems to work and nothing ever arrives: give the listener a direct
  connection.
- WebSocket: `setAllowedOrigins` with your own origin, and `@PreAuthorize` or a `ChannelInterceptor` for every destination.
