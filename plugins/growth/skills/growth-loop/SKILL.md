---
name: growth-loop
description: Design activation, retention, referral, sharing and paywall loops that respect the user - define the first value moment and its events, audit the first-run journey with Maestro or Playwright, diagnose retention, write docs/growth/loops.md with guardrail metrics, and implement with the honest growth UX rules. Use when the user asks how to keep users coming back, improve retention or onboarding, add a referral or invite program, place a paywall, or build a recap.
---

# Growth loops

Growth comes in order: measure activation, make the product findable and convincing, measure the money and retention
funnel, then scale reach. Each loop has a guardrail metric next to the one it moves. Follow
`.claude/rules/growth/growth-ux.md`; mechanics that pressure or mislead users are rejected, whatever they promise.

## 1. The first value moment

Find or define it with the user (a habit logged three days in a row, the first game finished, the first invoice sent),
and the events that show it. If the project has governance's tracking plan (`docs/analytics/tracking-plan.md`), add the
events there with no personal data in their properties; if not, write them into `docs/growth/loops.md` (name
`object_action`, when it fires, properties, no personal data) and note that they belong in a tracking plan.
Without this, stop: nothing below can be measured.

## 2. Activation audit (native tools)

Drive the first run from a fresh install or sign-up to the first value moment with the tools the project has: a Maestro
flow tagged `activation` on mobile (`stack-mobile`'s `e2e-flow` conventions), Playwright on the web. Count screens, taps,
required fields, permission prompts and waits. Record the baseline in `docs/growth/loops.md`, cut steps (ask later,
pre-fill, defer sign-up), and re-run after each change. The flow stays as a regression test for onboarding.

## 3. Retention diagnosis

Compare D1, D7 and D30 for users who reached the first value moment and users who did not. When retention drops, check
the release, crash and ANR rates and performance before changing any mechanic.

## 4. Write `docs/growth/loops.md`

The plan goes into this file, not only into the chat: it is a document, so write it also when the user wants no code
changed. One section per loop (activation, habit, referral or invite, sharing, paywall): trigger, action, value delivered, the
events that measure each step, the primary metric and the guardrails (unsubscribes, refunds, complaints, uninstalls).

## 5. Implement

- Habit and retention: `references/retention.md`. Referral and invites: `references/referral.md` (rewards granted on the
  server after a qualifying action, from an idempotent ledger, with self-referral and duplicate-account limits).
- Paywalls and pricing: `references/monetization.md`; server-side entitlement follows `stack-node`'s `billing.md`.
- Lifecycle email and push: `references/messaging.md`.
- Claims about what works: grade them with `references/sources.md` before repeating them.

## 6. Decide with evidence

Propose each change as an experiment (the `experiment` skill) when traffic allows; otherwise as a measured rollout
behind a flag, with the guardrails watched. Never promise an uplift.
