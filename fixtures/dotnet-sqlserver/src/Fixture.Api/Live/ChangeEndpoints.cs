using System.Net.ServerSentEvents;
using System.Runtime.CompilerServices;
using System.Security.Claims;
using Microsoft.AspNetCore.Http.HttpResults;

namespace Fixture.Api.Live;

public sealed class LiveOptions
{
    /// <summary>Proxies close silent connections.</summary>
    public TimeSpan Heartbeat { get; set; } = TimeSpan.FromSeconds(20);

    /// <summary>Then the page connects again by itself, and its session is checked again: a sign-out takes effect.</summary>
    public TimeSpan MaxAge { get; set; } = TimeSpan.FromMinutes(15);

    public int PerUser { get; set; } = 10;
}

public static class ChangeEndpoints
{
    public static RouteHandlerBuilder MapChanges(this IEndpointRouteBuilder app, LiveOptions options) =>
        app.MapGet("/api/changes", Results<ServerSentEventsResult<string>, StatusCodeHttpResult> (ClaimsPrincipal user, Changes changes, HttpContext context, IHostApplicationLifetime service) =>
        {
            var subscription = changes.Subscribe(user.FindFirstValue(ClaimTypes.NameIdentifier) ?? throw new InvalidOperationException("The route needs a signed-in user."), options.PerUser);
            if (subscription is null) return TypedResults.StatusCode(StatusCodes.Status429TooManyRequests);
            context.Response.RegisterForDispose(subscription);
            context.Response.Headers["X-Accel-Buffering"] = "no"; // nginx would hold the events back
            // ApplicationStopping: the server waits for its requests, and this one would never end by itself.
            return TypedResults.ServerSentEvents(Events(subscription, options, service.ApplicationStopping, context.RequestAborted));
        }).RequireAuthorization();

    private static async IAsyncEnumerable<SseItem<string>> Events(Changes.Subscription subscription, LiveOptions options, CancellationToken stopping, [EnumeratorCancellation] CancellationToken ct)
    {
        using var end = CancellationTokenSource.CreateLinkedTokenSource(stopping, ct);
        end.CancelAfter(options.MaxAge * (0.9 + (Random.Shared.NextDouble() / 10)));
        // Whatever changed while the page was away.
        yield return new SseItem<string>(Changes.All, "changed") { ReconnectionInterval = TimeSpan.FromSeconds(2) };
        await foreach (var topic in subscription.ReadAsync(options.Heartbeat, end.Token))
            yield return topic is null ? new SseItem<string>("", "heartbeat") : new SseItem<string>(topic, "changed");
    }
}
