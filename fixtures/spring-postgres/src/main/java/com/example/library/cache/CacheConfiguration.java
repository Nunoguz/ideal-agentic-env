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
