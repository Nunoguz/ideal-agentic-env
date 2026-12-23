# Cache in ASP.NET Core

Read `cache.md` first: it holds the decisions, the rules and the test list. `HybridCache` (`Microsoft.Extensions.Caching.Hybrid`) keeps most of them by
itself: one load per key, memory first and Redis behind it, and a Redis that fails is only logged. The settings below add the rest; this plugin's CI compiles
and tests them.

```csharp file=dotnet-sqlserver/src/Fixture.Api/Caching/CacheSetup.cs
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
```

## Use

`cache.GetOrCreateAsync($"orders:v1:{userId}:{status}", ct => Load(userId, status, ct), cancellationToken: ct)`, and after the commit
`cache.RemoveAsync(key)`.

- **The other instances keep their copy in memory** for `LocalCacheExpiration` after a removal. Where that is too long, set
  `HybridCacheEntryFlags.DisableLocalCache` for that value.
- `RemoveAsync` belongs after `CommitAsync`. After a `SaveChangesAsync` inside a transaction of your own it is too early.
- A removal does not stop a load that is running. The lifetime ends such a rare old value.
- Text from a user in a key can contain your separator: use an id, or `Uri.EscapeDataString`.
- `IMemoryCache` alone has no limit on its size and no protection against parallel loads. `IDistributedCache` alone has no protection either.
- Do not register the Redis health check for readiness: a cache that is away would take the service out of the load balancer.
