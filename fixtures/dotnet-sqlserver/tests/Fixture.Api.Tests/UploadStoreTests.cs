using System.Security.Cryptography;
using System.Text;
using Fixture.Api.Uploads;
using Microsoft.AspNetCore.Http;

namespace Fixture.Api.Tests;

/// <summary>Uploads without a database: the code of stack-dotnet's service-feature reference.</summary>
public sealed class UploadStoreTests : IDisposable
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;
    private static readonly byte[] Png = [0x89, .. "PNG\r\n"u8, 0x1A, 0x0A, .. new byte[200_000]];
    private readonly DirectoryInfo folder = Directory.CreateTempSubdirectory("iae-uploads-");

    public void Dispose() => folder.Delete(recursive: true);

    private Task<StoredFile> Save(byte[] bytes, long max = 1_000_000, params string[] types) =>
        new UploadStore(folder.FullName).SaveAsync(new Trickle(bytes), max, types.Length > 0 ? types : ["image/png", "image/jpeg", "image/webp", "application/pdf"], Ct);

    [Fact]
    public async Task Stores_the_file_under_a_random_id()
    {
        var file = await Save(Png, Png.Length);
        Assert.Equal(("image/png", (long)Png.Length, Convert.ToHexString(SHA256.HashData(Png))), (file.Type, file.Size, file.Sha256));
        Assert.Equal(file.Id.ToString("N"), Assert.Single(folder.GetFiles()).Name);
        var store = new UploadStore(folder.FullName);
        await using (var stream = store.Open(file.Id)) Assert.Equal(Png.Length, stream.Length);
        store.Delete(file.Id);
        Assert.Empty(folder.GetFiles());
    }

    [Theory]
    [InlineData("<html><script>1</script>")]
    [InlineData("<svg xmlns='http://www.w3.org/2000/svg'/>")]
    [InlineData("RIFF1234WAVEfmt ")]
    [InlineData("%PD")]
    [InlineData("")]
    public async Task Refuses_other_content_and_leaves_nothing(string content)
    {
        var error = await Assert.ThrowsAsync<UploadRefusedException>(() => Save(Encoding.UTF8.GetBytes(content)));
        Assert.Equal(415, error.Status);
        Assert.Empty(folder.GetFiles());
    }

    [Fact]
    public async Task Refuses_one_byte_too_many_and_a_type_this_feature_does_not_take()
    {
        Assert.Equal(413, (await Assert.ThrowsAsync<UploadRefusedException>(() => Save(Png, Png.Length - 1))).Status);
        Assert.Equal(415, (await Assert.ThrowsAsync<UploadRefusedException>(() => Save(Png, types: "application/pdf"))).Status);
        Assert.Empty(folder.GetFiles());
    }

    [Theory]
    [InlineData("a\r\nSet-Cookie: x=1.pdf")]
    [InlineData("x\".html")]
    [InlineData("fatura şubat.pdf")]
    public void A_file_name_cannot_break_out_of_the_header(string name)
    {
        var response = new DefaultHttpContext().Response;
        UploadStore.SetDownloadHeaders(response, "application/pdf", name);
        var header = response.Headers.ContentDisposition.ToString();
        Assert.StartsWith("attachment; filename=", header, StringComparison.Ordinal);
        Assert.All(header, c => Assert.InRange(c, ' ', '~'));
        Assert.DoesNotContain("x\".html", header, StringComparison.Ordinal);
        Assert.Equal("nosniff", response.Headers.XContentTypeOptions);
        Assert.Contains("sandbox", response.Headers.ContentSecurityPolicy.ToString(), StringComparison.Ordinal);
    }

    /// <summary>Gives a few bytes at a time, as a network does.</summary>
    private sealed class Trickle(byte[] bytes) : MemoryStream(bytes)
    {
        public override ValueTask<int> ReadAsync(Memory<byte> buffer, CancellationToken cancellationToken = default) =>
            base.ReadAsync(buffer[..Math.Min(buffer.Length, Position < 20 ? 5 : 4096)], cancellationToken);
    }
}
