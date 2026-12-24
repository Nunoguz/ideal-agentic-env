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
