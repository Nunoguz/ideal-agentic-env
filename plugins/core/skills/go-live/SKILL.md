---
name: go-live
description: Check whether a project is ready for production - restore test, rollback, alerts, incident contacts, load, rate limits, secrets, security review, privacy records and store items, each proven with evidence, open or not applicable. Use only when the user runs /core:go-live or explicitly asks for a go-live or production readiness check.
disable-model-invocation: true
argument-hint: "[check]"
---

# Ready to go live?

The record is `docs/go-live.md`. `scripts/go-live.mjs` in this skill's directory writes it and judges it. A line is `proven` only with evidence that exists and a recent date. A file that describes how something should work is not proof that it worked.

With the argument `check`: run step 4 and report.

## 1. Start

1. Ask what goes live and when, and whether this is a first launch or a later release. For a later release the record exists: agree which lines to set back to `open`.
2. `node "<this skill's directory>/scripts/go-live.mjs" start`, then `… look`. The second lists files that may hold evidence.

## 2. Go through the lines, one at a time

For each line read the files that `look` named and ask the user for what the repository cannot show. Then do one of these:

- **Proven:** you saw it. Run what can be run safely here (`verify --full`, the CI state of the commit, the header check). For the rest the user names the run, the ticket or the log. Write the evidence, the day it happened and what was seen.
- **Open:** nobody did it, or it only exists as a plan. Say what would prove it and which skill helps:

| Line | Help |
| --- | --- |
| restore | `devops-selfhosted`: `backup-restore`, a timed restore test |
| rollback | `devops-selfhosted`: `deploy` |
| alerts | `devops-selfhosted`: `observability`, a test alert to the real channel |
| load | the backend stack: `load-test` |
| limits, security | `appsec`: `asvs`, `abuse-tests` and the header check; `governance`: `threat-model`, `access-matrix` |
| secrets | `devops-selfhosted`: `secrets` |
| incident, privacy | `governance`: `docs/security/incident-response.md`, `data-inventory`, `dpia` |
| store | `stack-mobile`: `release`; `appsec`: `mobile-security` |

- **Not applicable:** the user says so, with a reason that a new colleague would accept. "No time" is open, not inapplicable.

Add lines of the project's own to the same table, such as a payment provider's live mode.

## 3. Rules

- Never mark a line proven from memory, from a plan or because a file exists. If the user only remembers that it was done, it is open, or they name the day and the ticket.
- Do nothing on production for this: no restore over live data, no load test on the live address, no alert to people who do not know about it. Agree on each such test first.
- Put no secret, customer data or phone number into the record.

## 4. Check and report

`node "<this skill's directory>/scripts/go-live.mjs" check`. Report what is open or refused first, ordered by the harm it could do, then the count of proven lines. Do not say "ready" while a line is open. The decision is the owner's: write who took it under **Decision**. Going live with an open line is their call, and the line stays open.
