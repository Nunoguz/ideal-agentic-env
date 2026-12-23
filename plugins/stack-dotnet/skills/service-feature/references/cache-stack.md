# Cache in ASP.NET Core

Read `cache.md` first: it holds the decisions, the rules and the test list. `HybridCache` (`Microsoft.Extensions.Caching.Hybrid`) keeps most of them by
itself: one load per key, memory first and Redis behind it, and a Redis that fails while reading is only logged. A removal does throw then. The code below adds
the rest; this plugin's CI compiles and tests it.

```csharp file=dotnet-sqlserver/src/Fixture.Api/Caching/CacheSetup.cs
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
```

## Use

`cache.GetOrCreateAsync($"orders:v1:{userId}:{status}", ct => Load(userId, status, ct), cancellationToken: ct)`, and after the commit
`cache.ForgetAsync(key, log)`.

- **The other instances keep their copy in memory** for `LocalCacheExpiration` after a removal. Where that is too long, set
  `HybridCacheEntryFlags.DisableLocalCache` for that value.
- `ForgetAsync` belongs after `CommitAsync`. After a `SaveChangesAsync` inside a transaction of your own it is too early.
- A removal does not stop a load that is running. The lifetime ends such a rare old value.
- Text from a user in a key can contain your separator: use an id, or `Uri.EscapeDataString`.
- `IMemoryCache` alone has no limit on its size and no protection against parallel loads. `IDistributedCache` alone has no protection either.
- Do not register the Redis health check for readiness: a cache that is away would take the service out of the load balancer.
