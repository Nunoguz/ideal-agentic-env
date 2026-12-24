using System.Collections.Concurrent;
using System.Net;
using System.Net.Sockets;
using System.Text;
using Fixture.Api.Jobs;
using Fixture.Api.Mail;
using MailKit.Security;

namespace Fixture.Api.Tests;

/// <summary>A small SMTP server without TLS: it keeps the messages, and answers `RCPT TO` and the message as a test wants.</summary>
public sealed class SmtpServer : IDisposable
{
    private readonly TcpListener listener = new(IPAddress.Loopback, 0);

    public ConcurrentQueue<string> Received { get; } = new();

    public string Recipient { get; set; } = "250 ok";

    public string Content { get; set; } = "250 ok";

    public int Port => ((IPEndPoint)listener.LocalEndpoint).Port;

    public SmtpServer()
    {
        listener.Start();
        _ = Task.Run(async () =>
        {
            while (true) _ = Talk(await listener.AcceptTcpClientAsync());
        });
    }

    private async Task Talk(TcpClient client)
    {
        using var _ = client;
        using var reader = new StreamReader(client.GetStream(), Encoding.UTF8);
        Task Answer(string text) => client.GetStream().WriteAsync(Encoding.UTF8.GetBytes(text + "\r\n")).AsTask();
        StringBuilder? data = null;
        await Answer("220 test");
        while (await reader.ReadLineAsync() is { } line)
        {
            if (data is not null && line != ".") data.Append(line).Append('\n');
            else if (data is not null)
            {
                Received.Enqueue(data.ToString());
                data = null;
                await Answer(Content);
            }
            else if (line.StartsWith("RCPT TO", StringComparison.OrdinalIgnoreCase)) await Answer(Recipient);
            else if (line == "DATA")
            {
                data = new StringBuilder();
                await Answer("354 go");
            }
            else await Answer(line == "STARTTLS" ? "502 no TLS here" : "250 ok");
        }
    }

    public void Dispose() => listener.Dispose();
}

public sealed class MailerTests : IDisposable
{
    private static readonly CancellationToken Ct = TestContext.Current.CancellationToken;
    private static readonly MailMessage Message = new("ada@example.test", "Your order", "Hello", "<p>Hello</p>");
    private readonly Job job = new() { Kind = "mail", Payload = "{}" };
    private readonly SmtpServer server = new();

    public void Dispose() => server.Dispose();

    private Task Send(MailMessage message, SecureSocketOptions security = SecureSocketOptions.None) =>
        new Mailer(new MailSettings("127.0.0.1", server.Port, "no-reply@shop.example", security)).SendAsync(job, message, Ct);

    [Fact]
    public async Task A_message_has_text_and_html_and_the_jobs_id_in_every_attempt()
    {
        await Send(Message);
        await Send(Message); // the second attempt of the same job
        Assert.Equal(2, server.Received.Count);
        Assert.All(server.Received, data =>
        {
            foreach (var part in new[] { $"Message-Id: <{job.Id}@shop.example>", "Auto-Submitted: auto-generated", "multipart/alternative", "To: ada@example.test" })
                Assert.Contains(part, data, StringComparison.OrdinalIgnoreCase);
        });
    }

    [Theory]
    [InlineData("a@x.test, b@x.test")]
    [InlineData("a@x.test\r\nBcc: b@x.test")]
    [InlineData("a@x.test\n")]
    [InlineData("Eve <a@x.test>")]
    [InlineData("a@x.test;b@x.test")]
    [InlineData("g: a@x.test;")]
    [InlineData("nobody")]
    public async Task An_address_cannot_add_recipients(string to)
    {
        await Assert.ThrowsAsync<PermanentJobException>(() => Send(Message with { To = to }));
        Assert.Empty(server.Received);
    }

    [Fact]
    public async Task A_subject_cannot_add_headers()
    {
        await Assert.ThrowsAsync<PermanentJobException>(() => Send(Message with { Subject = "Hi\r\nBcc: b@x.test" }));
        Assert.Empty(server.Received);
    }

    [Fact]
    public async Task A_refusal_for_good_ends_the_job_and_a_refusal_for_now_is_tried_again()
    {
        server.Recipient = "550 no such user ada@example.test";
        Assert.Equal("Refused with 550.", (await Assert.ThrowsAsync<PermanentJobException>(() => Send(Message))).Message);
        server.Recipient = "451 try later ada@example.test";
        Assert.Equal("Not sent: 451.", (await Assert.ThrowsAsync<InvalidOperationException>(() => Send(Message))).Message);
        server.Recipient = "250 ok";
        server.Content = "554 content refused";
        await Assert.ThrowsAsync<PermanentJobException>(() => Send(Message));
    }

    [Fact]
    public async Task Nothing_is_sent_without_tls_except_to_this_machine()
    {
        await Assert.ThrowsAsync<NotSupportedException>(() => Send(Message, SecureSocketOptions.StartTls));
        Assert.Empty(server.Received);
        foreach (var security in new[] { SecureSocketOptions.None, SecureSocketOptions.Auto, SecureSocketOptions.StartTlsWhenAvailable })
            Assert.Throws<ArgumentException>(() => new Mailer(new MailSettings("mail.example", 25, "a@shop.example", security)));
    }
}
