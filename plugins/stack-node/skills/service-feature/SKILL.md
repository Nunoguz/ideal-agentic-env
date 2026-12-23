---
name: service-feature
description: Build a security-sensitive feature of a Node (Fastify or NestJS) service with reviewed patterns and attack tests - sign-in and accounts (sessions, cookies, refresh tokens, OAuth and OpenID Connect, password reset, passkeys, MFA), webhooks and idempotency, file uploads. Use when asked to add, change or review login, sign-up, sessions, tokens, a webhook, safe retries or file upload in a Node backend.
---

# Build a service feature

| Topic | Read |
| --- | --- |
| Sign-in, sessions, tokens, password reset, passkeys, second factor | `references/auth.md`, then `references/auth-stack.md` |
| Receiving or sending webhooks, `Idempotency-Key`, effects that must happen once | `references/webhooks.md`, then `references/webhooks-stack.md` |
| File uploads and downloads | `references/uploads.md`, then `references/uploads-stack.md` |

1. **Look first.** Find what the project has: the library, the tables, the ADRs. Extend it; replace a working mechanism only
   when it breaks a rule of the reference, and say which one.
2. **Decide.** Fill in the reference's decision table with the owner. Ask only what the code does not answer. Record the
   result as an ADR, and update the threat model (governance `threat-model`).
3. **Build** with the code in the stack's reference. New tables go through a migration (`data-sql`). Secrets come from the
   environment, never from the repository.
4. **Test.** Go through the reference's test list and write each test that applies. Name the ones that do not apply and why.
5. **Prove it.** `node scripts/verify.mjs --full`. Report which tests of the list exist, and what still needs a real provider or device.
