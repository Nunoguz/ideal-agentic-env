package com.example.library.cache;

import static org.assertj.core.api.Assertions.assertThat;
import static org.assertj.core.api.Assertions.assertThatThrownBy;

import java.util.List;
import java.util.concurrent.Callable;
import java.util.concurrent.CountDownLatch;
import java.util.concurrent.Executors;
import java.util.concurrent.atomic.AtomicInteger;
import java.util.stream.IntStream;
import org.junit.jupiter.api.Test;
import org.springframework.cache.Cache;
import org.springframework.cache.concurrent.ConcurrentMapCache;
import org.springframework.cache.support.SimpleCacheManager;

class SafeCacheManagerTests {

  private static final class Broken extends ConcurrentMapCache {
    Broken() {
      super("books");
    }

    @Override
    protected Object lookup(Object key) {
      throw new IllegalStateException("away");
    }

    @Override
    public void put(Object key, Object value) {
      throw new IllegalStateException("away");
    }

    @Override
    public void evict(Object key) {
      throw new IllegalStateException("away");
    }
  }

  private static Cache safe(Cache cache) {
    var manager = new SimpleCacheManager();
    manager.setCaches(List.of(cache));
    manager.afterPropertiesSet();
    return new SafeCacheManager(manager).getCache("books");
  }

  @Test
  void aHundredRequestsAtTheSameMomentAreOneLoad() throws Exception {
    Cache cache = safe(new ConcurrentMapCache("books"));
    AtomicInteger loads = new AtomicInteger();
    Callable<String> loader = () -> {
      loads.incrementAndGet();
      Thread.sleep(200);
      return "x";
    };
    try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
      var results = threads.invokeAll(IntStream.range(0, 100).<Callable<String>>mapToObj(i -> () -> cache.get(1, loader)).toList());
      for (var result : results) assertThat(result.get()).isEqualTo("x");
    }
    assertThat(loads).hasValue(1);
  }

  @Test
  void aCacheThatIsAwayIsAnEmptyCache() {
    Cache cache = safe(new Broken());
    assertThat(cache.get(1, () -> "x")).isEqualTo("x");
    assertThat(cache.get(1)).isNull();
    cache.evict(1);
  }

  @Test
  void aFailedLoadIsNotStoredAndTheNextOneTriesAgain() {
    Cache cache = safe(new ConcurrentMapCache("books"));
    assertThatThrownBy(() -> cache.get(1, () -> {
      throw new IllegalStateException("database");
    })).isInstanceOf(Cache.ValueRetrievalException.class).hasRootCauseMessage("database");
    assertThat(cache.get(1, () -> "x")).isEqualTo("x");
  }

  @Test
  void aChangeDuringALoadDoesNotLeaveTheOldValue() throws Exception {
    Cache cache = safe(new ConcurrentMapCache("books"));
    CountDownLatch loading = new CountDownLatch(1);
    CountDownLatch changed = new CountDownLatch(1);
    try (var threads = Executors.newVirtualThreadPerTaskExecutor()) {
      var slow = threads.submit(() -> cache.get(1, () -> {
        loading.countDown();
        changed.await();
        return "old";
      }));
      loading.await();
      cache.evict(1);
      changed.countDown();
      assertThat(slow.get()).isEqualTo("old");
    }
    assertThat(cache.get(1)).isNull();
  }
}
