using Microsoft.Extensions.Caching.Hybrid;
using StackExchange.Redis;

namespace Fixture.Api.Caching;

public static partial class CacheSetup
{
    /// <summary>In memory, and in Redis when there is an address. One load per key and instance, and Redis may be away.</summary>
    public static IServiceCollection AddAppCache(this IServiceCollection services, string? redis)
    {
        if (!string.IsNullOrEmpty(redis))
        {
            services.AddStackExchangeRedisCache(o =>
            {
                o.ConfigurationOptions = ConfigurationOptions.Parse(redis);
                o.ConfigurationOptions.AbortOnConnectFail = false; // the service also starts without its cache
                o.ConfigurationOptions.ConnectTimeout = 1000;
                o.ConfigurationOptions.AsyncTimeout = 200; // the default is 5 s: every request would wait for a cache that hangs
                o.ConfigurationOptions.BacklogPolicy = BacklogPolicy.FailFast;
            });
        }
        services.AddHybridCache(o => o.DefaultEntryOptions = new HybridCacheEntryOptions
        {
            Expiration = TimeSpan.FromMinutes(10),
            // Other instances do not hear of a removal: their own copy is wrong for so long.
            LocalCacheExpiration = TimeSpan.FromSeconds(30),
        });
        return services;
    }

    /// <summary>
    /// After the commit. HybridCache hides a Redis that fails while it reads, but RemoveAsync throws: the user would see an error for a change that
    /// is stored. No CancellationToken: a user who has left must not leave the old value behind.
    /// </summary>
    public static async Task ForgetAsync(this HybridCache cache, string key, ILogger log)
    {
        try
        {
            await cache.RemoveAsync(key);
        }
        catch (Exception e) when (e is RedisException or TimeoutException)
        {
            NotRemoved(log, e); // the lifetime ends the old value
        }
    }

    [LoggerMessage(LogLevel.Warning, "The cache could not remove a value")]
    private static partial void NotRemoved(ILogger log, Exception e);
}
