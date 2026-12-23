# Webhooks and repeated requests in ASP.NET Core

Read `webhooks.md` first: it holds the decisions, the rules and the test list. The C# files below are compiled and tested by
this plugin's CI (.NET 10, EF Core, SQL Server).

## One effect per key

```csharp file=dotnet-sqlserver/src/Fixture.Api/Webhooks/Once.cs
using System.Security.Cryptography;
using Fixture.Api.Items;
using Microsoft.Data.SqlClient;
using Microsoft.EntityFrameworkCore;

namespace Fixture.Api.Webhooks;

/// <summary>One processed request. The primary key is (Scope, RequestKey), with a case-sensitive collation.</summary>
public sealed class OnceKey
{
    public required string Scope { get; set; }

    public required string RequestKey { get; set; }

    public required string Fingerprint { get; set; }

    public int? Status { get; set; }

    public string? Body { get; set; }

    public DateTimeOffset CreatedAt { get; set; }

    public static void Configure(ModelBuilder modelBuilder) => modelBuilder.Entity<OnceKey>(e =>
    {
        e.ToTable("OnceKeys");
        e.HasKey(k => new { k.Scope, k.RequestKey });
        e.Property(k => k.Scope).HasMaxLength(200).UseCollation("Latin1_General_100_BIN2");
        e.Property(k => k.RequestKey).HasMaxLength(200).UseCollation("Latin1_General_100_BIN2");
        e.Property(k => k.Fingerprint).HasMaxLength(64);
        e.HasIndex(k => k.CreatedAt);
    });
}

public sealed record Answer(int Status, string Body);

public enum OnceKind { First, Repeat, Mismatch }

public sealed record OnceResult(OnceKind Kind, Answer? Answer);

/// <summary>Runs work once per key: the key, the effect and the answer are in one transaction.</summary>
public sealed class Once(FixtureDbContext db, TimeProvider clock)
{
    public static string Fingerprint(ReadOnlySpan<byte> rawBody) => Convert.ToHexString(SHA256.HashData(rawBody));

    /// <summary>`work` uses the same DbContext, saves its changes and starts no transaction of its own.</summary>
    public Task<OnceResult> RunAsync(string scope, string key, string fingerprint, Func<CancellationToken, Task<Answer>> work, CancellationToken ct) =>
        db.Database.CreateExecutionStrategy().ExecuteAsync(async token =>
        {
            db.ChangeTracker.Clear(); // the strategy may run this block again
            await using var transaction = await db.Database.BeginTransactionAsync(token);
            try
            {
                // A second request with the same key waits here until the first has committed or rolled back.
                await db.Database.ExecuteSqlAsync(
                    $"INSERT INTO OnceKeys (Scope, RequestKey, Fingerprint, CreatedAt) VALUES ({scope}, {key}, {fingerprint}, {clock.GetUtcNow()})", token);
            }
            catch (SqlException e) when (e.Number is 2627 or 2601)
            {
                var known = await db.Set<OnceKey>().AsNoTracking().SingleAsync(k => k.Scope == scope && k.RequestKey == key, token);
                return known.Fingerprint == fingerprint && known.Status is int status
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
```

Call `OnceKey.Configure(modelBuilder)` in `OnModelCreating`, add a migration and register `Once` as scoped. On PostgreSQL a
failed insert ends the transaction: use `INSERT … ON CONFLICT DO NOTHING` and the affected-row count, without the collation.

## Signatures

```csharp file=dotnet-sqlserver/src/Fixture.Api/Webhooks/WebhookSignature.cs
using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Fixture.Api.Webhooks;

/// <summary>Standard Webhooks, symmetric signatures.</summary>
public static class WebhookSignature
{
    private static readonly TimeSpan Tolerance = TimeSpan.FromMinutes(5);

    /// <summary>The value of the webhook-signature header.</summary>
    public static string Sign(string secret, string id, long timestamp, ReadOnlySpan<byte> rawBody)
    {
        using var hmac = IncrementalHash.CreateHMAC(HashAlgorithmName.SHA256, KeyOf(secret));
        hmac.AppendData(Encoding.UTF8.GetBytes(string.Create(CultureInfo.InvariantCulture, $"{id}.{timestamp}.")));
        hmac.AppendData(rawBody);
        return "v1," + Convert.ToBase64String(hmac.GetHashAndReset());
    }

    /// <summary>The event id when the request is genuine and recent, otherwise null. Pass both secrets during a change.</summary>
    public static string? Verify(IEnumerable<string> secrets, IHeaderDictionary headers, ReadOnlySpan<byte> rawBody, DateTimeOffset now)
    {
        var id = headers["webhook-id"].ToString();
        if (id.Length == 0 || !long.TryParse(headers["webhook-timestamp"], NumberStyles.None, CultureInfo.InvariantCulture, out var sentAt)) return null;
        if (Math.Abs(now.ToUnixTimeSeconds() - sentAt) > Tolerance.TotalSeconds) return null;
        var given = headers["webhook-signature"].ToString().Split(' ');
        foreach (var secret in secrets)
        {
            var expected = Encoding.UTF8.GetBytes(Sign(secret, id, sentAt, rawBody));
            if (given.Any(s => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(s), expected))) return id;
        }
        return null;
    }

    private static byte[] KeyOf(string secret)
    {
        var key = Convert.FromBase64String(secret.StartsWith("whsec_", StringComparison.Ordinal) ? secret[6..] : secret);
        return key.Length >= 24 ? key : throw new InvalidOperationException("A webhook secret has at least 24 bytes.");
    }
}
```

