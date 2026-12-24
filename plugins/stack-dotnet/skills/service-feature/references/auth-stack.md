# Sign-in in ASP.NET Core

Read `auth.md` first: it holds the decisions, the rules and the test list. The two C# files below are compiled and
tested by this plugin's CI (.NET 10); only the database behind `ISessionRows` is left to the project.

## Libraries

| Need | Use |
| --- | --- |
| Accounts, passwords, reset links, second factor, passkeys | ASP.NET Core Identity (passkeys since .NET 10) |
| Sign-in with a provider | `Microsoft.AspNetCore.Authentication.OpenIdConnect` |
| Access tokens of another issuer | `Microsoft.AspNetCore.Authentication.JwtBearer` with `Authority` and `Audience` |
| Issuing tokens to other clients | An identity provider. Do not build one; Identity's own bearer tokens are for a simple first-party client |

## Server-side sessions

The cookie of ASP.NET Core holds the whole ticket by default. Signing out then removes it from the browser, but a copy
works until it expires. A session store fixes that.

```csharp file=dotnet-sqlserver/src/Fixture.Api/Auth/ServerSessions.cs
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
```

```csharp file=dotnet-sqlserver/src/Fixture.Api/Auth/SessionAuth.cs
using System.Security.Claims;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Authentication.Cookies;

namespace Fixture.Api.Auth;

public static class SessionAuth
{
    public const string Scheme = CookieAuthenticationDefaults.AuthenticationScheme;

    public static IServiceCollection AddSessionAuth(this IServiceCollection services)
    {
        services.AddSingleton<ServerSessions>();
        services.AddAuthentication(Scheme).AddCookie(o =>
        {
            o.Cookie.Name = "__Host-session";
            o.Cookie.SecurePolicy = CookieSecurePolicy.Always;
            o.Cookie.HttpOnly = true;
            o.Cookie.SameSite = SameSiteMode.Lax;
            o.Cookie.Path = "/";
            o.ExpireTimeSpan = TimeSpan.FromDays(14); // the idle limit
            o.SlidingExpiration = true;
            // An API answers with a status, never with a redirect to a page.
            o.Events.OnRedirectToLogin = c => { c.Response.StatusCode = StatusCodes.Status401Unauthorized; return Task.CompletedTask; };
            o.Events.OnRedirectToAccessDenied = c => { c.Response.StatusCode = StatusCodes.Status403Forbidden; return Task.CompletedTask; };
        });
        services.AddOptions<CookieAuthenticationOptions>(Scheme).Configure<ServerSessions>((o, s) => o.SessionStore = s);
        // Closed by default; a public endpoint says AllowAnonymous().
        services.AddAuthorizationBuilder().SetFallbackPolicy(new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder(Scheme).RequireAuthenticatedUser().Build());
        return services;
    }

    /// <summary>
    /// Signs in with a new session key. The cookie handler renews the key it read earlier in the request, even after
    /// SignOutAsync, so a session that an attacker planted in the browser would become the victim's. A handler from a
    /// new scope, without the old cookie, cannot do that.
    /// </summary>
    public static async Task SignInFreshAsync(this HttpContext context, ClaimsPrincipal user)
    {
        await context.SignOutAsync(Scheme);
        context.Request.Headers.Cookie = default;
        var original = context.RequestServices;
        await using var scope = original.CreateAsyncScope();
        context.RequestServices = scope.ServiceProvider;
        try
        {
            await context.SignInAsync(Scheme, user);
        }
        finally
        {
            context.RequestServices = original;
        }
    }

    /// <summary>Refuses changes that another site starts. Before UseAuthentication. `ownOrigin` comes from the configuration.</summary>
    public static IApplicationBuilder UseCrossSiteCheck(this IApplicationBuilder app, string ownOrigin) => app.Use(async (context, next) =>
    {
        var request = context.Request;
        var safe = HttpMethods.IsGet(request.Method) || HttpMethods.IsHead(request.Method) || HttpMethods.IsOptions(request.Method);
        var site = request.Headers["Sec-Fetch-Site"].ToString();
        var own = site.Length > 0 ? site is "same-origin" or "none" : request.Headers.Origin == ownOrigin;
        // A client that sends its own Authorization header is not a browser form or a foreign page.
        if (safe || own || request.Headers.Authorization.Count > 0) await next(context);
        else context.Response.StatusCode = StatusCodes.Status403Forbidden;
    });
}
```

- Order: `UseCrossSiteCheck`, `UseAuthentication`, `UseAuthorization`.
- Behind a proxy, configure `ForwardedHeadersOptions` with the proxy's address, or the app thinks it runs on HTTP.
- Share the Data Protection keys between instances and keep them over a deploy (`PersistKeysToDbContext` or a protected
  folder). Otherwise every deploy signs everybody out.
- `ISessionRows` with EF Core: one table with `KeyHash` as the key and an index on `UserId`; `DeleteAllOfAsync` is one
  `ExecuteDeleteAsync`. A job deletes expired rows.
- The ticket holds the claims from sign-in. When a role changes, end the user's sessions.

## With ASP.NET Core Identity

- Set the same cookie options and the session store on `IdentityConstants.ApplicationScheme` (`ConfigureApplicationCookie`
  for the options), and sign in with a fresh key as in `SignInFreshAsync`, but with that scheme.
- Password options: `RequiredLength = 15` (8 only when every account has a second factor), and turn off `RequireDigit`,
  `RequireLowercase`, `RequireUppercase` and `RequireNonAlphanumeric`. Add an `IPasswordValidator` with the local list of
  common passwords.
- Raise `PasswordHasherOptions.IterationCount` to the OWASP value for PBKDF2-HMAC-SHA512 (220,000 on 2026-12-23). Old hashes are
  replaced at the next sign-in.
- `PasswordSignInAsync` with `lockoutOnFailure: true` and a short lockout, next to `AddRateLimiter` on the route.
- Reset links: set `DataProtectionTokenProviderOptions.TokenLifespan` (the default is one day). A reset changes the
  security stamp, so the link works once; call `EndAllAsync` too.
- `MapIdentityApi` is quick, but it also opens `/register`. Map only what the product needs, and give each route a policy.

## OpenID Connect

```csharp
services.AddAuthentication(SessionAuth.Scheme).AddOpenIdConnect(o =>
{
    o.Authority = configuration["Oidc:Authority"];
    o.ClientId = configuration["Oidc:ClientId"];
    o.ClientSecret = configuration["Oidc:ClientSecret"]; // user-secrets or the secret store, never appsettings
    o.ResponseType = "code";
    o.UsePkce = true;
    o.MapInboundClaims = false; // "sub" stays "sub"
    o.SaveTokens = false;
});
```

The handler checks `state`, `nonce` and the ID token. In `OnTicketReceived` look the account up by issuer and `sub`, and
replace the principal with your own user id as `ClaimTypes.NameIdentifier`. Check a return path with `Url.IsLocalUrl`.
This block is not covered by the CI test; prove it against the project's provider.

## Tests

`WebApplicationFactory` or `TestServer` with a fake `TimeProvider` for the limits. For "every route is closed" read the
endpoints from `EndpointDataSource` and call each one without a cookie.
