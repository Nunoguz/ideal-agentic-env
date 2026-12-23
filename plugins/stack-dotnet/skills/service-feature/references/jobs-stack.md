# Background jobs in ASP.NET Core

Read `jobs.md` first: it holds the decisions, the rules and the test list. The files are compiled and tested on SQL Server by this plugin's CI, with
parallel workers and `READ_COMMITTED_SNAPSHOT` on.

Libraries: Hangfire and Quartz.NET have a dashboard and schedules, but do not join your EF Core transaction by themselves: keep this table as the outbox in
front of them. Check the licence of any other library first; some have become commercial. A `Channel` or `Task.Run` keeps nothing: a restart loses the work.

```csharp file=dotnet-sqlserver/src/Fixture.Api/Jobs/Jobs.cs
using System.Text.Json;
using Fixture.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;

namespace Fixture.Api.Jobs;

/// <summary>Work for later. The id stays the same in every attempt: give it to the other side as its key.</summary>
public sealed class Job
{
    public Guid Id { get; set; } = Guid.CreateVersion7();

    public required string Kind { get; set; }

    /// <summary>JSON with ids, no personal data.</summary>
    public required string Payload { get; set; }

    /// <summary>"daily-report:2026-12-23": one job, whoever plans it.</summary>
    public string? UniqueKey { get; set; }

    /// <summary>Due. While a worker has the job: the end of its lease.</summary>
    public DateTimeOffset RunAt { get; set; }

    public int Attempts { get; set; }

    public string? LastError { get; set; }

    public DateTimeOffset? FinishedAt { get; set; }

    /// <summary>Given up: a person looks at it.</summary>
    public DateTimeOffset? DeadAt { get; set; }

    public static void Configure(ModelBuilder modelBuilder) => modelBuilder.Entity<Job>(e =>
    {
        e.ToTable("Jobs");
        e.Property(j => j.Id).ValueGeneratedNever();
        e.Property(j => j.Kind).HasMaxLength(100);
        e.Property(j => j.UniqueKey).HasMaxLength(200);
        e.Property(j => j.LastError).HasMaxLength(500);
        e.HasIndex(j => j.UniqueKey).IsUnique();
        e.HasIndex(j => j.RunAt).HasFilter("[FinishedAt] IS NULL AND [DeadAt] IS NULL");
    });
}

/// <summary>Plans jobs with the DbContext of the request: SaveChanges stores the data and the job together, or neither.</summary>
public sealed class JobPlanner(FixtureDbContext db, TimeProvider clock)
{
    public void Add(string kind, object payload) =>
        db.Add(new Job { Kind = kind, Payload = JsonSerializer.Serialize(payload), RunAt = clock.GetUtcNow() });

    /// <summary>
    /// At once, for a schedule. Every instance of the service may plan the same report: the first one wins. Not inside a longer transaction: HOLDLOCK
    /// also covers the keys next to this one, and others would wait for them.
    /// </summary>
    public Task ScheduleAsync(string kind, object payload, DateTimeOffset runAt, string uniqueKey, CancellationToken ct) =>
        db.Database.ExecuteSqlAsync(
            $"""
            INSERT INTO Jobs (Id, Kind, Payload, UniqueKey, RunAt, Attempts)
            SELECT {Guid.CreateVersion7()}, {kind}, {JsonSerializer.Serialize(payload)}, {uniqueKey}, {runAt}, 0
            WHERE NOT EXISTS (SELECT 1 FROM Jobs WITH (UPDLOCK, HOLDLOCK) WHERE UniqueKey = {uniqueKey})
            """, ct);
}

/// <summary>Runs at least once, so a second run must do no harm.</summary>
public interface IJobHandler
{
    /// <summary>Pass the token on: after it another worker may have the job.</summary>
    Task RunAsync(Job job, CancellationToken ct);
}

/// <summary>Another try cannot help, for example because the record is gone.</summary>
public sealed class PermanentJobException(string message) : Exception(message);

public sealed class JobOptions
{
    /// <summary>Shorter than HostOptions.ShutdownTimeout (30 s), so that a shutdown can wait for the running jobs.</summary>
    public TimeSpan Timeout { get; set; } = TimeSpan.FromSeconds(20);

    public int MaxAttempts { get; set; } = 10;

    public int Concurrency { get; set; } = 5;

    public TimeSpan Idle { get; set; } = TimeSpan.FromSeconds(1);

    internal HashSet<string> Kinds { get; } = [];
}

public static class JobRegistration
{
    public static IServiceCollection AddJobs(this IServiceCollection services) =>
        services.AddScoped<JobPlanner>().AddSingleton<JobWorker>().AddHostedService(p => p.GetRequiredService<JobWorker>());

    public static IServiceCollection AddJobHandler<T>(this IServiceCollection services, string kind) where T : class, IJobHandler =>
        services.AddKeyedScoped<IJobHandler, T>(kind).Configure<JobOptions>(o => o.Kinds.Add(kind));
}
```

