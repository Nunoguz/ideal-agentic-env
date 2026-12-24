# Transactional e-mail

Messages that one person expects because of something they did: a confirmation, a reset link, a receipt. The stack's own file, `email-stack.md`,
has the code. Newsletters are another matter: they need consent, an unsubscribe link and their own sender domain (`growth`, governance).

## 1. Decide first

| Question | Default |
| --- | --- |
| Who delivers? | A provider with SMTP, so that changing it changes only settings. Never a mail server of your own |
| Which sender? | A subdomain only for these messages (`mail.example.com`), so that a newsletter's bad reputation does not stop reset links |
| Which languages? | The recipient's saved language, not the one of the request that started it |
| What does it cost? | Ask the owner before opening an account. Providers' free tiers are often enough for transactional mail |

## 2. The domain

SPF and DKIM as the provider says, and DMARC (`_dmarc` TXT). Start with `p=none` and an address for the reports, then `quarantine`, then `reject`.
Without them Gmail, Yahoo and Outlook refuse or hide the messages. Prove it with a message to each and the `Authentication-Results` header.

## 3. Rules

- **Send from a job, never from a request** (`jobs.md`). The mail server is slow or away exactly when many people sign up, and inside a transaction
  a message cannot be taken back.
- **A message can arrive twice.** The job's id is the `Message-ID`, so that a repeat can be recognized. Give it to the provider's API as the
  idempotency key when it has one.
- **An address from a form can carry more recipients or headers** (`a@x.com, b@x.com`, a line break). Accept exactly one address, and no line break in the subject.
- **Every value in the HTML is escaped,** names too. A name such as `<a href=…>` otherwise turns your message into somebody's phishing.
- **Text and HTML, both.** Links go to a fixed host from the configuration, never from the request's `Host` header: with a forged one, your reset
  link leads to an attacker.
- **TLS is required, not tried.** "STARTTLS when available" sends everything in plain text when somebody removes the offer.
- **Time limits** for connecting, reading and writing.
- **A 5xx for the recipient or the content is final; everything else is tried again,** also a wrong password of ours.
- **Bounces and complaints come back by webhook** (`webhooks.md`). Stop sending to that address, and show it in the account.
- **No secrets and little personal data in the message.** Mailboxes are shared, forwarded and searched. A reset link works once and for a short time (`auth.md`).
- **The log has the job's id and the result, not the address.**
- **A form that sends mail to any address is a weapon** against others: a limit per address, per account and per network, and the same answer whether
  the account exists or not.
- **Development and staging cannot reach real people:** a mail catcher (Mailpit) or an allowlist of recipients.

## 4. Tests the project keeps

Against a small SMTP server inside the test:

- [ ] The message has text and HTML, the right language, and the fixed host in every link.
- [ ] Address lists, line breaks and names with an address are refused.
- [ ] A name with HTML in it is shown as text.
- [ ] 550 ends the job, 451 and a connection that fails try it again, and neither error contains the address.
- [ ] A server without TLS gets nothing.
- [ ] The same job twice has the same `Message-ID`.
