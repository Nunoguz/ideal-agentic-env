using System.Buffers.Text;
using System.Security.Claims;
using System.Security.Cryptography;
using System.Text;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Fixture.Api.Auth;

/// <summary>One row per signed-in browser. The key itself is only in the browser's cookie.</summary>
public sealed record SessionRow(string KeyHash, string UserId, byte[] Ticket, DateTimeOffset CreatedAt, DateTimeOffset ExpiresAt);

/// <summary>Implement with the project's database (a singleton: use IDbContextFactory).</summary>
public interface ISessionRows
{
    Task SaveAsync(SessionRow row, CancellationToken ct);
    Task<SessionRow?> FindAsync(string keyHash, CancellationToken ct);
    Task DeleteAsync(string keyHash, CancellationToken ct);
    Task DeleteAllOfAsync(string userId, CancellationToken ct);
}

/// <summary>Keeps cookie sessions on the server, so that sign-out and "end all sessions" really end them.</summary>
public sealed class ServerSessions(ISessionRows rows, TimeProvider clock) : ITicketStore
{
    public static readonly TimeSpan AbsoluteLimit = TimeSpan.FromDays(90);

    public Task<string> StoreAsync(AuthenticationTicket ticket) => StoreAsync(ticket, CancellationToken.None);

    public async Task<string> StoreAsync(AuthenticationTicket ticket, CancellationToken cancellationToken)
    {
        var key = Base64Url.EncodeToString(RandomNumberGenerator.GetBytes(32));
        await rows.SaveAsync(ToRow(key, ticket, clock.GetUtcNow()), cancellationToken);
        return key;
    }

    public Task RenewAsync(string key, AuthenticationTicket ticket) => RenewAsync(key, ticket, CancellationToken.None);

    public async Task RenewAsync(string key, AuthenticationTicket ticket, CancellationToken cancellationToken)
    {
        // Sliding expiration renews a session. It never brings back an ended one or hands it to another user.
        var row = await rows.FindAsync(Hash(key), cancellationToken);
        if (row is null || row.UserId != UserId(ticket)) throw new InvalidOperationException("Sign out before signing in as another user.");
        await rows.SaveAsync(ToRow(key, ticket, row.CreatedAt), cancellationToken);
    }

    public Task<AuthenticationTicket?> RetrieveAsync(string key) => RetrieveAsync(key, CancellationToken.None);

    public async Task<AuthenticationTicket?> RetrieveAsync(string key, CancellationToken cancellationToken)
    {
        var row = await rows.FindAsync(Hash(key), cancellationToken);
        var now = clock.GetUtcNow();
        if (row is null || row.ExpiresAt <= now || row.CreatedAt + AbsoluteLimit <= now) return null;
        return TicketSerializer.Default.Deserialize(row.Ticket);
    }

    public Task RemoveAsync(string key) => RemoveAsync(key, CancellationToken.None);

    public Task RemoveAsync(string key, CancellationToken cancellationToken) => rows.DeleteAsync(Hash(key), cancellationToken);

    /// <summary>After a password change or reset, a removed second factor or a blocked account.</summary>
    public Task EndAllAsync(string userId, CancellationToken ct) => rows.DeleteAllOfAsync(userId, ct);

    private static SessionRow ToRow(string key, AuthenticationTicket ticket, DateTimeOffset createdAt) =>
        new(Hash(key), UserId(ticket), TicketSerializer.Default.Serialize(ticket), createdAt, ticket.Properties.ExpiresUtc ?? createdAt.AddHours(12));

    private static string UserId(AuthenticationTicket ticket) =>
        ticket.Principal.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new InvalidOperationException("The ticket has no user id.");

    private static string Hash(string key) => Convert.ToHexString(SHA256.HashData(Encoding.UTF8.GetBytes(key)));
}
