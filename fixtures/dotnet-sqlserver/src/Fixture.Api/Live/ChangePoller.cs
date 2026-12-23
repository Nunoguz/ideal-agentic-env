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
