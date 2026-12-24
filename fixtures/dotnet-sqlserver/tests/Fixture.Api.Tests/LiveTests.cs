using System.Collections.Concurrent;
using System.Diagnostics;
using System.Net;
using System.Security.Claims;
using System.Text.Encodings.Web;
using Fixture.Api.Infrastructure;
using Fixture.Api.Live;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Fixture.Api.Tests;

/// <summary>Live updates over real HTTP, with the database between the change and the page.</summary>
[Collection("database")]
public sealed class LiveTests(ApiFactory factory) : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;
    private readonly HttpClient http = new();
    private readonly LiveOptions options = new() { Heartbeat = TimeSpan.FromMilliseconds(100), PerUser = 2 };
    private WebApplication app = null!;

    /// <summary>The user's name is the Authorization header.</summary>
    private sealed class HeaderAuth(IOptionsMonitor<AuthenticationSchemeOptions> o, ILoggerFactory l, UrlEncoder e) : AuthenticationHandler<AuthenticationSchemeOptions>(o, l, e)
    {
        protected override Task<AuthenticateResult> HandleAuthenticateAsync() => Task.FromResult(
            Request.Headers.Authorization is [{ } name]
                ? AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, name)], "test")), "test"))
                : AuthenticateResult.NoResult());
    }

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseUrls("http://127.0.0.1:0");
        builder.Services.AddSingleton(TimeProvider.System);
        builder.Services.AddDbContext<FixtureDbContext>(o => o.UseSqlServer(Environment.GetEnvironmentVariable("ConnectionStrings__Default")));
        builder.Services.AddSingleton<Changes>().AddHostedService<ChangePoller>();
        builder.Services.AddAuthentication("test").AddScheme<AuthenticationSchemeOptions, HeaderAuth>("test", null);
        builder.Services.AddAuthorization();
        app = builder.Build();
        app.MapChanges(options);
        await app.StartAsync(Ct);
    }

    public async ValueTask DisposeAsync()
    {
        http.Dispose();
        await app.DisposeAsync();
    }

    /// <summary>An open page: the lines it has received.</summary>
    private sealed record Page(HttpResponseMessage Response, ConcurrentQueue<string> Lines, Task Reader)
    {
        public int Count(string line) => Lines.Count(l => l == line);
    }

    private async Task<Page> Open(string? user)
    {
        var request = new HttpRequestMessage(HttpMethod.Get, app.Urls.Single() + "/api/changes");
        if (user is not null) request.Headers.TryAddWithoutValidation("Authorization", user);
        var response = await http.SendAsync(request, HttpCompletionOption.ResponseHeadersRead, Ct);
        var lines = new ConcurrentQueue<string>();
        return new Page(response, lines, Task.Run(async () =>
        {
            using var reader = new StreamReader(await response.Content.ReadAsStreamAsync(Ct));
            while (await reader.ReadLineAsync(Ct) is { } line) lines.Enqueue(line);
        }, Ct));
    }

    private static async Task Until(Func<bool> condition)
    {
        for (var clock = Stopwatch.StartNew(); !condition(); await Task.Delay(20, Ct)) Assert.True(clock.Elapsed < TimeSpan.FromSeconds(10), "waited too long");
    }

    private async Task Publish(string user, string topic, bool commit = true)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<FixtureDbContext>();
        await using var transaction = await db.Database.BeginTransactionAsync(Ct);
        await UserChange.PublishAsync(db, user, topic, Ct);
        if (commit) await transaction.CommitAsync(Ct);
    }

    [Fact]
    public async Task A_change_reaches_its_user_after_the_commit_and_nobody_else()
    {
        var (ada, bob) = (await Open("ada"), await Open("bob"));
        await Until(() => ada.Count("data: all") == 1 && bob.Count("data: all") == 1 && ada.Count("event: heartbeat") > 0);
        await Task.Delay(1500, Ct); // the poller has its starting point
        await Publish("ada", "refused", commit: false);
        await Publish("ada", "orders");
        await Until(() => ada.Count("data: orders") == 1);
        await Publish("ada", "orders"); // the same row again
        await Until(() => ada.Count("data: orders") == 2);
        Assert.DoesNotContain("data: refused", ada.Lines);
        Assert.DoesNotContain("data: orders", bob.Lines);
        Assert.StartsWith("text/event-stream", ada.Response.Content.Headers.ContentType!.ToString(), StringComparison.Ordinal);
        Assert.True(ada.Response.Headers.CacheControl!.NoStore);

        await using var scope = factory.Services.CreateAsyncScope();
        await Assert.ThrowsAsync<InvalidOperationException>(() => UserChange.PublishAsync(scope.ServiceProvider.GetRequiredService<FixtureDbContext>(), "ada", "x", Ct));
    }

    [Fact]
    public async Task A_slow_transaction_does_not_lose_its_change()
    {
        var poller = app.Services.GetServices<Microsoft.Extensions.Hosting.IHostedService>().OfType<ChangePoller>().Single();
        var changes = app.Services.GetRequiredService<Changes>();
        using var page = changes.Subscribe("eve", 1)!;
        var last = await poller.PollAsync(null, Ct);
        await using var scope = factory.Services.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<FixtureDbContext>();
        await using (var slow = await db.Database.BeginTransactionAsync(Ct))
        {
            await UserChange.PublishAsync(db, "eve", "slow", Ct);
            await Publish("eve", "fast"); // a higher version, committed first
            last = await poller.PollAsync(last, Ct);
            await slow.CommitAsync(Ct);
        }
        await poller.PollAsync(last, Ct);
        var got = new HashSet<string?>();
        await foreach (var topic in page.ReadAsync(TimeSpan.FromMilliseconds(200), Ct))
        {
            if (topic is null) break;
            got.Add(topic);
        }
        Assert.Equal(["fast", "slow"], got.Order());
    }

    [Fact]
    public async Task A_page_needs_a_session_has_a_limit_per_user_and_ends_after_its_age()
    {
        options.MaxAge = TimeSpan.FromSeconds(1);
        Assert.Equal(HttpStatusCode.Unauthorized, (await Open(null)).Response.StatusCode);
        var (first, second) = (await Open("carol"), await Open("carol"));
        Assert.Equal(HttpStatusCode.TooManyRequests, (await Open("carol")).Response.StatusCode);
        await first.Reader.WaitAsync(TimeSpan.FromSeconds(5), Ct);
        await second.Reader.WaitAsync(TimeSpan.FromSeconds(5), Ct);
        await Until(() => app.Services.GetRequiredService<Changes>().Count("carol") == 0);
    }

    [Fact]
    public async Task Open_pages_do_not_hold_up_the_shutdown()
    {
        var page = await Open("fred");
        await Until(() => page.Count("data: all") == 1);
        var clock = Stopwatch.StartNew();
        await app.StopAsync(Ct);
        Assert.True(clock.Elapsed < TimeSpan.FromSeconds(10)); // the server would wait 30 s
        await page.Reader.WaitAsync(TimeSpan.FromSeconds(2), Ct);
    }

    [Fact]
    public async Task A_slow_page_gets_each_topic_once()
    {
        var changes = new Changes();
        using var page = changes.Subscribe("dan", 1)!;
        for (var i = 0; i < 1000; i++) changes.Deliver(i % 2 == 0 ? "a" : "b", "dan");
        var got = new List<string>();
        await foreach (var topic in page.ReadAsync(TimeSpan.FromMilliseconds(50), Ct))
        {
            if (topic is null) break;
            got.Add(topic);
        }
        Assert.Equal(["a", "b"], got);
    }
}