## Receiving

```csharp
app.MapPost("/webhooks/partner", async (HttpRequest request, Once once, IOptions<PartnerOptions> options, TimeProvider clock, CancellationToken ct) =>
{
    using var buffer = new MemoryStream();
    await request.Body.CopyToAsync(buffer, ct); // the raw bytes, before any parsing
    var raw = buffer.ToArray();
    if (WebhookSignature.Verify(options.Value.WebhookSecrets, request.Headers, raw, clock.GetUtcNow()) is not { } id) return Results.Unauthorized();
    await once.RunAsync("partner", id, Once.Fingerprint(raw), async token => { /* save for the worker */ return new Answer(204, ""); }, ct);
    return Results.NoContent();
}).AllowAnonymous().WithMetadata(new RequestSizeLimitAttribute(1_000_000));
```

- With `UseCrossSiteCheck` from the sign-in reference, exempt this path: a server sends no `Origin`.
  `app.UseWhen(c => !c.Request.Path.StartsWithSegments("/webhooks"), a => a.UseCrossSiteCheck(origin));`
- For `Idempotency-Key` the scope is `user:<id>:<operation>`; `Mismatch` becomes 422. Refuse keys over 200 characters with 400.
- The worker for slow work and outgoing webhooks is a `BackgroundService` that reads the outbox table.

## Sending to an address a customer gave

```csharp file=dotnet-sqlserver/src/Fixture.Api/Webhooks/PublicOnlyHandler.cs
using System.Net;
using System.Net.Sockets;

namespace Fixture.Api.Webhooks;

/// <summary>An HTTP handler for addresses that customers choose: it connects only to public addresses, without redirects.</summary>
public static class PublicOnlyHandler
{
    private static readonly IPNetwork[] Special4 =
    [
        .. new[]
        {
            "0.0.0.0/8", "10.0.0.0/8", "100.64.0.0/10", "127.0.0.0/8", "169.254.0.0/16", "172.16.0.0/12", "192.0.0.0/24", "192.0.2.0/24",
            "192.88.99.0/24", "192.168.0.0/16", "198.18.0.0/15", "198.51.100.0/24", "203.0.113.0/24", "224.0.0.0/3",
        }.Select(n => IPNetwork.Parse(n)),
    ];

    private static readonly IPNetwork Global6 = IPNetwork.Parse("2000::/3");

    // Teredo and 6to4 can carry a private IPv4 address.
    private static readonly IPNetwork[] Special6 = [.. new[] { "2001::/23", "2001:db8::/32", "2002::/16", "3fff::/20" }.Select(n => IPNetwork.Parse(n))];

    public static bool IsPublic(IPAddress address)
    {
        if (address.IsIPv4MappedToIPv6) address = address.MapToIPv4();
        return address.AddressFamily == AddressFamily.InterNetwork
            ? !Special4.Any(n => n.Contains(address))
            : Global6.Contains(address) && !Special6.Any(n => n.Contains(address));
    }

    public static SocketsHttpHandler Create() => new()
    {
        AllowAutoRedirect = false,
        UseProxy = false,
        ConnectTimeout = TimeSpan.FromSeconds(5),
        // Resolve, check and connect in one place: the checked address is the one that is used.
        ConnectCallback = async (context, ct) =>
        {
            var addresses = await Dns.GetHostAddressesAsync(context.DnsEndPoint.Host, ct);
            if (addresses.Length == 0 || !addresses.All(IsPublic)) throw new HttpRequestException("Not a public address.");
            var socket = new Socket(SocketType.Stream, ProtocolType.Tcp) { NoDelay = true };
            try
            {
                await socket.ConnectAsync(addresses, context.DnsEndPoint.Port, ct);
                return new NetworkStream(socket, ownsSocket: true);
            }
            catch
            {
                socket.Dispose();
                throw;
            }
        },
    };
}
```

Register it for one named client: `AddHttpClient("webhooks").ConfigurePrimaryHttpMessageHandler(PublicOnlyHandler.Create)`, with
`Timeout` at 10 seconds. Refuse everything but `https` before the call.
