using System.Collections.Concurrent;
using System.Net;
using System.Net.Http.Json;
using System.Security.Claims;
using System.Text.Encodings.Web;
using System.Text.Json;
using System.Text.Json.Nodes;
using Microsoft.AspNetCore.Authentication;
using Microsoft.AspNetCore.Builder;
using Microsoft.AspNetCore.Hosting;
using Microsoft.AspNetCore.Http;
using Microsoft.AspNetCore.TestHost;
using Microsoft.Extensions.DependencyInjection;
using Microsoft.Extensions.Logging;
using Microsoft.Extensions.Options;

namespace Fixture.Api.Tests;

/// <summary>The abuse tests of appsec's reference, on a small service with one hole at a time. No database.</summary>
public sealed class AbuseTests
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;

    private static readonly AccessRule[] Rules =
    [
        new("GET /orders/{id}", [("ada", HttpStatusCode.OK), ("bob", HttpStatusCode.NotFound), (null, HttpStatusCode.Unauthorized)]),
        new("PATCH /orders/{id}", [("ada", HttpStatusCode.OK), ("bob", HttpStatusCode.NotFound), (null, HttpStatusCode.Unauthorized)], new { note = "changed" }),
        new("GET /admin/orders", [("root", HttpStatusCode.OK), ("ada", HttpStatusCode.Forbidden), (null, HttpStatusCode.Unauthorized)]),
    ];

    [Theory]
    [InlineData("none")]
    [InlineData("read", "GET /orders/{id} as bob: 200 instead of 404")]
    [InlineData("change", "PATCH /orders/{id} as bob: 200 instead of 404", "PATCH /orders/{id} as bob: the record changed")]
    [InlineData("changes-then-refuses", "PATCH /orders/{id} as bob: the record changed")]
    [InlineData("admin", "GET /admin/orders as ada: 200 instead of 403")]
    [InlineData("anonymous", "GET /admin/orders as ada: 200 instead of 403", "GET /admin/orders as nobody: 200 instead of 401")]
    public async Task Finds_a_planted_hole(string hole, params string[] expected)
    {
        await using var service = await Service.StartAsync(hole);
        Assert.Equal(expected, await AbuseMatrix.FindAbuseAsync(service.Send, Rules, () => Task.FromResult(service.Add("ada", "own")), id => Task.FromResult<object?>(service.Rows[id])));
    }

    [Theory]
    [InlineData("none")]
    [InlineData("extra-field", "POST /orders: a client can set \"ownerId\"", "POST /orders: a client can set \"paid\"")]
    public async Task Finds_a_planted_mass_assignment(string hole, params string[] expected)
    {
        await using var service = await Service.StartAsync(hole);
        var found = await AbuseMatrix.FindExtraFieldsAsync(service.Send, "POST /orders", "ada", new JsonObject { ["note"] = "n" }, new JsonObject { ["ownerId"] = "bob", ["paid"] = true },
            async reply => JsonSerializer.SerializeToNode(service.Rows[(await reply.Content.ReadFromJsonAsync<Order>(Ct))!.Id], JsonSerializerOptions.Web));
        Assert.Equal(expected, found);
    }

    [Fact]
    public void Finds_an_endpoint_that_nobody_decided_about()
    {
        var document = JsonNode.Parse("""{ "paths": { "/orders/{id}": { "get": {}, "delete": {}, "parameters": [] }, "/health": { "get": {} } } }""")!;
        Assert.Equal(["DELETE /orders/{id}"], AbuseMatrix.Uncovered(document, Rules, "GET /health"));
    }

    public sealed record Order(string Id, string OwnerId, string Note, bool Paid);

    private sealed record NewOrder(string Note, string? OwnerId, bool Paid);

    private sealed class Service(WebApplication app) : IAsyncDisposable
    {
        public ConcurrentDictionary<string, Order> Rows { get; } = new();

        public string Add(string owner, string note, bool paid = false)
        {
            var order = new Order(Guid.NewGuid().ToString(), owner, note, paid);
            Rows[order.Id] = order;
            return order.Id;
        }

        public async Task<HttpResponseMessage> Send(HttpMethod method, string path, string? user, object? body = null)
        {
            using var request = new HttpRequestMessage(method, path);
            if (user is not null) request.Headers.Add(HeaderAuth.Header, user);
            if (body is not null) request.Content = JsonContent.Create(body, body.GetType());
            return await app.GetTestClient().SendAsync(request, Ct);
        }

        public static async Task<Service> StartAsync(string hole)
        {
            var builder = WebApplication.CreateBuilder();
            builder.WebHost.UseTestServer();
            builder.Services.AddAuthentication(HeaderAuth.Header).AddScheme<AuthenticationSchemeOptions, HeaderAuth>(HeaderAuth.Header, null);
            builder.Services.AddAuthorizationBuilder().AddPolicy("admin", p => p.RequireRole("admin"))
                .SetFallbackPolicy(new Microsoft.AspNetCore.Authorization.AuthorizationPolicyBuilder().RequireAuthenticatedUser().Build());
            var app = builder.Build();
            app.UseAuthentication();
            app.UseAuthorization();
            var service = new Service(app);

            app.MapPost("/orders", (NewOrder order, ClaimsPrincipal user) =>
            {
                var id = hole == "extra-field" ? service.Add(order.OwnerId ?? user.Identity!.Name!, order.Note, order.Paid) : service.Add(user.Identity!.Name!, order.Note);
                return Results.Created($"/orders/{id}", service.Rows[id]);
            });
            app.MapGet("/orders/{id}", (string id, ClaimsPrincipal user) =>
                service.Rows.TryGetValue(id, out var order) && (order.OwnerId == user.Identity!.Name || hole == "read") ? Results.Ok(order) : Results.NotFound());
            app.MapPatch("/orders/{id}", (string id, NewOrder change, ClaimsPrincipal user) =>
            {
                if (!service.Rows.TryGetValue(id, out var order)) return Results.NotFound();
                var own = order.OwnerId == user.Identity!.Name;
                if (own || hole is "change" or "changes-then-refuses") service.Rows[id] = order with { Note = change.Note };
                return own || hole == "change" ? Results.Ok(service.Rows[id]) : Results.NotFound();
            });
            var admin = app.MapGet("/admin/orders", () => service.Rows.Count);
            if (hole == "anonymous") admin.AllowAnonymous();
            else if (hole != "admin") admin.RequireAuthorization("admin");

            await app.StartAsync(Ct);
            return service;
        }

        public ValueTask DisposeAsync() => app.DisposeAsync();
    }

    /// <summary>Signs in whoever the header names. Only for tests.</summary>
    private sealed class HeaderAuth(IOptionsMonitor<AuthenticationSchemeOptions> options, ILoggerFactory logger, UrlEncoder encoder) : AuthenticationHandler<AuthenticationSchemeOptions>(options, logger, encoder)
    {
        public const string Header = "X-Test-User";

        protected override Task<AuthenticateResult> HandleAuthenticateAsync()
        {
            var user = Request.Headers[Header].ToString();
            if (user.Length == 0) return Task.FromResult(AuthenticateResult.NoResult());
            var identity = new ClaimsIdentity([new Claim(ClaimTypes.Name, user), new Claim(ClaimTypes.Role, user == "root" ? "admin" : "member")], Header);
            return Task.FromResult(AuthenticateResult.Success(new AuthenticationTicket(new ClaimsPrincipal(identity), Header)));
        }
    }
}
