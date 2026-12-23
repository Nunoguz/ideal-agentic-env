using System.Net;
using System.Text;
using Fixture.Api.Webhooks;
using Microsoft.AspNetCore.Http;

namespace Fixture.Api.Tests;

/// <summary>Signatures and outgoing addresses, without a database: the code of stack-dotnet's service-feature reference.</summary>
public sealed class WebhookTests
{
    private const long At = 1_800_000_000;
    private static readonly byte[] Body = Encoding.UTF8.GetBytes("""{"type":"order.paid"}""");
    private static readonly string Secret = "whsec_" + Convert.ToBase64String(Enumerable.Repeat((byte)1, 24).ToArray());
    private static readonly string Other = "whsec_" + Convert.ToBase64String(Enumerable.Repeat((byte)2, 24).ToArray());

    private static string? Verify(string[]? secrets = null, byte[]? body = null, long seconds = At, string id = "msg_1", string? signature = null) =>
        WebhookSignature.Verify(secrets ?? [Secret], new HeaderDictionary
        {
            ["webhook-id"] = id,
            ["webhook-timestamp"] = "1800000000",
            ["webhook-signature"] = signature ?? "v2a,x " + WebhookSignature.Sign(Secret, "msg_1", At, Body),
        }, body ?? Body, DateTimeOffset.FromUnixTimeSeconds(seconds));

    [Fact]
    public void Accepts_a_fresh_signature_and_both_secrets_during_a_change()
    {
        // Computed with OpenSSL.
        Assert.Equal("v1,Yj19w04/OoWZ8ain1DyhGEHxOD/sPbxICkO1q1/qd3A=", WebhookSignature.Sign(Secret, "msg_1", At, Body));
        Assert.Equal("msg_1", Verify());
        Assert.Equal("msg_1", Verify([Other, Secret]));
        Assert.Equal("msg_1", Verify(seconds: At + 300));
    }

    [Fact]
    public void Refuses_everything_else()
    {
        Assert.Null(Verify([Other]));
        Assert.Null(Verify(body: Encoding.UTF8.GetBytes("""{"type": "order.paid"}""")));
        Assert.Null(Verify(id: "msg_2"));
        Assert.Null(Verify(id: ""));
        Assert.Null(Verify(seconds: At + 301));
        Assert.Null(Verify(seconds: At - 301));
        Assert.Null(Verify(signature: ""));
        Assert.Null(Verify(signature: "v1,"));
        Assert.Throws<InvalidOperationException>(() => Verify([""]));
    }

    [Theory]
    [InlineData("127.0.0.1", false)]
    [InlineData("10.1.2.3", false)]
    [InlineData("172.31.0.1", false)]
    [InlineData("169.254.169.254", false)]
    [InlineData("::1", false)]
    [InlineData("fd00::1", false)]
    [InlineData("::ffff:10.0.0.1", false)]
    [InlineData("64:ff9b::a00:1", false)]
    [InlineData("2002:a00:1::", false)]
    [InlineData("8.8.8.8", true)]
    [InlineData("172.32.0.1", true)]
    [InlineData("2606:4700:4700::1111", true)]
    public void Knows_public_addresses(string address, bool expected) => Assert.Equal(expected, PublicOnlyHandler.IsPublic(IPAddress.Parse(address)));

    [Theory]
    [InlineData("https://localhost/")]
    [InlineData("https://127.0.0.1/")]
    [InlineData("https://2130706433/")]
    [InlineData("https://[::ffff:10.0.0.1]/")]
    public async Task Never_connects_to_an_address_inside_the_network(string url)
    {
        using var client = new HttpClient(PublicOnlyHandler.Create());
        var error = await Assert.ThrowsAsync<HttpRequestException>(() => client.GetAsync(new Uri(url), TestContext.Current.CancellationToken));
        Assert.Contains("Not a public address", error.ToString(), StringComparison.Ordinal);
    }
}
