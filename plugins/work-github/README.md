# work-github

> **Status:** Stable, 1.x.

How work enters the system and travels to a pull request. GitHub Issues and local PBI files in the repository (`docs/pbi/`) use **the same schema**, and the skills handle both with the same flow. GitHub operations go through the `gh` CLI. No MCP server is needed, which keeps the context and the attack surface small.

## Setup

```bash
claude plugin install work-github@ideal-agentic-env --scope project
```

Then run `/work-github:setup` in the project. It:

- creates the issue form and the `docs/pbi/` folder,
- writes the default work source (`github` or `pbi`) to `.claude/ideal-agentic-env.json`,
- creates the missing labels, after you approve.

### Optional: Claude reviews every pull request

`/work-github:setup --review` also writes `.github/workflows/claude-review.yml`. On each pull request it runs Claude's `/code-review` with `anthropics/claude-code-action` (pinned to a commit) and posts the findings as inline comments. The review follows the project's `CLAUDE.md`.

- It needs the `CLAUDE_CODE_OAUTH_TOKEN` secret (from `claude setup-token`) or the `ANTHROPIC_API_KEY` secret, plus the Claude GitHub App (`/install-github-app` in Claude Code).
- Every run is a model call on that account.
- Draft pull requests and pull requests from forks are skipped. Forks get no secrets.
- Delete the file to stop it.

On Team and Enterprise plans, Anthropic's managed Code Review is an alternative that needs no workflow file.

### Optional: routines

`/work-github:setup --routines` writes `docs/routines/`: self-contained prompts for scheduled reports
([ADR-0020](../../docs/adr/0020-product-skills-spec-tracking-plan-routines.md)).

| Routine | Schedule | Output |
| --- | --- | --- |
| Weekly backlog digest | Mondays | one `[backlog-digest]` issue: counts, ready, blocked, oldest, incomplete, likely duplicates |
| Release notes draft | before a release | one `[release-notes]` issue with user-facing notes since the last tag |
| Stale sweep | monthly | one `[stale-sweep]` issue: TODOs and feature flags untouched for 90 days |

- A routine only reads and opens or comments on one issue. It never edits code, pushes, labels or closes anything.
- You create the schedule: `/schedule` (cloud, shortest interval one hour) or a desktop scheduled task. The prompt lives
  in your claude.ai account; the files here are its source.
- Cloud runs do not install the project's plugins, so the prompts work without them, and they use `gh api` (REST)
  because the cloud GitHub proxy blocks GraphQL (`gh issue` and `gh pr` fail there).
- Desktop runs need the listed `permissions.allow` entries in `.claude/settings.json`, added in a reviewed pull request.

## Flow

```
spec → write-issue → take-issue → core:plan → core:implement → core:pre-pr → pr → (a person merges) → release
```

| Skill | When |
| --- | --- |
| `/work-github:setup` | When setting up the project (invoked by hand only) |
| `spec` | "Write a spec for offline mode", "bu özellik için PRD yaz", "break this idea into issues": `docs/specs/<slug>.md` (problem, users, outcome and its measure, scope, risks, open questions), then work items after your yes |
| `write-issue` | "Make this an issue", "record this bug", "add it to the backlog" |
| `take-issue` | "Take #42", "work on PBI-0007", "pick up the next ready item" |
| `pr` | "Open the PR", "push and create a pull request" |
| `release` | "Cut a release", "yeni sürüm çıkar", "write the changelog": version, notes and changelog from the merged pull requests, tag after your yes |
| `triage` | "Triage the backlog", "what is ready to work on" |

Every step that reaches outside asks first: opening an issue, claiming it, adding labels, pushing and opening a PR, pushing a tag and creating a release. Merging is always a person's decision.

## Work-item schema

Details: [`skills/write-issue/references/work-item.md`](skills/write-issue/references/work-item.md).

| Section | Required |
| --- | --- |
| Title (`<type>: <outcome>`) and type (`feature`, `bug`, `chore`, `spike`) | ✅ |
| Context | ✅ |
| Acceptance criteria (testable checkboxes) | ✅ |
| Out of scope, risks, test plan | |
| Compliance impact (personal data, transfer to a third party or abroad, retention or access, security control) | ✅ |

Work items never contain personal data, customer names, secrets or production data.

## Local PBIs

```bash
node plugins/work-github/skills/write-issue/scripts/pbi.mjs new --title "CSV export" --type feature
node plugins/work-github/skills/write-issue/scripts/pbi.mjs list --status ready
node plugins/work-github/skills/write-issue/scripts/pbi.mjs set PBI-0001 --status in-progress
```

The skills call this script themselves. The commands above are for manual use.

## What it does not cover

- **Trackers other than GitHub** (Jira, Linear, Azure Boards). Without GitHub Issues it keeps work items in local files.
- **Sub-issues, issue dependencies and milestones.**
- **Publishing packages and deploying:** `release` ends at the tag and the GitHub release. What the tag sets off is the project's own workflow.
