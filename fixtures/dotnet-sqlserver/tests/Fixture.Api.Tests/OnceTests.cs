using Fixture.Api.Infrastructure;
using Fixture.Api.Items;
using Fixture.Api.Webhooks;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Fixture.Api.Tests;

/// <summary>One effect per key, against the real database.</summary>
[Collection("database")]
public sealed class OnceTests(ApiFactory factory) : IClassFixture<ApiFactory>
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;
    private static readonly string Body = Once.HashOf("{}"u8);
    private readonly string name = "once-" + Guid.NewGuid();

    private async Task<OnceResult> Run(string key, string scope = "user:1:create", string? requestHash = null, int status = 201, bool crash = false)
    {
        await using var scoped = factory.Services.CreateAsyncScope();
        var db = scoped.ServiceProvider.GetRequiredService<FixtureDbContext>();
        return await scoped.ServiceProvider.GetRequiredService<Once>().RunAsync(scope, key, requestHash ?? Body, async ct =>
        {
            db.Items.Add(new Item { Id = Guid.NewGuid(), Name = name });
            await db.SaveChangesAsync(ct);
            await Task.Delay(50, ct);
            return crash ? throw new NotSupportedException("crash") : new Answer(status, "made");
        }, Ct);
    }

    private async Task<int> Effects()
    {
        await using var scoped = factory.Services.CreateAsyncScope();
        return await scoped.ServiceProvider.GetRequiredService<FixtureDbContext>().Items.CountAsync(i => i.Name == name, Ct);
    }

    [Fact]
    public async Task Parallel_requests_with_one_key_have_one_effect_and_one_answer()
    {
        var key = Guid.NewGuid().ToString();
        var results = await Task.WhenAll(Enumerable.Range(0, 8).Select(_ => Run(key)));
        Assert.Equal(1, await Effects());
        Assert.Single(results, r => r.Kind == OnceKind.First);
        Assert.All(results, r => Assert.Equal(new Answer(201, "made"), r.Answer));
    }

    [Fact]
    public async Task A_failure_leaves_neither_the_effect_nor_the_key()
    {
        var key = Guid.NewGuid().ToString();
        await Assert.ThrowsAsync<NotSupportedException>(() => Run(key, crash: true));
        await Assert.ThrowsAsync<InvalidOperationException>(() => Run(key, status: 503));
        Assert.Equal(0, await Effects());
        Assert.Equal(OnceKind.First, (await Run(key)).Kind);
    }

    [Fact]
    public async Task Another_body_is_refused_and_another_user_or_letter_case_is_another_request()
    {
        var key = "Key-" + Guid.NewGuid();
        await Run(key);
        Assert.Equal(OnceKind.Mismatch, (await Run(key, requestHash: Once.HashOf("[]"u8))).Kind);
        Assert.Equal(OnceKind.First, (await Run(key, scope: "user:2:create")).Kind);
        Assert.Equal(OnceKind.First, (await Run(key.ToUpperInvariant())).Kind);
    }
}
