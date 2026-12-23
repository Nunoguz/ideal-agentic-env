using Microsoft.Extensions.Caching.Hybrid;
using StackExchange.Redis;

namespace Fixture.Api.Caching;

public static class CacheSetup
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
}
