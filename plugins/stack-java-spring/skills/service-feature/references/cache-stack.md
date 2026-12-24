# Cache in Spring Boot

Read `cache.md` first: it holds the decisions, the rules and the test list. The files are compiled and tested by this plugin's CI, with Redis, and with
a Redis that does not answer.

## What Spring does not say

- **`@Cacheable(sync = true)` does not stop parallel loads with Redis.** The normal `RedisCacheWriter` has no lock; the locking one locks the whole
  cache. `SafeCacheManager` allows one load per key and process.
- **`@CacheEvict` in a transaction evicts before the commit,** unless the manager is transaction-aware.
- **Then an error of the cache reaches the user after the commit,** and no `CacheErrorHandler` sees it.
- **Writes are not finished when `put` and `evict` return** (Spring Data Redis 4 with Lettuce). The next read may still find the old value, and a write
  that fails says nothing. `immediateWrites()` waits for the answer.
- **The default time limit for Redis is a minute,** and the default value format is Java serialization: a changed class makes old values unreadable.
- **The default key holds the parameters only.** A method that takes the user from the security context gives everybody the same entry: pass the user as a parameter.
- **A call inside the same class skips the annotation,** without a word.

```java file=spring-postgres/src/main/java/com/example/library/cache/SafeCacheManager.java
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
```

```java file=spring-postgres/src/main/java/com/example/library/cache/CacheConfiguration.java
package com.example.library.cache;

import com.example.library.catalog.Book;
import java.time.Duration;
import java.util.concurrent.ThreadLocalRandom;
import org.springframework.cache.CacheManager;
import org.springframework.cache.annotation.EnableCaching;
import org.springframework.cache.transaction.TransactionAwareCacheManagerProxy;
import org.springframework.context.annotation.Bean;
import org.springframework.context.annotation.Configuration;
import org.springframework.data.redis.cache.RedisCacheConfiguration;
import org.springframework.data.redis.cache.RedisCacheManager;
import org.springframework.data.redis.cache.RedisCacheWriter;
import org.springframework.data.redis.connection.RedisConnectionFactory;
import org.springframework.data.redis.serializer.JacksonJsonRedisSerializer;
import org.springframework.data.redis.serializer.RedisSerializationContext.SerializationPair;

/** Only the caches named here exist. Another name in @Cacheable fails, instead of storing Java-serialized objects forever. */
@Configuration(proxyBeanMethods = false)
@EnableCaching
class CacheConfiguration {

  @Bean
  CacheManager cacheManager(RedisConnectionFactory redis) {
    // By default `put` and `evict` return before Redis has done them: a read right after a change could still find the old value.
    RedisCacheWriter writer = RedisCacheWriter.create(redis, options -> options.immediateWrites());
    RedisCacheManager caches = RedisCacheManager.builder(writer)
        .disableCreateOnMissingCache()
        // The version is part of the name: raise it when the record changes, because both versions run during a deployment.
        .withCacheConfiguration("book:v1", json(Book.class, Duration.ofMinutes(10)))
        .build();
    caches.afterPropertiesSet();
    // Evicts after the commit. Inside the transaction another request would store the old value again.
    return new TransactionAwareCacheManagerProxy(new SafeCacheManager(caches));
  }

  private static RedisCacheConfiguration json(Class<?> type, Duration ttl) {
    return RedisCacheConfiguration.defaultCacheConfig()
        .serializeValuesWith(SerializationPair.fromSerializer(new JacksonJsonRedisSerializer<>(type)))
        // Up to a fifth shorter, so that values stored together do not expire together.
        .entryTtl((key, value) -> ttl.minusMillis(ThreadLocalRandom.current().nextLong(ttl.toMillis() / 5 + 1)));
  }
}
```

In `application.yml`: `spring.data.redis.timeout: 200ms`, `spring.data.redis.connect-timeout: 1s`, and `management.health.redis.enabled: false`, or a
cache that is away takes the whole service out of the load balancer.

## Use

`@Cacheable(cacheNames = "book:v1", key = "#id", sync = true)` on the read and `@CacheEvict(cacheNames = "book:v1", key = "#id")` on the change, with
the user in the key when the value depends on the user: `key = "{#userId, #status}"`.

Without Redis: `spring-boot-starter-cache` and Caffeine with `maximumSize` and `expireAfterWrite`; it loads once per key by itself. Keep the
transaction-aware proxy.
