# Live updates in ASP.NET Core

Read `realtime.md` first: it holds the decisions, the rules and the test list. The files are compiled by this plugin's CI and tested over HTTP on SQL Server.

SQL Server has no `NOTIFY`. Every instance asks once per second for the rows whose `rowversion` is new; that is one small query, however many pages are open.
With Redis at hand, `publish` after the commit is faster, but a message can be lost between the two.

```csharp file=dotnet-sqlserver/src/Fixture.Api/Live/Changes.cs
using System.Runtime.CompilerServices;
using System.Threading.Channels;
using Fixture.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Fixture.Api.Live;

/// <summary>The last change of a topic for a user. One row each, so the table stays small.</summary>
public sealed class UserChange
{
    public required string UserId { get; set; }

    public required string Topic { get; set; }

    public byte[] Version { get; set; } = [];

    public static void Configure(ModelBuilder modelBuilder) => modelBuilder.Entity<UserChange>(e =>
    {
        e.ToTable("UserChanges");
        e.HasKey(c => new { c.UserId, c.Topic });
        e.Property(c => c.UserId).HasMaxLength(100);
        e.Property(c => c.Topic).HasMaxLength(50);
        e.Property(c => c.Version).IsRowVersion();
        e.HasIndex(c => c.Version);
    });

    /// <summary>
    /// In the transaction that changes the data. No content: the page loads it with a normal request that checks its rights.
    /// Not MERGE WITH (HOLDLOCK): for a new row that locks the gap around it, and other users' changes wait for this transaction.
    /// </summary>
    public static Task PublishAsync(FixtureDbContext db, string userId, string topic, CancellationToken ct) =>
        db.Database.CurrentTransaction is null
            ? throw new InvalidOperationException("Publish a change in the transaction that makes it.")
            : db.Database.ExecuteSqlAsync(
                $"""
                UPDATE UserChanges SET Topic = {topic} WHERE UserId = {userId} AND Topic = {topic};
                IF @@ROWCOUNT = 0
                BEGIN TRY
                    INSERT INTO UserChanges (UserId, Topic) VALUES ({userId}, {topic});
                END TRY
                BEGIN CATCH
                    IF ERROR_NUMBER() NOT IN (2601, 2627) THROW; -- another transaction was first
                    UPDATE UserChanges SET Topic = {topic} WHERE UserId = {userId} AND Topic = {topic};
                END CATCH;
                """, ct);
}

/// <summary>The open pages of this instance.</summary>
public sealed class Changes
{
    /// <summary>Load everything again: events may have been missed.</summary>
    public const string All = "all";

    private readonly Lock gate = new();
    private readonly Dictionary<string, HashSet<Subscription>> subscriptions = [];

    /// <summary>Null when the user has too many open pages.</summary>
    public Subscription? Subscribe(string userId, int limit)
    {
        lock (gate)
        {
            if (!subscriptions.TryGetValue(userId, out var set)) subscriptions[userId] = set = [];
            if (set.Count >= limit) return null;
            var subscription = new Subscription(this, userId);
            set.Add(subscription);
            return subscription;
        }
    }

    public int Count(string userId)
    {
        lock (gate) return subscriptions.TryGetValue(userId, out var set) ? set.Count : 0;
    }

    /// <summary>To the pages of one user, or of everybody.</summary>
    public void Deliver(string topic, string? userId = null)
    {
        lock (gate)
        {
            foreach (var (id, set) in subscriptions)
                if (userId is null || id == userId)
                    foreach (var subscription in set) subscription.Add(topic);
        }
    }

    private void Remove(Subscription subscription)
    {
        lock (gate)
        {
            if (subscriptions.TryGetValue(subscription.UserId, out var set) && set.Remove(subscription) && set.Count == 0) subscriptions.Remove(subscription.UserId);
        }
    }

    /// <summary>The topics one page has not received yet. A slow page gets each topic once, and memory stays small.</summary>
    public sealed class Subscription(Changes owner, string userId) : IDisposable
    {
        private readonly HashSet<string> waiting = [];
        private readonly Channel<string> topics = Channel.CreateUnbounded<string>();

        public string UserId => userId;

        internal void Add(string topic)
        {
            lock (waiting)
                if (waiting.Add(topic)) topics.Writer.TryWrite(topic);
        }

        /// <summary>Topics, and null when nothing changed for `heartbeat`.</summary>
        public async IAsyncEnumerable<string?> ReadAsync(TimeSpan heartbeat, [EnumeratorCancellation] CancellationToken ct)
        {
            while (!ct.IsCancellationRequested)
            {
                using var wait = CancellationTokenSource.CreateLinkedTokenSource(ct);
                wait.CancelAfter(heartbeat);
                string? topic = null;
                try { topic = await topics.Reader.ReadAsync(wait.Token); }
                catch (OperationCanceledException) when (!ct.IsCancellationRequested) { }
                catch (OperationCanceledException) { yield break; }
                if (topic is not null) lock (waiting) waiting.Remove(topic);
                yield return topic;
            }
        }

        public void Dispose() => owner.Remove(this);
    }
}
```

