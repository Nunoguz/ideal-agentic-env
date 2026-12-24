using System.Security.Cryptography;
using Fixture.Api.Infrastructure;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Fixture.Api.Webhooks;

/// <summary>One processed request. The primary key is (Scope, RequestKey), with a case-sensitive collation.</summary>
public sealed class OnceKey
{
    public required string Scope { get; set; }

    public required string RequestKey { get; set; }

    public required string RequestHash { get; set; }

    public int? Status { get; set; }

    public string? Body { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public static void Configure(ModelBuilder modelBuilder) => modelBuilder.Entity<OnceKey>(e =>
    {
        e.ToTable("OnceKeys");
        e.HasKey(k => new { k.Scope, k.RequestKey });
        e.Property(k => k.Scope).HasMaxLength(200).UseCollation("Latin1_General_100_BIN2");
        e.Property(k => k.RequestKey).HasMaxLength(200).UseCollation("Latin1_General_100_BIN2");
        e.Property(k => k.RequestHash).HasMaxLength(64);
        e.HasIndex(k => k.CreatedAt);
    });
}

public sealed record Answer(int Status, string Body);

public enum OnceKind { First, Repeat, Mismatch }

public sealed record OnceResult(OnceKind Kind, Answer? Answer);

/// <summary>Runs work once per key: the key, the effect and the answer are in one transaction.</summary>
public sealed class Once(FixtureDbContext db, TimeProvider clock)
{
    public static string HashOf(ReadOnlySpan<byte> rawBody) => Convert.ToHexString(SHA256.HashData(rawBody));

    /// <summary>`work` uses the same DbContext, saves its changes and starts no transaction of its own.</summary>
    public Task<OnceResult> RunAsync(string scope, string key, string requestHash, Func<CancellationToken, Task<Answer>> work, CancellationToken ct) =>
        db.Database.CreateExecutionStrategy().ExecuteAsync(async token =>
        {
            db.ChangeTracker.Clear(); // the strategy may run this block again
            await using var transaction = await db.Database.BeginTransactionAsync(token);
            try
            {
                // A second request with the same key waits here until the first has committed or rolled back.
                await db.Database.ExecuteSqlAsync(
                    $"INSERT INTO OnceKeys (Scope, RequestKey, RequestHash, CreatedAt) VALUES ({scope}, {key}, {requestHash}, {clock.GetUtcNow()})", token);
            }
            catch (SqlException e) when (e.Number is 2627 or 2601)
            {
                var known = await db.Set<OnceKey>().AsNoTracking().SingleAsync(k => k.Scope == scope && k.RequestKey == key, token);
                return known.RequestHash == requestHash && known.Status is int status
                    ? new OnceResult(OnceKind.Repeat, new Answer(status, known.Body ?? ""))
                    : new OnceResult(OnceKind.Mismatch, null);
            }
            var answer = await work(token);
            if (answer.Status >= 500) throw new InvalidOperationException("A failed request is not stored."); // rolls back
            await db.Set<OnceKey>().Where(k => k.Scope == scope && k.RequestKey == key)
                .ExecuteUpdateAsync(s => s.SetProperty(k => k.Status, answer.Status).SetProperty(k => k.Body, answer.Body), token);
            await transaction.CommitAsync(token);
            return new OnceResult(OnceKind.First, answer);
        }, ct);
}
