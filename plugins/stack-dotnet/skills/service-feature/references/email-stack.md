# Transactional e-mail in ASP.NET Core

Read `email.md` first: it holds the decisions, the rules and the test list. The file is compiled by this plugin's CI and tested against a small SMTP server.

`System.Net.Mail.SmtpClient` is not for new code: it knows no modern TLS options, and Microsoft recommends MailKit.

```csharp file=dotnet-sqlserver/src/Fixture.Api/Mail/Mailer.cs
using System.Text.RegularExpressions;
using Fixture.Api.Jobs;
using MailKit;
using MailKit.Net.Smtp;
using MailKit.Security;
using MimeKit;

namespace Fixture.Api.Mail;

/// <param name="Security">StartTls (587) or SslOnConnect (465). None is only for a mail catcher on this machine.</param>
/// <param name="From">An address of a verified domain with SPF, DKIM and DMARC.</param>
public sealed record MailSettings(string Host, int Port, string From, SecureSocketOptions Security = SecureSocketOptions.StartTls, string? UserName = null, string? Password = null);

/// <param name="Html">From a template that escapes its values (Razor, or HtmlEncoder.Default.Encode).</param>
public sealed record MailMessage(string To, string Subject, string Text, string Html);

/// <summary>Sends the message of one job. Call it from a job handler, never from a request or inside a transaction.</summary>
public sealed partial class Mailer
{
    private readonly MailSettings settings;

    public Mailer(MailSettings settings)
    {
        // Auto and StartTlsWhenAvailable send everything in plain text when the server, or somebody in between, offers no TLS.
        if (settings.Security is not (SecureSocketOptions.StartTls or SecureSocketOptions.SslOnConnect) && settings.Host is not ("localhost" or "127.0.0.1"))
            throw new ArgumentException("Mail without TLS goes only to this machine.", nameof(settings));
        this.settings = settings;
    }

    [GeneratedRegex("""^[^\s@,;:<>()"\\\[\]]+@[^\s@,;:<>()"\\\[\]]+\z""")]
    private static partial Regex OneAddress { get; }

    public async Task SendAsync(Job job, MailMessage message, CancellationToken ct)
    {
        // An address list or a line break here would add recipients or headers.
        if (!OneAddress.IsMatch(message.To)) throw new PermanentJobException("The address is not valid.");
        if (message.Subject.AsSpan().ContainsAny('\r', '\n')) throw new PermanentJobException("The subject has a line break.");
        using var mime = new MimeMessage();
        mime.From.Add(new MailboxAddress("", settings.From));
        mime.To.Add(new MailboxAddress("", message.To));
        mime.Subject = message.Subject;
        mime.Body = new BodyBuilder { TextBody = message.Text, HtmlBody = message.Html }.ToMessageBody();
        mime.MessageId = $"{job.Id}@{settings.From.Split('@')[^1]}"; // the job's id, so that a repeat can be recognized as one
        mime.Headers.Add(HeaderId.AutoSubmitted, "auto-generated"); // no answers from vacation responders
        using var smtp = new SmtpClient { Timeout = 10_000 };
        try
        {
            await smtp.ConnectAsync(settings.Host, settings.Port, settings.Security, ct);
            if (settings.UserName is not null) await smtp.AuthenticateAsync(settings.UserName, settings.Password ?? "", ct);
            await smtp.SendAsync(new SendRequest(mime), ct);
        }
        catch (SmtpCommandException e) when ((int)e.StatusCode >= 500 && e.ErrorCode is SmtpErrorCode.RecipientNotAccepted or SmtpErrorCode.MessageNotAccepted)
        {
            // The next try gets the same answer. The server's text can hold the address, so neither error keeps it.
            throw new PermanentJobException($"Refused with {(int)e.StatusCode}.");
        }
        catch (SmtpCommandException e)
        {
            throw new InvalidOperationException($"Not sent: {(int)e.StatusCode}.");
        }
        // The server has the message now. A failed goodbye must not send it a second time.
        try { await smtp.DisconnectAsync(true, ct); }
        catch (Exception e) when (e is IOException or OperationCanceledException or SmtpProtocolException) { }
    }
}
```

## Use

- `builder.Services.AddSingleton(new Mailer(settings))` with settings from the configuration, validated at the start; the password from the environment.
- An `IJobHandler` (`jobs-stack.md`) loads the data by id, builds the message and calls `mailer.SendAsync(job, message, ct)`.
- Templates: Razor components with `HtmlRenderer` escape every value. In a string, `HtmlEncoder.Default.Encode`. An interpolated string does not escape.
- The message's language is a `CultureInfo` you pass: a job has no request, and `CurrentCulture` is the server's.
- In development Mailpit in Docker, port 1025, `SecureSocketOptions.None`. The constructor refuses that for any other machine.
