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
