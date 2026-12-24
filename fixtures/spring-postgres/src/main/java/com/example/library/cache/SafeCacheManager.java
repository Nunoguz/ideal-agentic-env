package com.example.library.cache;

import java.util.Collection;
import java.util.Map;
import java.util.concurrent.Callable;
import java.util.concurrent.CompletableFuture;
import java.util.concurrent.CompletionException;
import java.util.concurrent.ConcurrentHashMap;
import java.util.function.Supplier;
import org.slf4j.Logger;
import org.slf4j.LoggerFactory;
import org.springframework.cache.Cache;
import org.springframework.cache.CacheManager;

/** Adds two things to a cache manager: one load per key and process with `sync = true`, and a cache that is away is an empty cache. */
public class SafeCacheManager implements CacheManager {

  private static final Logger log = LoggerFactory.getLogger(SafeCacheManager.class);
  private final CacheManager delegate;
  private final Map<String, Cache> caches = new ConcurrentHashMap<>();

  public SafeCacheManager(CacheManager delegate) {
    this.delegate = delegate;
  }

  @Override
  public Cache getCache(String name) {
    return caches.computeIfAbsent(name, n -> {
      Cache cache = delegate.getCache(n);
      return cache == null ? null : new SafeCache(cache);
    });
  }

  @Override
  public Collection<String> getCacheNames() {
    return delegate.getCacheNames();
  }

  private static final class SafeCache implements Cache {

    private final Cache cache;
    private final Map<Object, CompletableFuture<Object>> running = new ConcurrentHashMap<>();

    private SafeCache(Cache cache) {
      this.cache = cache;
    }

    private <T> T quietly(Supplier<T> work) {
      try {
        return work.get();
      } catch (RuntimeException e) {
        log.warn("The cache {} does not answer: {}", cache.getName(), e.getClass().getSimpleName());
        return null;
      }
    }

    private void quietly(Runnable work) {
      this.<Void>quietly(() -> {
        work.run();
        return null;
      });
    }

    @Override
    @SuppressWarnings("unchecked")
    public <T> T get(Object key, Callable<T> loader) {
      CompletableFuture<Object> mine = new CompletableFuture<>();
      CompletableFuture<Object> other = running.putIfAbsent(key, mine);
      try {
        if (other != null) return (T) other.join();
        ValueWrapper hit = get(key);
        Object value = hit != null ? hit.get() : loader.call();
        // Not when `evict` ran in between: this value may be the old one.
        if (hit == null && running.get(key) == mine) put(key, value);
        mine.complete(value);
        return (T) value;
      } catch (Throwable e) {
        Throwable cause = e instanceof CompletionException && e.getCause() != null ? e.getCause() : e;
        mine.completeExceptionally(cause);
        throw new ValueRetrievalException(key, loader, cause);
      } finally {
        running.remove(key, mine);
      }
    }

    @Override
    public ValueWrapper get(Object key) {
      return quietly(() -> cache.get(key));
    }

    @Override
    public <T> T get(Object key, Class<T> type) {
      return quietly(() -> cache.get(key, type));
    }

    @Override
    public void put(Object key, Object value) {
      quietly(() -> cache.put(key, value));
    }

    @Override
    public void evict(Object key) {
      running.remove(key); // a load that began before the change
      quietly(() -> cache.evict(key));
    }

    @Override
    public void clear() {
      running.clear();
      quietly(cache::clear);
    }

    @Override
    public String getName() {
      return cache.getName();
    }

    @Override
    public Object getNativeCache() {
      return cache.getNativeCache();
    }
  }
}
