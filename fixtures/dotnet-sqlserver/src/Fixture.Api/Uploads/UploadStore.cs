using System.Security.Cryptography;
using Microsoft.Net.Http.Headers;

namespace Fixture.Api.Uploads;

public sealed record StoredFile(Guid Id, string Type, long Size, string Sha256);

/// <summary>Answer with this status: 413 (too large) or 415 (type not accepted).</summary>
public sealed class UploadRefusedException(int status) : Exception(status == 413 ? "The file is too large." : "This type of file is not accepted.")
{
    public int Status { get; } = status;
}

/// <summary>Stores uploads in a folder outside the web root, under random ids.</summary>
public sealed class UploadStore(string folder)
{
    /// <summary>The type by content, or null. Extend the list only with types that cannot carry scripts.</summary>
    public static string? DetectType(ReadOnlySpan<byte> head) =>
        head.StartsWith((ReadOnlySpan<byte>)[0x89, (byte)'P', (byte)'N', (byte)'G', 0x0D, 0x0A, 0x1A, 0x0A]) ? "image/png"
        : head.StartsWith((ReadOnlySpan<byte>)[0xFF, 0xD8, 0xFF]) ? "image/jpeg"
        : head.Length >= 12 && head.StartsWith("RIFF"u8) && head[8..].StartsWith("WEBP"u8) ? "image/webp"
        : head.StartsWith("%PDF-"u8) ? "application/pdf"
        : null;

    /// <summary>Whatever goes wrong, no part of the file stays.</summary>
    public async Task<StoredFile> SaveAsync(Stream source, long maxBytes, IReadOnlyCollection<string> types, CancellationToken ct)
    {
        var id = Guid.NewGuid();
        var partial = Path.Combine(folder, $"{id:N}.partial");
        try
        {
            using var hash = IncrementalHash.CreateHash(HashAlgorithmName.SHA256);
            var buffer = new byte[81920];
            long size = 0;
            string? type;
            await using (var target = new FileStream(partial, FileMode.CreateNew, FileAccess.Write))
            {
                var read = await source.ReadAtLeastAsync(buffer, 12, throwOnEndOfStream: false, ct);
                type = DetectType(buffer.AsSpan(0, read));
                if (type is null || !types.Contains(type)) throw new UploadRefusedException(415);
                while (read > 0)
                {
                    size += read;
                    if (size > maxBytes) throw new UploadRefusedException(413);
                    hash.AppendData(buffer, 0, read);
                    await target.WriteAsync(buffer.AsMemory(0, read), ct);
                    read = await source.ReadAsync(buffer, ct);
                }
            }
            File.Move(partial, PathOf(id));
            return new StoredFile(id, type, size, Convert.ToHexString(hash.GetHashAndReset()));
        }
        catch
        {
            File.Delete(partial);
            throw;
        }
    }

    public Stream Open(Guid id) => new FileStream(PathOf(id), FileMode.Open, FileAccess.Read, FileShare.Read);

    public void Delete(Guid id) => File.Delete(PathOf(id));

    /// <summary>Response headers for a stored file. `name` is what the user called it.</summary>
    public static void SetDownloadHeaders(HttpResponse response, string type, string name)
    {
        var disposition = new ContentDispositionHeaderValue("attachment");
        disposition.SetHttpFileName(name);
        response.ContentType = type;
        response.Headers.ContentDisposition = disposition.ToString();
        response.Headers.XContentTypeOptions = "nosniff";
        response.Headers.ContentSecurityPolicy = "default-src 'none'; sandbox";
        response.Headers.CacheControl = "private, no-store";
    }

    private string PathOf(Guid id) => Path.Combine(folder, id.ToString("N"));
}
