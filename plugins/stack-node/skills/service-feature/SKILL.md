---
name: service-feature
description: Build a feature of a Node (Fastify or NestJS) service that must survive attacks and failures, with reviewed patterns and tests - sign-in and accounts (sessions, tokens, OAuth, password reset, passkeys, MFA), webhooks and idempotency, file uploads, background jobs and outbox, cache (Redis), transactional e-mail, live updates (SSE, WebSocket). Use when asked to add, change or review one of these in a Node backend.
---

# Build a service feature

| Topic | Read |
| --- | --- |
| Sign-in, sessions, tokens, password reset, passkeys, second factor | `references/auth.md`, then `references/auth-stack.md` |
| Receiving or sending webhooks, `Idempotency-Key`, effects that must happen once | `references/webhooks.md`, then `references/webhooks-stack.md` |
| File uploads and downloads | `references/uploads.md`, then `references/uploads-stack.md` |
| Work after the answer: jobs, schedules, retries, outbox | `references/jobs.md`, then `references/jobs-stack.md` |
| Cache, Redis | `references/cache.md`, then `references/cache-stack.md` |
| E-mail to one person: confirmation, reset link, receipt | `references/email.md`, then `references/email-stack.md`; it needs the jobs |
| Live updates, notifications on the page, WebSocket | `references/realtime.md`, then `references/realtime-stack.md` |

1. **Look first.** Find what the project has: the library, the tables, the ADRs. Extend it; replace a working mechanism only
   when it breaks a rule of the reference, and say which one.
2. **Decide.** Fill in the reference's decision table with the owner. Ask only what the code does not answer. Record the
   result as an ADR, and update the threat model (governance `threat-model`).
3. **Build** with the code in the stack's reference. New tables go through a migration (`data-sql`). Secrets come from the
   environment, never from the repository.
4. **Test.** Go through the reference's test list and write each test that applies. Name the ones that do not apply and why.
5. **Prove it.** `node scripts/verify.mjs --full`. Report which tests of the list exist, and what still needs a real provider or device.
