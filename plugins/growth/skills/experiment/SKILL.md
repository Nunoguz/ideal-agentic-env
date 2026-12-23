---
name: experiment
description: Set up and decide A/B tests that cannot be peeked into a false win - write the experiment record in docs/growth/experiments/<id>.md with one primary metric, guardrails and a stop rule, size it with experiment.mjs before starting, wire a stable assignment through the project's flag tool, and evaluate only when the stop rule is met. Use when the user asks to set up an A/B test, test a change, how long a test should run, or whether a result is significant.
---

# Experiment

An experiment is decided by its record, written before it starts. `node .github/scripts/experiment.mjs lint` (the
`experiments` verify step) fails when a record is incomplete or decided before its stop rule was met. If the script is
missing, suggest `/growth:setup`.

## 1. Write the record

`docs/growth/experiments/<id>.md`, the file name equal to the id:

```markdown
---
id: paywall-annual-first
hypothesis: Showing the annual plan first raises revenue per user without raising refunds
segment: new iOS users who reach the habit limit
variants: [control, annual-first]
primary_metric: revenue per user at day 14
guardrail_metrics: [refund rate, cancellation within 7 days]
baseline: 0.04
mde: 10%
sample_per_arm: 39500
duration_days: 28
stop_rule: both arms reach sample_per_arm, or 28 days, whichever comes later
owner: growth team
status: draft
---
```

Later fields: `started_on`, `actual_sample_per_arm`, `decided_on`, `result`, `decision`, and `early_stop_reason` when it
stopped early. One primary metric. Prefer revenue per user, retention or activation over clicks or trial starts.

## 2. Size it before starting

`node .github/scripts/experiment.mjs size --baseline 0.04 --mde 0.10 --daily <eligible users a day>`. If the days are
unrealistic, raise the effect worth detecting, widen the segment, or ship as a measured rollout instead. Run whole weeks.

## 3. Wire it

Look for a flag or experiment tool in the project first and say what you found (options in `references/tools.md`; none is
required). Without one, propose the smallest assignment that works here and name the unit it is stable for (user, team,
browser). Until it is wired the record is a draft and nothing runs: say so. A stable assignment per user, the exposure event logged once, both arms instrumented the same way. Store tests (Apple product page
optimization, Play store listing experiments) use the consoles; record them here too.

## 4. Decide

Only when the stop rule is met: `node .github/scripts/experiment.mjs result --a <conversions>/<users> --b <conversions>/<users> --planned <sample_per_arm>`.
Check the guardrails. Record the result, the decision and the date, losers included. No re-running a loser until it
"wins"; a new idea gets a new record.
