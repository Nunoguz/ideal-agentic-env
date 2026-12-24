package com.example.library.cache;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;
import static org.awaitility.Awaitility.await;

import com.example.library.TestcontainersConfiguration;
import com.example.library.catalog.Book;
import java.time.Duration;
import java.time.Instant;
import java.util.concurrent.atomic.AtomicInteger;
import org.junit.jupiter.api.BeforeEach;
import org.junit.jupiter.api.Test;
import org.springframework.beans.factory.annotation.Autowired;
import org.springframework.beans.factory.annotation.Qualifier;
import org.springframework.boot.test.context.SpringBootTest;
import org.springframework.boot.test.context.TestConfiguration;
import org.springframework.boot.testcontainers.service.connection.ServiceConnection;
import org.springframework.cache.annotation.CacheEvict;
import org.springframework.cache.annotation.Cacheable;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Import;
import org.springframework.data.redis.core.StringRedisTemplate;
import org.springframework.transaction.support.TransactionTemplate;
import org.testcontainers.containers.GenericContainer;
import org.testcontainers.utility.DockerImageName;

/** The annotations with a real Redis, and then without it. */
@SpringBootTest
@Import({TestcontainersConfiguration.class, RedisCacheTests.Setup.class})
class RedisCacheTests {

  static class Books {
    private final AtomicInteger loads = new AtomicInteger();
    private volatile String title = "old";

    // The bean is a proxy: its own fields are null, only its methods reach the object.
    public int loads() {
      return loads.get();
    }

    public void reset() {
      loads.set(0);
      title = "old";
    }

    @Cacheable(cacheNames = "book:v1", key = "#id", sync = true)
    public Book find(long id) {
      loads.incrementAndGet();
      return new Book(id, "9780000000002", title);
    }

    @CacheEvict(cacheNames = "book:v1", key = "#id")
    public void rename(long id, String to) {
      title = to;
    }

    @Cacheable("unknown")
    public String unknown() {
      return "x";
    }
  }

  @TestConfiguration(proxyBeanMethods = false)
  static class Setup {
    @Bean
    Books books() {
      return new Books();
    }

    @Bean
    @ServiceConnection(name = "redis")
    GenericContainer<?> redis() {
      return new GenericContainer<>(DockerImageName.parse("redis:7.4.10-alpine")).withExposedPorts(6379);
    }
  }

  @Autowired Books books;
  @Autowired StringRedisTemplate redis;
  @Autowired TransactionTemplate transaction;
  @Autowired @Qualifier("redis") GenericContainer<?> container;

  @BeforeEach
  void empty() {
    // The first connection of a cold JVM can take longer than the 200 ms the application waits for Redis. That limit is what
    // the tests below are about; getting ready is not.
    await().atMost(Duration.ofSeconds(10)).ignoreExceptions().until(() -> redis.delete("book:v1::1") != null);
    books.reset();
  }

  @Test
  void storesJsonWithAnEndAndEvictsAfterTheCommit() {
    assertThat(books.find(1)).isEqualTo(books.find(1));
    assertThat(books.loads()).isEqualTo(1);
    assertThat(redis.opsForValue().get("book:v1::1")).startsWith("{").contains("\"title\":\"old\"");
    assertThat(redis.getExpire("book:v1::1")).isBetween(470L, 600L);

    transaction.executeWithoutResult(t -> {
      books.rename(1, "new");
      assertThat(redis.hasKey("book:v1::1")).as("not yet").isTrue();
    });
    assertThat(redis.hasKey("book:v1::1")).as("gone as soon as the change has returned").isFalse();
    assertThat(books.find(1).title()).isEqualTo("new");
    assertThatThrownBy(books::unknown).hasMessageContaining("unknown");
  }

  @Test
  void withoutRedisTheAnswerStillComesSoon() {
    books.find(1);
    container.getDockerClient().pauseContainerCmd(container.getContainerId()).exec(); // it accepts connections and never answers
    try {
      Instant started = Instant.now();
      assertThat(books.find(1).title()).isEqualTo("old");
      transaction.executeWithoutResult(t -> books.rename(1, "new"));
      assertThat(books.find(1).title()).isEqualTo("new");
      assertThat(Duration.between(started, Instant.now())).isLessThan(Duration.ofSeconds(4));
    } finally {
      container.getDockerClient().unpauseContainerCmd(container.getContainerId()).exec();
      // Redis now runs the commands that timed out here, the eviction too, and would empty the next test's cache.
      // An answer on the same connection means that they are done.
      await().ignoreExceptions().until(() -> redis.hasKey("done") != null);
    }
  }
}