```csharp file=dotnet-sqlserver/src/Fixture.Api/Jobs/JobWorker.cs
using System.Text.Json;
using Fixture.Api.Infrastructure;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.Options;

namespace Fixture.Api.Jobs;

/// <summary>Takes jobs that are due and runs them. Every instance of the service may have one.</summary>
public sealed partial class JobWorker(IServiceScopeFactory scopes, IOptions<JobOptions> options, TimeProvider clock, ILogger<JobWorker> log) : BackgroundService
{
    private readonly JobOptions options = options.Value;

    private sealed record Claimed(Guid Id, string Kind, string Payload, int Attempts);

    protected override async Task ExecuteAsync(CancellationToken stoppingToken)
    {
        while (!stoppingToken.IsCancellationRequested)
        {
            var found = 0;
            try
            {
                found = await RunDueAsync(); // without the token: running jobs are finished before the service stops
            }
            catch (Exception e)
            {
                NotRead(e); // the database is away. An exception that leaves this method would stop the whole service
            }
            if (found < options.Concurrency)
                await Task.Delay(options.Idle * (0.5 + Random.Shared.NextDouble()), stoppingToken).ConfigureAwait(ConfigureAwaitOptions.SuppressThrowing);
        }
    }

    /// <summary>Runs what is due, side by side. Returns how many there were.</summary>
    public async Task<int> RunDueAsync()
    {
        if (options.Kinds.Count == 0) return 0;
        var now = clock.GetUtcNow();
        List<Claimed> jobs;
        await using (var scope = scopes.CreateAsyncScope())
        {
            // READPAST: workers do not wait for each other. READCOMMITTEDLOCK: otherwise it fails in a database with READ_COMMITTED_SNAPSHOT.
            // Only kinds this version knows: during a deployment the old one runs too.
            jobs = await scope.ServiceProvider.GetRequiredService<FixtureDbContext>().Database.SqlQuery<Claimed>(
                $"""
                WITH Due AS (
                    SELECT TOP ({options.Concurrency}) * FROM Jobs WITH (ROWLOCK, UPDLOCK, READPAST, READCOMMITTEDLOCK)
                    WHERE RunAt <= {now} AND FinishedAt IS NULL AND DeadAt IS NULL AND Kind IN (SELECT value FROM OPENJSON({JsonSerializer.Serialize(options.Kinds)}))
                    ORDER BY RunAt)
                UPDATE Due SET Attempts = Attempts + 1, RunAt = {now + (options.Timeout * 2)}
                OUTPUT inserted.Id, inserted.Kind, inserted.Payload, inserted.Attempts
                """).ToListAsync();
        }
        await Task.WhenAll(jobs.Select(j => RunAsync(new Job { Id = j.Id, Kind = j.Kind, Payload = j.Payload, Attempts = j.Attempts })));
        return jobs.Count;
    }

    private async Task RunAsync(Job job)
    {
        try
        {
            // More attempts than allowed: the last worker died with this job in its hands. Do not let it kill another one.
            var error = job.Attempts > options.MaxAttempts ? new PermanentJobException("The worker stopped during the last attempt.") : await AttemptAsync(job);
            var now = clock.GetUtcNow();
            if (error is null)
            {
                await CloseAsync(job, s => s.SetProperty(j => j.FinishedAt, now).SetProperty(j => j.LastError, (string?)null));
                return;
            }
            var text = $"{error.GetType().Name}: {error.Message}";
            if (text.Length > 500) text = text[..500];
            if (error is PermanentJobException || job.Attempts >= options.MaxAttempts)
            {
                await CloseAsync(job, s => s.SetProperty(j => j.DeadAt, now).SetProperty(j => j.LastError, text));
                GivenUp(error, job.Id, job.Kind, job.Attempts); // wakes somebody
            }
            else
            {
                var next = now + RetryDelay(job.Attempts, Random.Shared.NextDouble());
                await CloseAsync(job, s => s.SetProperty(j => j.RunAt, next).SetProperty(j => j.LastError, text));
            }
        }
        catch (Exception e)
        {
            NotClosed(e, job.Id, job.Kind);
        }
    }

    private async Task<Exception?> AttemptAsync(Job job)
    {
        using var timeout = new CancellationTokenSource(options.Timeout, clock);
        var scope = scopes.CreateAsyncScope();
        var running = Task.Run(() => scope.ServiceProvider.GetRequiredKeyedService<IJobHandler>(job.Kind).RunAsync(job, timeout.Token), CancellationToken.None);
        // A handler that ignores the token does not hold the worker. Its services live until it ends.
        _ = running.ContinueWith(async _ => await scope.DisposeAsync(), CancellationToken.None, TaskContinuationOptions.None, TaskScheduler.Default);
        try
        {
            await running.WaitAsync(timeout.Token);
            return null;
        }
        catch (OperationCanceledException) when (timeout.IsCancellationRequested)
        {
            return new TimeoutException($"It took longer than {options.Timeout}.");
        }
        catch (Exception e)
        {
            return e;
        }
    }

    /// <summary>Names the attempt: a worker whose lease has ended changes nothing, because the job has a newer attempt.</summary>
    private async Task CloseAsync(Job job, Action<Microsoft.EntityFrameworkCore.Query.UpdateSettersBuilder<Job>> set)
    {
        await using var scope = scopes.CreateAsyncScope();
        await scope.ServiceProvider.GetRequiredService<FixtureDbContext>().Set<Job>()
            .Where(j => j.Id == job.Id && j.Attempts == job.Attempts && j.FinishedAt == null).ExecuteUpdateAsync(set);
    }

    /// <summary>10 s, 20 s, 40 s and so on, at most an hour, and up to half of it off, so that jobs that failed together do not return together.</summary>
    public static TimeSpan RetryDelay(int attempts, double random) =>
        TimeSpan.FromSeconds(Math.Min(3600, 10 * Math.Pow(2, attempts - 1)) * (1 - (random / 2)));

    [LoggerMessage(LogLevel.Warning, "Jobs could not be read; trying again")]
    private partial void NotRead(Exception e);

    [LoggerMessage(LogLevel.Error, "Job {Id} ({Kind}) was given up after {Attempts} attempts")]
    private partial void GivenUp(Exception e, Guid id, string kind, int attempts);

    [LoggerMessage(LogLevel.Error, "Job {Id} ({Kind}) could not be closed; it runs again after its lease")]
    private partial void NotClosed(Exception e, Guid id, string kind);
}
```

## Use

- `builder.Services.AddJobs().AddJobHandler<OrderMail>("order-mail")`, and `Job.Configure(modelBuilder)` in the `DbContext`; then a migration.
- In the request: `planner.Add("order-mail", new { orderId })` before the one `SaveChangesAsync` that stores the order.
- A handler gets a scope of its own, so its `DbContext` is new.
- `JobOptions.Timeout` stays below `HostOptions.ShutdownTimeout` (30 s), and that below the platform's grace period.
- An exception that leaves `ExecuteAsync` of a `BackgroundService` stops the whole service. That is why the loop catches everything.

PostgreSQL: `FOR UPDATE SKIP LOCKED` and `RETURNING`, as in the claim of `stack-node`'s `jobs.ts`.
