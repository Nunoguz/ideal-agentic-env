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