```csharp file=dotnet-sqlserver/src/Fixture.Api/Live/ChangePoller.cs
using Fixture.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Fixture.Api.Live;

/// <summary>One small query per second and instance, however many pages are open.</summary>
public sealed partial class ChangePoller(IServiceScopeFactory scopes, Changes changes, TimeProvider clock, ILogger<ChangePoller> log) : BackgroundService
{
    private sealed record Row(string UserId, string Topic, long Version);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        long? last = null;
        using var timer = new PeriodicTimer(TimeSpan.FromSeconds(1), clock);
        do
        {
            try
            {
                last = await PollAsync(last, stoppingToken);
            }
            catch (Exception e) when (!stoppingToken.IsCancellationRequested)
            {
                NotRead(e); // `last` stays, so nothing is lost
            }
        }
        while (await timer.WaitForNextTickAsync(stoppingToken));
    }

    /// <summary>
    /// Delivers what changed after `last` and returns the new `last`. Only versions below MIN_ACTIVE_ROWVERSION: a transaction that is still
    /// open may have a smaller version than one that has committed, and its change would be skipped forever.
    /// </summary>
    public async Task<long> PollAsync(long? last, CancellationToken ct)
    {
        await using var scope = scopes.CreateAsyncScope();
        var db = scope.ServiceProvider.GetRequiredService<FixtureDbContext>();
        var end = (await db.Database.SqlQuery<long>($"SELECT CAST(MIN_ACTIVE_ROWVERSION() AS bigint) AS Value").ToListAsync(ct))[0];
        if (last is not { } from) return end;
        var rows = await db.Database.SqlQuery<Row>(
            $"SELECT UserId, Topic, CAST(Version AS bigint) AS Version FROM UserChanges WHERE Version >= CAST({from} AS binary(8)) AND Version < CAST({end} AS binary(8))").ToListAsync(ct);
        foreach (var row in rows) changes.Deliver(row.Topic, row.UserId);
        return end;
    }

    [LoggerMessage(LogLevel.Warning, "Changes could not be read; trying again")]
    private partial void NotRead(Exception e);
}
```

```csharp file=dotnet-sqlserver/src/Fixture.Api/Live/ChangeEndpoints.cs
using System.Net.ServerSentEvents;
using System.Runtime.CompilerServices;
using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Fixture.Api.Live;

public sealed class LiveOptions
{
    /// <summary>Proxies close silent connections.</summary>
    public TimeSpan Heartbeat { get; set; } = TimeSpan.FromSeconds(20);

    /// <summary>Then the page connects again by itself, and its session is checked again: a sign-out takes effect.</summary>
    public TimeSpan MaxAge { get; set; } = TimeSpan.FromMinutes(15);

    public int PerUser { get; set; } = 10;
}

public static class ChangeEndpoints
{
    public static RouteHandlerBuilder MapChanges(this IEndpointRouteBuilder app, LiveOptions options) =>
        app.MapGet("/api/changes", Results<ServerSentEventsResult<string>, StatusCodeHttpResult> (ClaimsPrincipal user, Changes changes, HttpContext context, IHostApplicationLifetime service) =>
        {
            var subscription = changes.Subscribe(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new InvalidOperationException("The route needs a signed-in user."), options.PerUser);
            if (subscription is null) return TypedResults.StatusCode(StatusCodes.Status429TooManyRequests);
            context.Response.RegisterForDispose(subscription);
            context.Response.Headers["X-Accel-Buffering"] = "no"; // nginx would hold the events back
            // ApplicationStopping: the server waits for its requests, and this one would never end by itself.
            return TypedResults.ServerSentEvents(Events(subscription, options, service.ApplicationStopping, context.RequestAborted));
        }).RequireAuthorization();

    private static async IAsyncEnumerable<SseItem<string>> Events(Changes.Subscription subscription, LiveOptions options, CancellationToken stopping, [EnumeratorCancellation] CancellationToken ct)
    {
        using var end = CancellationTokenSource.CreateLinkedTokenSource(stopping, ct);
        end.CancelAfter(options.MaxAge * (0.9 + (Random.Shared.NextDouble() / 10)));
        // Whatever changed while the page was away.
        yield return new SseItem<string>(Changes.All, "changed") { ReconnectionInterval = TimeSpan.FromSeconds(2) };
        await foreach (var topic in subscription.ReadAsync(options.Heartbeat, end.Token))
            yield return topic is null ? new SseItem<string>("", "heartbeat") : new SseItem<string>(topic, "changed");
    }
}
```

## Use

- `AddSingleton<Changes>()`, `AddHostedService<ChangePoller>()`, `app.MapChanges(new LiveOptions())`, `UserChange.Configure(modelBuilder)` and a migration.
- In the transaction: `await UserChange.PublishAsync(db, userId, "orders", ct)`.
- **`MIN_ACTIVE_ROWVERSION()` is the point of the query.** With "greater than the last version I saw" alone, a slow transaction's change is lost for ever.
- One transaction that stays open for minutes, anywhere in the database, delays all hints for so long.
- Response compression must leave out `text/event-stream`; it is not in the default list.
- SignalR when messages go in both directions: with several instances it needs a backplane (Redis or Azure SignalR) **and** sticky sessions, `[Authorize]` on
  the hub, and `AllowedOrigins` in the WebSocket options.
