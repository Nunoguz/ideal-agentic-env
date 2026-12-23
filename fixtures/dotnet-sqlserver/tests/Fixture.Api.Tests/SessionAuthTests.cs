using System.Collections.Concurrent;
using System.Net;
using System.Security.Claims;
using Fixture.Api.Auth;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;

namespace Fixture.Api.Tests;

/// <summary>Server-side cookie sessions, without a database: the code of stack-dotnet's service-feature reference.</summary>
public sealed class SessionAuthTests : IAsyncLifetime
{
    private const string Origin = "https://localhost";
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;
    private readonly Clock clock = new();
    private WebApplication app = null!;

    public async ValueTask InitializeAsync()
    {
        var builder = WebApplication.CreateBuilder();
        builder.WebHost.UseTestServer();
        builder.Services.AddSingleton<TimeProvider>(clock);
        builder.Services.AddSingleton<ISessionRows, MemoryRows>();
        builder.Services.AddSessionAuth();
        app = builder.Build();
        app.UseCrossSiteCheck(Origin);
        app.UseAuthentication();
        app.UseAuthorization();
        app.MapPost("/sign-in/{user}", (string user, HttpContext c) =>
            c.SignInFreshAsync(new ClaimsPrincipal(new ClaimsIdentity([new Claim(ClaimTypes.NameIdentifier, user)], SessionAuth.Scheme)))).AllowAnonymous();
        app.MapPost("/sign-out", (HttpContext c) => c.SignOutAsync());
        app.MapGet("/me", (ClaimsPrincipal p) => p.FindFirstValue(ClaimTypes.NameIdentifier));
        await app.StartAsync(Ct);
    }

    public async ValueTask DisposeAsync() => await app.DisposeAsync();

    private async Task<HttpResponseMessage> Send(HttpMethod method, string path, string? cookie = null, string? origin = Origin, string? site = null)
    {
        var request = new HttpRequestMessage(method, path);
        if (cookie is not null) request.Headers.Add("Cookie", cookie);
        if (origin is not null) request.Headers.Add("Origin", origin);
        if (site is not null) request.Headers.Add("Sec-Fetch-Site", site);
        var client = app.GetTestServer().CreateClient();
        client.BaseAddress = new Uri(Origin);
        return await client.SendAsync(request, Ct);
    }

    private async Task<string> SignIn(string user, string? cookie = null)
    {
        var response = await Send(HttpMethod.Post, $"/sign-in/{user}", cookie);
        Assert.Equal(HttpStatusCode.OK, response.StatusCode);
        return response.Headers.GetValues("Set-Cookie").Last(c => !c.StartsWith("__Host-session=;", StringComparison.Ordinal));
    }

    private static string Pair(string setCookie) => setCookie.Split(';')[0];

    private async Task<HttpStatusCode> Me(string cookie) => (await Send(HttpMethod.Get, "/me", cookie)).StatusCode;

    [Fact]
    public async Task Is_closed_without_a_session_and_sets_a_strict_cookie()
    {
        Assert.Equal(HttpStatusCode.Unauthorized, (await Send(HttpMethod.Get, "/me")).StatusCode);
        var cookie = await SignIn("ada");
        Assert.StartsWith("__Host-session=", cookie, StringComparison.Ordinal);
        foreach (var part in new[] { "path=/", "secure", "httponly", "samesite=lax" }) Assert.Contains(part, cookie, StringComparison.OrdinalIgnoreCase);
        Assert.DoesNotContain("domain", cookie, StringComparison.OrdinalIgnoreCase);
        Assert.Equal("ada", await (await Send(HttpMethod.Get, "/me", Pair(cookie))).Content.ReadAsStringAsync(Ct));
    }

    [Fact]
    public async Task Sign_out_ends_a_copied_cookie_too()
    {
        var cookie = Pair(await SignIn("ada"));
        await Send(HttpMethod.Post, "/sign-out", cookie);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(cookie));
    }

    [Fact]
    public async Task A_planted_session_does_not_become_the_next_users_session()
    {
        var planted = Pair(await SignIn("mallory"));
        var own = Pair(await SignIn("ada", planted));
        Assert.NotEqual(planted, own);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(planted));
        Assert.Equal(HttpStatusCode.OK, await Me(own));
    }

    [Fact]
    public async Task Ending_all_sessions_leaves_other_users_alone()
    {
        var (first, second, other) = (Pair(await SignIn("ada")), Pair(await SignIn("ada")), Pair(await SignIn("bob")));
        await app.Services.GetRequiredService<ServerSessions>().EndAllAsync("ada", Ct);
        Assert.Equal([HttpStatusCode.Unauthorized, HttpStatusCode.Unauthorized, HttpStatusCode.OK], [await Me(first), await Me(second), await Me(other)]);
    }

    [Fact]
    public async Task Stops_after_the_idle_limit_and_the_absolute_limit()
    {
        var idle = Pair(await SignIn("ada"));
        clock.Now += TimeSpan.FromDays(15);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(idle));

        var used = Pair(await SignIn("ada"));
        for (var day = 0; day < 80; day += 10)
        {
            clock.Now += TimeSpan.FromDays(10);
            var response = await Send(HttpMethod.Get, "/me", used);
            Assert.Equal(HttpStatusCode.OK, response.StatusCode);
            if (response.Headers.TryGetValues("Set-Cookie", out var renewed)) used = Pair(renewed.Last());
        }
        clock.Now += TimeSpan.FromDays(11);
        Assert.Equal(HttpStatusCode.Unauthorized, await Me(used));
    }

    [Theory]
    [InlineData("https://evil.example", null, HttpStatusCode.Forbidden)]
    [InlineData(null, null, HttpStatusCode.Forbidden)]
    [InlineData(Origin, "cross-site", HttpStatusCode.Forbidden)]
    [InlineData(null, "same-site", HttpStatusCode.Forbidden)]
    [InlineData(null, "same-origin", HttpStatusCode.OK)]
    [InlineData(Origin, null, HttpStatusCode.OK)]
    public async Task Refuses_a_change_that_another_site_starts(string? origin, string? site, HttpStatusCode expected) =>
        Assert.Equal(expected, (await Send(HttpMethod.Post, "/sign-in/ada", null, origin, site)).StatusCode);

    private sealed class Clock : TimeProvider
    {
        public DateTimeOffset Now { get; set; } = DateTimeOffset.UtcNow;
        public override DateTimeOffset GetUtcNow() => Now;
    }

    private sealed class MemoryRows : ISessionRows
    {
        private readonly ConcurrentDictionary<string, SessionRow> rows = new();
        public Task SaveAsync(SessionRow row, CancellationToken ct) { rows[row.KeyHash] = row; return Task.CompletedTask; }
        public Task<SessionRow?> FindAsync(string keyHash, CancellationToken ct) => Task.FromResult(rows.GetValueOrDefault(keyHash));
        public Task DeleteAsync(string keyHash, CancellationToken ct) { rows.TryRemove(keyHash, out _); return Task.CompletedTask; }
        public Task DeleteAllOfAsync(string userId, CancellationToken ct)
        {
            foreach (var row in rows.Values.Where(r => r.UserId == userId)) rows.TryRemove(row.KeyHash, out _);
            return Task.CompletedTask;
        }
    }
}
