# ADR-0016: Optional Claude review workflow and the trusted-environment section

- **Status:** Accepted
- **Date:** 2026-12-02
- **Related:** [ADR-0014](0014-engines-and-dependencies.md), [ADR-0015](0015-plugin-evals.md)

## Context

The native-platform review (PLAN §8.5) left two gaps in how a set-up project meets Claude Code's current defaults.

1. **Pull request review.** The built-in `/code-review` runs locally. On GitHub there are two native options:
   - Anthropic's managed Code Review, which needs a Team or Enterprise plan;
   - `anthropics/claude-code-action`, which works on any plan with a secret.

   Teams on other plans had nothing ready to switch on.
2. **Auto mode is the default permission mode.** Its classifier rules (`autoMode`) cannot be set in project settings, so that a cloned repository cannot widen them. The classifier does read `CLAUDE.md`, but the scaffolded `CLAUDE.md` gave it nothing about the project's environment.

## Decision

1. **`/work-github:setup --review` writes `.github/workflows/claude-review.yml`.** It is opt-in, because every run is billed and needs a secret. The workflow:
   - runs on `pull_request` (never `pull_request_target`) and skips drafts and pull requests from forks, so secrets never meet untrusted code;
   - grants `contents: read`, `pull-requests: write` and `id-token: write`, the minimum the action documents for a review;
   - runs `/code-review:code-review --comment` from the official `code-review@claude-plugins-official` plugin, with only the inline-comment tool allowed, as in the action's documentation. The review follows the project's `CLAUDE.md`;
   - pins `anthropics/claude-code-action` to a full commit SHA (v1.0.290). The pin is listed in `.github/workflows/action-pins.yml`, so Dependabot proposes updates and `npm run sync` keeps the template aligned.

   Admission policy: the action and the plugin are Anthropic's own and run in the user's CI only when the user opts in. Nothing is vendored into this repository, because both wrap the built-in review rather than add third-party behavior.
2. **The scaffolded `CLAUDE.md` gets a "Trusted environment" section** (core 1.3.1): the source organization, registries, cloud accounts, clusters and internal services the project trusts, and which of them are production. It is a fill-in comment, like the other sections. Writing the rules into project settings would have no effect.

## Considered and not done

- **Loading this marketplace's plugins in the review workflow.** core's hooks would run in CI (including the Stop hook's `verify --fast`). The review only needs the rules, and those live in `CLAUDE.md`.
- **A sandbox profile in `/core:init`.** Claude Code's own `/sandbox` command already turns the OS sandbox on, per developer, in local settings. A shared profile would break these stacks: Docker and therefore Testcontainers do not work inside the sandbox, so `verify --full` fails in Java and .NET projects, and native Windows has no sandbox at all. The getting-started guide documents `/sandbox`, the hosts each stack needs and the Docker caveat instead. This follows the "stay native" rule.

## Consequences

- A project turns on PR review with one flag, one secret and the GitHub App.
- Each review is a model call on the project's account. The workflow says so in its header.
