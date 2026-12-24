using System.Net;
using System.Text.Json;
using System.Text.Json.Nodes;
using System.Text.RegularExpressions;

namespace Fixture.Api.Tests;

/// <summary>Who may call an endpoint. <paramref name="Action"/> as in the OpenAPI document: "GET /api/orders/{id}".</summary>
/// <param name="Expect">The users of the access matrix (null for nobody signed in) and the status each one gets.</param>
/// <param name="Body">A valid body, so that a refusal comes from the permission and not from the validation.</param>
public sealed record AccessRule(string Action, (string? User, HttpStatusCode Status)[] Expect, object? Body = null);

/// <summary>Who may do what, as requests. An empty list is the passing test.</summary>
public static partial class AbuseMatrix
{
    public delegate Task<HttpResponseMessage> Send(HttpMethod method, string path, string? user, object? body = null);

    /// <param name="create">Creates a record of the owner and returns its id. Called for every request.</param>
    /// <param name="read">Reads that record, to see whether a refused request changed it all the same.</param>
    public static async Task<List<string>> FindAbuseAsync(Send send, IEnumerable<AccessRule> rules, Func<Task<string>> create, Func<string, Task<object?>> read)
    {
        var found = new List<string>();
        foreach (var (action, expect, body) in rules)
        {
            var (method, path) = Split(action);
            foreach (var (user, status) in expect)
            {
                var id = await create();
                var before = JsonSerializer.Serialize(await read(id));
                using var reply = await send(method, Parameter().Replace(path, id), user, body);
                var who = $"{action} as {user ?? "nobody"}";
                if (reply.StatusCode != status) found.Add($"{who}: {(int)reply.StatusCode} instead of {(int)status}");
                if ((int)status >= 400 && JsonSerializer.Serialize(await read(id)) != before) found.Add($"{who}: the record changed");
            }
        }
        return found;
    }

    /// <summary>Operations of the OpenAPI document that no rule covers: a new endpoint fails until somebody decides who may call it.</summary>
    public static List<string> Uncovered(JsonNode document, IEnumerable<AccessRule> rules, params string[] open)
    {
        var known = rules.Select(r => r.Action).Concat(open).ToHashSet(StringComparer.Ordinal);
        return [.. document["paths"]!.AsObject()
            .SelectMany(p => p.Value!.AsObject().Where(o => o.Key is "get" or "post" or "put" or "patch" or "delete").Select(o => $"{o.Key.ToUpperInvariant()} {p.Key}"))
            .Where(action => !known.Contains(action))];
    }

    /// <summary>Sends each field that a client must not set, one at a time, with a valid body. It must be refused (4xx) or have no effect.</summary>
    /// <param name="stored">Reads the created record where every column shows, not only those of the answer.</param>
    public static async Task<List<string>> FindExtraFieldsAsync(Send send, string action, string user, JsonObject valid, JsonObject extra, Func<HttpResponseMessage, Task<JsonNode?>> stored)
    {
        var found = new List<string>();
        var (method, path) = Split(action);
        foreach (var (field, value) in extra)
        {
            var body = valid.DeepClone().AsObject();
            body[field] = value?.DeepClone();
            using var reply = await send(method, path, user, body);
            if ((int)reply.StatusCode >= 500) found.Add($"{action} with \"{field}\": {(int)reply.StatusCode}");
            if (reply.IsSuccessStatusCode && JsonNode.DeepEquals((await stored(reply))?[field], value)) found.Add($"{action}: a client can set \"{field}\"");
        }
        return found;
    }

    private static (HttpMethod Method, string Path) Split(string action) => (new HttpMethod(action.Split(' ')[0]), action.Split(' ')[1]);

    [GeneratedRegex(@"\{\w+\}")]
    private static partial Regex Parameter();
}
