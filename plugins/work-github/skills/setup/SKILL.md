---
name: setup
description: Set up work intake for the current project - the GitHub issue form in the shared work-item schema, the local PBI folder, the default work source and the label set. Never overwrites existing files. Use only when the user runs /work-github:setup or explicitly asks to set up issue templates, labels or the backlog.
disable-model-invocation: true
argument-hint: "[--source github|pbi] [--review] [--routines]"
---

# Set up work intake

## 1. Files

1. Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`, adding `--source` if the user gave one. Without it, the source is `github` when `origin` is on GitHub, otherwise `pbi`. Show the plan and confirm the work source with the user.
2. Run it again without `--dry-run`. The script writes the files itself, so the core edit hooks do not prompt for the protected `.github/` and `.claude/` paths; the confirmed dry run is the review. It creates:
   - `.github/ISSUE_TEMPLATE/work-item.yml`, the issue form in the shared schema,
   - `docs/pbi/README.md`,
   - `"work": { "source": ... }` in `.claude/ideal-agentic-env.json`, only if the key is missing.

## 2. Labels (GitHub source only)

Labels change the repository, so ask first.

1. Show the user the labels in `<this skill's directory>/labels.json`, plus the ones that already exist: `gh label list --limit 200 --json name`.
2. After a yes, create only the missing labels, one `gh label create "<name>" --color <color> --description "<description>"` per label. Never pass `--force`, and never edit or delete existing labels.

## 3. Optional: Claude review on pull requests (`--review`)

Only when the user passed `--review` or asks for automatic PR reviews by Claude. Add `--review` to both runs in step 1. It creates `.github/workflows/claude-review.yml`, which runs `/code-review` through `anthropics/claude-code-action` on every pull request and posts inline comments. Tell the user that:
- it needs the `CLAUDE_CODE_OAUTH_TOKEN` secret (`claude setup-token`) or the `ANTHROPIC_API_KEY` secret, and the Claude GitHub App (`/install-github-app`). Adding a secret is the user's step, never yours;
- every run is billed to that account. Draft pull requests and forks are skipped;
- the review follows `CLAUDE.md`, so project rules belong there.

## 4. Optional: routines (`--routines`)

Only when the user passed `--routines` or asks for scheduled reports. Add `--routines` to both runs in step 1. It
creates `docs/routines/` with a README and three prompts (weekly backlog digest, release notes draft, monthly stale
sweep). Tell the user that:
- each routine only reads and opens or comments on one issue; none edits code, pushes, labels or closes anything;
- they create the schedule themselves: `/schedule` for a cloud run (shortest interval one hour; the prompt is stored in
  their claude.ai account) or a desktop scheduled task;
- cloud runs do not install this project's plugins (add them at claude.ai/customize/plugins if a routine should use a
  skill), and desktop runs need the routine's `permissions.allow` entries in `.claude/settings.json`. That file is
  protected: propose the entries and add them only after a yes.

## 5. Hand over

- A larger idea starts with the `spec` skill; new work starts with `write-issue` and is picked up with `take-issue`.
- The default source is stored in the config. Any item can still name its source explicitly: `#42` or `PBI-0007`.
