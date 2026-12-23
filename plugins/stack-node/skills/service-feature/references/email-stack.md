# Transactional e-mail in Node

Read `email.md` first: it holds the decisions, the rules and the test list. The file is compiled in strict mode and tested against a small SMTP server.

```ts file=node-next/apps/api/src/mail.ts
import nodemailer from "nodemailer";
import { type Job, PermanentError } from "./jobs.ts";

export interface MailConfig {
  /** `smtp://127.0.0.1:1025` in development (Mailpit), `smtps://…` or `smtp://…:587` with a user in production. */
  smtpUrl: string;
  /** A verified domain with SPF, DKIM and DMARC. */
  from: string;
  /** Only this may be sent without TLS, to a machine that delivers nothing. */
  insecureLocal?: boolean;
}
export interface Message { to: string; subject: string; text: string; html: string }

const ENTITIES: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };
/** Fills an HTML template: every value is escaped. Use it only for text and quoted attributes. */
export const html = (strings: TemplateStringsArray, ...values: (string | number)[]) =>
  strings.reduce((all, s, i) => all + s + (i < values.length ? String(values[i]).replace(/[&<>"']/g, (c) => ENTITIES[c]!) : ""), "");

export function createMailer(config: MailConfig) {
  const url = new URL(config.smtpUrl);
  const local = url.hostname === "127.0.0.1" || url.hostname === "localhost";
  if (config.insecureLocal && !local) throw new Error("mail without TLS goes only to this machine");
  const transport = nodemailer.createTransport({
    host: url.hostname,
    port: Number(url.port || (url.protocol === "smtps:" ? 465 : 587)),
    secure: url.protocol === "smtps:",
    requireTLS: !config.insecureLocal, // otherwise a server without STARTTLS gets everything in plain text
    auth: url.username ? { user: decodeURIComponent(url.username), pass: decodeURIComponent(url.password) } : undefined,
    connectionTimeout: 5000, greetingTimeout: 5000, socketTimeout: 10_000,
    disableFileAccess: true, disableUrlAccess: true, // a template value can never attach a file of this server
  });
  const domain = config.from.split("@").at(-1)!.replace(/>$/, "");

  /** Sends one job's message. The job's id is the Message-ID, so that a repeat can be recognized as one. */
  return async function send(job: Job, message: Message) {
    // An address list or a line break here would add recipients or headers.
    if (!/^[^\s@,;:<>()"\\[\]]+@[^\s@,;:<>()"\\[\]]+$/.test(message.to)) throw new PermanentError("the address is not valid");
    if (/[\r\n]/.test(message.subject)) throw new PermanentError("the subject has a line break");
    try {
      await transport.sendMail({
        from: config.from, to: { name: "", address: message.to }, subject: message.subject, text: message.text, html: message.html,
        messageId: `<${job.id}@${domain}>`,
        headers: { "Auto-Submitted": "auto-generated" }, // no answers from vacation responders
      });
    } catch (error) {
      const { responseCode, command } = error as { responseCode?: number; command?: string };
      // 5xx for the recipient or the content: the next try gets the same answer. For our sign-in or sender it is our mistake: try again
      // until somebody has repaired it. The server's text can hold the address, so it is not kept.
      if (responseCode && responseCode >= 500 && (command === "RCPT TO" || command === "DATA")) throw new PermanentError(`refused with ${responseCode}`);
      throw new Error(`not sent: ${responseCode ?? (error as { code?: string }).code ?? "unknown"}`);
    }
  };
}
```

## Use

A handler of `jobs-stack.md`: load the order and the address by id, throw `PermanentError` when they are gone, build the message in the recipient's
language with `` html`…` ``, and call `send(job, message)`. `html` protects text and quoted attributes. It does not check the address in an `href`: build
links from the configured host only.

In development: Mailpit in Docker, `smtp://127.0.0.1:1025` and `insecureLocal: true`. Never set that by `NODE_ENV`: a forgotten variable would then turn
TLS off.

The test server to copy is in `fixtures/node-next/apps/api/test/mail.test.ts` of the marketplace repository.
