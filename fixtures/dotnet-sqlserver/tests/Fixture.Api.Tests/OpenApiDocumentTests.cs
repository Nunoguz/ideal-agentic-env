using Microsoft.AspNetCore.Mvc.Testing;

namespace Fixture.Api.Tests;

/// <summary>Writes the OpenAPI document the API serves, so the committed copy is always the real one.</summary>
public sealed class OpenApiDocumentTests(WebApplicationFactory<Program> factory) : IClassFixture<WebApplicationFactory<Program>>
{
    [Fact]
    public async Task Writes_the_committed_document()
    {
        var ct = TestContext.Current.CancellationToken;
        var json = await factory.CreateClient().GetStringAsync("/openapi/v1.json", ct);
        Assert.Contains("\"/api/items\"", json, StringComparison.Ordinal);
        await File.WriteAllTextAsync(Path.Combine(RepositoryRoot(), "openapi.json"), json.ReplaceLineEndings("\n") + "\n", ct);
    }

    private static string RepositoryRoot()
    {
        var dir = new DirectoryInfo(AppContext.BaseDirectory);
        while (dir is not null && dir.GetFiles("*.slnx").Length == 0) dir = dir.Parent;
        return dir?.FullName ?? throw new InvalidOperationException("No solution file above the test output.");
    }
}
