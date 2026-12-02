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

## Flow

```
write-issue → take-issue → core:plan → core:implement → core:pre-pr → pr → (a person merges)
```

| Skill | When |
| --- | --- |
| `/work-github:setup` | When setting up the project (invoked by hand only) |
| `write-issue` | "Make this an issue", "record this bug", "add it to the backlog" |
| `take-issue` | "Take #42", "work on PBI-0007", "pick up the next ready item" |
| `pr` | "Open the PR", "push and create a pull request" |
| `triage` | "Triage the backlog", "what is ready to work on" |

Every step that reaches outside asks first: opening an issue, claiming it, adding labels, pushing and opening a PR. Merging is always a person's decision.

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
