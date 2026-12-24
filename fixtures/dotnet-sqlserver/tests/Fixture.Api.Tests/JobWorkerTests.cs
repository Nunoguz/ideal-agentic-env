using System.Collections.Concurrent;
using Fixture.Api.Infrastructure;
using Fixture.Api.Jobs;
using Microsoft.EntityFrameworkCore;
using Microsoft.Extensions.DependencyInjection;

namespace Fixture.Api.Tests;

/// <summary>What happens to jobs when things fail, stop in the middle, and run in parallel. Against the real database.</summary>
[Collection("database")]
public sealed class JobWorkerTests(ApiFactory factory) : IClassFixture<ApiFactory>, IAsyncLifetime
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;
    private readonly ConcurrentQueue<string> seen = new();
    private readonly List<ServiceProvider> services = [];

    private sealed class Handler(Func<Job, CancellationToken, Task> work) : IJobHandler
    {
        public Task RunAsync(Job job, CancellationToken ct) => work(job, ct);
    }

    public async ValueTask InitializeAsync()
    {
        await Sql("DELETE FROM Jobs");
        // Azure SQL and many projects have it on; the claim must work there too.
        await Sql("IF (SELECT is_read_committed_snapshot_on FROM sys.databases WHERE name = DB_NAME()) = 0 ALTER DATABASE CURRENT SET READ_COMMITTED_SNAPSHOT ON WITH ROLLBACK IMMEDIATE");
    }

    public async ValueTask DisposeAsync()
    {
        foreach (var provider in services) await provider.DisposeAsync();
    }

    private async Task<T> WithDb<T>(Func<FixtureDbContext, IServiceProvider, Task<T>> work)
    {
        await using var scope = factory.Services.CreateAsyncScope();
        return await work(scope.ServiceProvider.GetRequiredService<FixtureDbContext>(), scope.ServiceProvider);
    }

    private Task<int> Sql(string sql) => WithDb((db, _) => db.Database.ExecuteSqlRawAsync(sql, Ct));

    private Task<Job> Row() => WithDb((db, _) => db.Set<Job>().AsNoTracking().SingleAsync(Ct));

    private Task<int> MakeDue() => Sql("UPDATE Jobs SET RunAt = DATEADD(second, -1, SYSDATETIMEOFFSET())");

    private Task<int> Enqueue(string kind = "test", object? payload = null) => WithDb((db, scope) =>
    {
        scope.GetRequiredService<JobPlanner>().Add(kind, payload ?? new { id = 1 });
        return db.SaveChangesAsync(Ct);
    });

    /// <summary>A worker of its own, as in another instance. Its loop does not run.</summary>
    private JobWorker Worker(Func<Job, CancellationToken, Task>? work = null, Action<JobOptions>? configure = null)
    {
        var collection = new ServiceCollection();
        collection.AddLogging().AddSingleton(TimeProvider.System);
        collection.AddDbContext<FixtureDbContext>(o => o.UseSqlServer(Environment.GetEnvironmentVariable("ConnectionStrings__Default")));
        collection.AddJobs().AddJobHandler<Handler>("test");
        collection.AddSingleton(work ?? ((job, _) => { seen.Enqueue(job.Payload); return Task.CompletedTask; }));
        collection.Configure<JobOptions>(o => { o.Timeout = TimeSpan.FromMilliseconds(500); o.MaxAttempts = 3; });
        if (configure is not null) collection.Configure(configure);
        var provider = collection.BuildServiceProvider();
        services.Add(provider);
        return provider.GetRequiredService<JobWorker>();
    }

    [Fact]
    public async Task A_job_exists_only_when_its_data_was_saved()
    {
        var worker = Worker();
        await WithDb((_, scope) => { scope.GetRequiredService<JobPlanner>().Add("test", new { id = 1 }); return Task.FromResult(0); }); // never saved
        Assert.Equal(0, await worker.RunDueAsync());
        await Enqueue();
        Assert.Equal(1, await worker.RunDueAsync());
        Assert.Equal(0, await worker.RunDueAsync());
        Assert.Equal("""{"id":1}""", Assert.Single(seen));
    }

    [Fact]
    public async Task Workers_share_the_jobs_and_each_runs_once()
    {
        await WithDb((db, scope) =>
        {
            for (var i = 0; i < 40; i++) scope.GetRequiredService<JobPlanner>().Add("test", i);
            return db.SaveChangesAsync(Ct);
        });
        await Task.WhenAll(Enumerable.Range(0, 4).Select(async _ =>
        {
            var worker = Worker(configure: o => o.Timeout = TimeSpan.FromSeconds(30));
            while (await worker.RunDueAsync() > 0) { }
        }));
        Assert.Equal(Enumerable.Range(0, 40), seen.Select(s => int.Parse(s, System.Globalization.CultureInfo.InvariantCulture)).Order());
    }

    [Fact]
    public async Task A_failed_job_waits_and_is_given_up_in_the_end()
    {
        await Enqueue();
        var worker = Worker((_, _) => { seen.Enqueue("run"); throw new IOException("the mail server is away"); });
        await worker.RunDueAsync();
        Assert.Equal(0, await worker.RunDueAsync()); // not at once
        Assert.Equal("IOException: the mail server is away", (await Row()).LastError);
        for (var i = 0; i < 4; i++)
        {
            await MakeDue();
            await worker.RunDueAsync();
        }
        Assert.Equal(3, seen.Count);
        Assert.NotNull((await Row()).DeadAt);
    }

    [Theory]
    [InlineData(1, 0, 10)]
    [InlineData(2, 0, 20)]
    [InlineData(3, 0, 40)]
    [InlineData(20, 0, 3600)]
    [InlineData(1, 1, 5)]
    public void The_wait_grows_has_a_limit_and_differs_between_jobs(int attempts, double random, double seconds) =>
        Assert.Equal(seconds, JobWorker.RetryDelay(attempts, random).TotalSeconds);

    [Fact]
    public async Task An_error_that_another_try_cannot_repair_ends_the_job()
    {
        await Enqueue();
        await Worker((_, _) => throw new PermanentJobException("the user is gone")).RunDueAsync();
        Assert.NotNull((await Row()).DeadAt);
    }

    [Fact]
    public async Task A_dead_workers_job_goes_to_another_one_and_not_forever()
    {
        await Enqueue();
        await Sql("UPDATE Jobs SET Attempts = 1, RunAt = DATEADD(minute, 1, SYSDATETIMEOFFSET())"); // taken, and then killed
        Assert.Equal(0, await Worker().RunDueAsync());
        await MakeDue(); // the lease is over
        await Worker().RunDueAsync();
        Assert.Single(seen);

        await Sql("UPDATE Jobs SET Attempts = 3, FinishedAt = NULL"); // killed its worker three times
        await MakeDue();
        await Worker().RunDueAsync();
        Assert.Single(seen);
        Assert.NotNull((await Row()).DeadAt);
    }

    [Fact]
    public async Task A_handler_that_hangs_is_cut_off_and_its_late_end_changes_nothing()
    {
        await Enqueue();
        var release = new TaskCompletionSource();
        var cancelled = false;
        await Worker((_, ct) => { ct.Register(() => cancelled = true); return release.Task; }).RunDueAsync();
        Assert.True(cancelled);
        release.SetResult();
        await Task.Delay(50, Ct);
        var job = await Row();
        Assert.Null(job.FinishedAt);
        Assert.StartsWith("TimeoutException", job.LastError, StringComparison.Ordinal);
        Assert.True(job.RunAt > DateTimeOffset.UtcNow);
    }

    [Fact]
    public async Task A_worker_whose_lease_has_ended_cannot_close_the_newer_attempt()
    {
        await Enqueue();
        await Worker((_, _) => Sql("UPDATE Jobs SET Attempts = Attempts + 1")).RunDueAsync(); // meanwhile another worker took it
        Assert.Null((await Row()).FinishedAt);
    }

    [Fact]
    public async Task A_planned_job_is_one_job_and_waits_for_its_time()
    {
        await Task.WhenAll(Enumerable.Range(0, 5).Select(_ => WithDb(async (_, scope) =>
        {
            await scope.GetRequiredService<JobPlanner>().ScheduleAsync("test", 1, DateTimeOffset.UtcNow.AddMinutes(1), "report:2026-12-23", Ct);
            return 0;
        })));
        Assert.Equal("report:2026-12-23", (await Row()).UniqueKey);
        Assert.Equal(0, await Worker().RunDueAsync());
    }

    [Fact]
    public async Task A_kind_this_version_does_not_know_stays_for_the_one_that_does()
    {
        await Enqueue("newer");
        Assert.Equal(0, await Worker().RunDueAsync());
        Assert.Equal(0, (await Row()).Attempts);
    }

    [Fact]
    public async Task The_loop_runs_jobs_and_stops_after_the_running_one()
    {
        await Enqueue();
        var started = new TaskCompletionSource();
        var worker = Worker(async (_, _) => { started.SetResult(); await Task.Delay(200, CancellationToken.None); seen.Enqueue("finished"); }, o => o.Timeout = TimeSpan.FromSeconds(5));
        await worker.StartAsync(Ct);
        await started.Task.WaitAsync(TimeSpan.FromSeconds(10), Ct);
        await worker.StopAsync(Ct);
        Assert.Equal("finished", Assert.Single(seen));
        Assert.NotNull((await Row()).FinishedAt);
    }
}
