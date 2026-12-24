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
