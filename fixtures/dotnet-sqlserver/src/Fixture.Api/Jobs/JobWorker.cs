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
