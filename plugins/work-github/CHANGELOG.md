# Changelog — work-github

## 1.3.1

- **`pr`:** a request for the description only stops there, without the gate and the push. Rollback says whether a revert is enough, and the text names what did not run and whether a test covers the change. Found by reading the results of the first run of the output evals.

## 1.3.0

- **New skill `release`** (coverage plan C2): the next version, the changelog section and the release notes from the merged pull requests, a release pull request, and the tag and
  GitHub release only after an explicit yes. A project that already has a release tool keeps it.
- core 1.14.0 also asks before a version tag is pushed.

## 1.2.2

- `triage` fetches the oldest open issues first, as its text promised; `gh` lists the newest by default.
- `take-issue` says in the plan's approval question that a yes also comments the plan link on the issue.

## 1.2.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.2.0

- New skill `spec` ([ADR-0020](../../docs/adr/0020-product-skills-spec-tracking-plan-routines.md)): a short spec in `docs/specs/<slug>.md` (problem, users, outcome and how it is measured, scope, out of scope, risks, compliance impact, open questions), then a breakdown into ready work items in the shared schema, created only after the user's yes (as `write-issue` does).
- **`/work-github:setup --routines`** (opt-in) writes `docs/routines/`: prompts for a weekly backlog digest, a release notes draft and a monthly stale flag and TODO sweep. Each only reads and opens or comments on one issue, uses `gh api` (REST) so it also works in cloud runs, and lists the `permissions.allow` entries desktop runs need. The user creates the schedule with `/schedule` or a desktop scheduled task.

## 1.1.0

- **`/work-github:setup --review`** (opt-in) writes `.github/workflows/claude-review.yml`. On each pull request, Claude runs `/code-review` with `anthropics/claude-code-action` and posts inline comments that follow the project's `CLAUDE.md`. It needs the `CLAUDE_CODE_OAUTH_TOKEN` or `ANTHROPIC_API_KEY` secret and the Claude GitHub App. Draft pull requests and forks are skipped. The action is pinned to a commit, and Dependabot keeps it current through this repository's pin registry ([ADR-0016](../../docs/adr/0016-optional-claude-review-workflow.md)).
- README in English.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.1.1 it brings only the items in this section.

## 0.1.1

- `setup`: the skill text now says correctly that the script writes the files, which is why core's hooks do not ask. The dry run also prints the script's extra information (the work source).

## 0.1.0

- One work schema. GitHub issues and local PBIs use the same sections: type, context, testable acceptance criteria, out of scope, risks, test plan, compliance impact.
- `/work-github:setup`:
  - installs the issue form (`.github/ISSUE_TEMPLATE/work-item.yml`) and the `docs/pbi/` folder,
  - writes the default work source to the config,
  - creates missing labels after approval.
- Skills:
  - `write-issue`: turns a request into a work item that fits the schema.
  - `take-issue`: checks the item, claims it, opens a branch and moves to planning.
  - `pr`: pushes the branch and opens a PR linked to the item. It does not merge.
  - `triage`: assesses the backlog against the schema and applies changes only with approval.
- `pbi.mjs`: numbers, lists and updates the status of local PBIs deterministically.
- GitHub operations use the `gh` CLI; no MCP server needed.
