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
