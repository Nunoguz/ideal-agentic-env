using System.Diagnostics;
using Fixture.Api.Caching;
using Microsoft.Extensions.Caching.Hybrid;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging.Abstractions;

namespace Fixture.Api.Tests;

/// <summary>The cache settings of this service: one load at a time, and a Redis that is away.</summary>
public sealed class CacheTests
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;

    private static ServiceProvider Services(string? redis) => new ServiceCollection().AddLogging().AddAppCache(redis).BuildServiceProvider();

    [Fact]
    public async Task A_hundred_requests_at_the_same_moment_are_one_load_and_a_removal_loads_again()
    {
        await using var services = Services(null);
        var cache = services.GetRequiredService<HybridCache>();
        var loads = 0;
        async ValueTask<string> Load(CancellationToken ct)
        {
            Interlocked.Increment(ref loads);
            await Task.Delay(100, ct);
            return "x";
        }
        await Task.WhenAll(Enumerable.Range(0, 100).Select(_ => cache.GetOrCreateAsync("book:v1:1", Load, cancellationToken: Ct).AsTask()));
        Assert.Equal(1, loads);
        await cache.ForgetAsync("book:v1:1", NullLogger.Instance);
        await cache.GetOrCreateAsync("book:v1:1", Load, cancellationToken: Ct);
        Assert.Equal(2, loads);
    }

    [Fact]
    public async Task Without_redis_the_answer_still_comes_soon()
    {
        await using var services = Services("127.0.0.1:1");
        var cache = services.GetRequiredService<HybridCache>();
        var clock = Stopwatch.StartNew();
        Assert.Equal("x", await cache.GetOrCreateAsync("book:v1:1", _ => ValueTask.FromResult("x"), cancellationToken: Ct));
        await cache.ForgetAsync("book:v1:1", NullLogger.Instance);
        Assert.Equal("y", await cache.GetOrCreateAsync("book:v1:1", _ => ValueTask.FromResult("y"), cancellationToken: Ct));
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(5), clock.Elapsed.ToString());
    }

    [Fact]
    public async Task A_failed_load_is_not_stored()
    {
        await using var services = Services(null);
        var cache = services.GetRequiredService<HybridCache>();
        await Assert.ThrowsAsync<InvalidOperationException>(async () => await cache.GetOrCreateAsync<string>("k", _ => throw new InvalidOperationException("database"), cancellationToken: Ct));
        Assert.Equal("x", await cache.GetOrCreateAsync("k", _ => ValueTask.FromResult("x"), cancellationToken: Ct));
    }
}
