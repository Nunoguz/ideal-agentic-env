---
name: spec
description: Turn an idea into a short product spec (problem, users, outcome and how it is measured, scope, out of scope, risks, open questions) in docs/specs/<slug>.md, then break it into ready work items in the shared schema, asking before creating any issue. Use when the user asks to write a spec or PRD, plan a feature, or break an idea into issues.
argument-hint: "<the idea or feature>"
---

# Spec

A spec says what problem is solved for whom and how success is measured, before anyone designs the solution. Keep it
to one or two pages. The work items it produces follow `../write-issue/references/work-item.md`.

## 1. Understand

- Restate the idea in one sentence. Ask only what changes the spec: who the users are, what they do today, what would
  make this a success, and any deadline or constraint.
- Read what exists: related code, docs, open issues, earlier specs in `docs/specs/`. Do not invent requirements or
  numbers; an unknown is an open question.

## 2. Write `docs/specs/<slug>.md`

Use `references/spec.template.md`. The essentials:
- **Problem and users:** the situation and who has it, in their words where possible.
- **Outcome and measure:** the change in behaviour that means success, the event or metric that shows it, the baseline
  if known, and a target only if the user gives one. Events and their properties follow governance's tracking plan
  (`docs/analytics/tracking-plan.md`); suggest the `governance:tracking-plan` skill for new events.
- **Scope and out of scope**, **risks** (data, security, performance, migration, store or legal), **open questions**
  with an owner each.
- **Compliance impact:** new personal data, a new third party or a transfer abroad, retention or access changes.
- No personal data, customer names or production data; synthetic examples only.

Show the draft and change it until the user agrees. Writing the file is safe; nothing outward-facing happens yet.

## 3. Break it down

- Split the scope into items small enough for one pull request each, in a sensible order (foundations, then the
  slices users see, then the measurement). Each item gets a type, context linking the spec, testable acceptance
  criteria and its compliance impact line.
- Show the list. Create items only after the user's yes, in the target `work.source` names
  (`.claude/ideal-agentic-env.json`), exactly as the `write-issue` skill does: `gh issue create` for GitHub, or
  `node "<this skill's directory>/../write-issue/scripts/pbi.mjs" new` for local PBIs. Link each item in the spec's
  "Work items" section.

## 4. Hand over

The first ready item goes to the `take-issue` skill. Open questions stay in the spec until they are answered.
