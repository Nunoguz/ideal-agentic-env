---
name: tracking-plan
description: Define what to measure without leaking personal data - docs/analytics/tracking-plan.md with one row per event (object_action name, when it fires, typed properties, personal data flag), pseudonymous ids, consent where required, and any personal property added to the data inventory. Use when the user asks which events to track, for an analytics or event plan, or to add analytics to a feature.
argument-hint: "[feature or flow]"
---

# Tracking plan

Analytics events are personal data processing once they can be tied to a person. The plan decides what is measured
before any SDK call is written, and keeps personal data out by default.

## 1. Start from the question

Ask what decision the data supports (activation, retention, a funnel, a feature's adoption). Track the events that
answer it, not everything. A spec in `docs/specs/` or a growth loop in `docs/growth/loops.md` may already name the
outcome and its measure.

## 2. Write `docs/analytics/tracking-plan.md`

Create it from `references/tracking-plan.template.md` if missing. One row per event:
- **Name:** `object_action` in past tense, snake_case (`game_finished`, `report_exported`, `trial_started`). Reuse an
  existing event with a property before adding a near-duplicate.
- **When it fires:** the exact moment and where (client or server). Money, entitlement and anything that must be exact
  fire on the server.
- **Properties:** name, type, allowed values or range, and whether it is personal data.
- **Identity:** a pseudonymous user id, never an email, name, phone or free text typed by the user.

## 3. Personal data rules

- No personal data in event properties by default. Free text, precise location, contacts, device identifiers used for
  ads and anything in a special category stay out.
- A property that is personal data needs a purpose, a legal basis (marked **to confirm**; the DPO decides) and a
  retention period, and is added to `docs/compliance/data-inventory.md` with the `data-inventory` skill. The analytics
  vendor is a processor there; a transfer abroad needs its mechanism.
- Ask for consent before tracking where the law requires it (for example non-essential analytics in the EU and UK under
  ePrivacy, or app tracking on iOS); record whether each event needs it. A user who declines is not tracked.
- Set the vendor's retention and IP handling to the shortest that answers the question.

## 4. Implement and check

Wrap the SDK in one module with typed event functions generated from or checked against the plan, so an event not in
the plan does not compile or fails a test. Tools are optional: PostHog (with an official Claude Code plugin and a
hosted MCP server for flags and experiments), Plausible or Umami for privacy-focused web analytics, or the project's
own pipeline. Recommend, never install without the user's yes.

Report the events added or changed, the personal data decisions to confirm, and the consent requirement.
