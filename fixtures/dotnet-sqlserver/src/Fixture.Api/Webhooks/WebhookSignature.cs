using System.Globalization;
using System.Security.Cryptography;
using System.Text;

namespace Fixture.Api.Webhooks;

/// <summary>Standard Webhooks, symmetric signatures.</summary>
public static class WebhookSignature
{
    private static readonly TimeSpan Tolerance = TimeSpan.FromMinutes(5);

    /// <summary>The value of the webhook-signature header.</summary>
    public static string Sign(string secret, string id, long timestamp, ReadOnlySpan<byte> rawBody)
    {
        using var hmac = IncrementalHash.CreateHMAC(HashAlgorithmName.SHA256, KeyOf(secret));
        hmac.AppendData(Encoding.UTF8.GetBytes(string.Create(CultureInfo.InvariantCulture, $"{id}.{timestamp}.")));
        hmac.AppendData(rawBody);
        return "v1," + Convert.ToBase64String(hmac.GetHashAndReset());
    }

    /// <summary>The event id when the request is genuine and recent, otherwise null. Pass both secrets during a change.</summary>
    public static string? Verify(IEnumerable<string> secrets, IHeaderDictionary headers, ReadOnlySpan<byte> rawBody, DateTimeOffset now)
    {
        var id = headers["webhook-id"].ToString();
        if (id.Length == 0 || !long.TryParse(headers["webhook-timestamp"], NumberStyles.None, CultureInfo.InvariantCulture, out var sentAt)) return null;
        if (Math.Abs(now.ToUnixTimeSeconds() - sentAt) > Tolerance.TotalSeconds) return null;
        var given = headers["webhook-signature"].ToString().Split(' ');
        foreach (var secret in secrets)
        {
            var expected = Encoding.UTF8.GetBytes(Sign(secret, id, sentAt, rawBody));
            if (given.Any(s => CryptographicOperations.FixedTimeEquals(Encoding.UTF8.GetBytes(s), expected))) return id;
        }
        return null;
    }

    private static byte[] KeyOf(string secret)
    {
        var key = Convert.FromBase64String(secret.StartsWith("whsec_", StringComparison.Ordinal) ? secret[6..] : secret);
        return key.Length >= 24 ? key : throw new InvalidOperationException("A webhook secret has at least 24 bytes.");
    }
}
