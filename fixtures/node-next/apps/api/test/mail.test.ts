import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { once } from "node:events";
import { type AddressInfo, createServer, type Server } from "node:net";
import { createInterface } from "node:readline";
import { PermanentError } from "../src/jobs.ts";
import { createMailer, html } from "../src/mail.ts";

/** A small SMTP server without TLS: it keeps the messages, and answers `RCPT TO` and the message as a test wants. */
const received: { to: string[]; data: string }[] = [];
let rcpt = "250 ok";
let accepted = "250 ok";
let server: Server;
let smtpUrl: string;
before(async () => {
  server = createServer((socket) => {
    let to: string[] = [];
    let data: string[] | null = null;
    socket.on("error", () => {});
    socket.write("220 test\r\n");
    createInterface({ input: socket }).on("line", (line) => {
      const answer = (text: string) => socket.write(`${text}\r\n`);
      if (data) {
        if (line !== ".") return void data.push(line);
        received.push({ to, data: data.join("\n") });
        data = null;
        return answer(accepted);
      }
      const command = line.toUpperCase();
      if (command.startsWith("EHLO")) return answer("250 test");
      if (command === "STARTTLS") return answer("502 no TLS here");
      if (command.startsWith("RCPT TO")) { to.push(line.slice(8).replace(/[<>]/g, "")); return answer(rcpt); }
      if (command === "DATA") { data = []; return answer("354 go"); }
      if (command === "QUIT") return void socket.end("221 bye\r\n");
      if (command.startsWith("MAIL")) to = [];
      return answer("250 ok");
    });
  }).listen(0, "127.0.0.1");
  await once(server, "listening");
  smtpUrl = `smtp://127.0.0.1:${(server.address() as AddressInfo).port}`;
});
after(() => server.close());
beforeEach(() => { received.length = 0; rcpt = accepted = "250 ok"; });

const job = { id: "0c8a5b0e-0000-4000-8000-000000000001", kind: "mail", payload: {}, attempts: 1 };
const message = { to: "ada@example.test", subject: "Your order", text: "Hello", html: "<p>Hello</p>" };
const send = (change: Partial<typeof message> = {}) => createMailer({ smtpUrl, from: "Shop <no-reply@shop.example>", insecureLocal: true })(job, { ...message, ...change });

test("a message has text and HTML, and the job's id as its Message-ID", async () => {
  await send();
  await send(); // the second attempt of the same job
  assert.equal(received.length, 2);
  for (const { to, data } of received) {
    assert.deepEqual(to, ["ada@example.test"]);
    assert.match(data, /^Message-ID: <0c8a5b0e-0000-4000-8000-000000000001@shop\.example>$/m);
    assert.match(data, /^Auto-Submitted: auto-generated$/im);
    assert.match(data, /multipart\/alternative/);
  }
});

test("an address or a subject cannot add recipients or headers", async () => {
  for (const to of ["a@x.test, b@x.test", "a@x.test\r\nBcc: b@x.test", "Eve <a@x.test>", "a@x.test;b@x.test", "nobody", "g: a@x.test;"]) await assert.rejects(send({ to }), PermanentError, to);
  await assert.rejects(send({ subject: "Hi\r\nBcc: b@x.test" }), PermanentError);
  assert.equal(received.length, 0);
});

test("values in a template are text", () => {
  assert.equal(html`<a title="${'"x'}">${"<img src=x onerror=1> & 'co'"}</a>`, '<a title="&quot;x">&lt;img src=x onerror=1&gt; &amp; &#39;co&#39;</a>');
});

test("a refusal for good ends the job, a refusal for now is tried again, and the error has no address", async () => {
  rcpt = "550 no such user ada@example.test";
  await assert.rejects(send(), (e: Error) => e instanceof PermanentError && !e.message.includes("ada"));
  rcpt = "451 try later ada@example.test";
  await assert.rejects(send(), (e: Error) => !(e instanceof PermanentError) && !e.message.includes("ada"));
  rcpt = "250 ok";
  accepted = "554 content refused";
  await assert.rejects(send(), PermanentError);
});

test("a server that is away is tried again", async () => {
  await assert.rejects(createMailer({ smtpUrl: "smtp://127.0.0.1:1", from: "a@shop.example", insecureLocal: true })(job, message), (e: Error) => !(e instanceof PermanentError));
});

test("nothing is sent without TLS, except to this machine when the configuration says so", async () => {
  await assert.rejects(createMailer({ smtpUrl, from: "a@shop.example" })(job, message));
  assert.equal(received.length, 0);
  assert.throws(() => createMailer({ smtpUrl: "smtp://mail.example:25", from: "a@shop.example", insecureLocal: true }));
});
