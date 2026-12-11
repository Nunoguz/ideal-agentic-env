# ADR-0001: Build the environment as a private Claude Code plugin marketplace

- **Status:** Accepted. The repository became public in [ADR-0013](0013-one-step-onboarding.md); English became the
  language of every document later (CLAUDE.md).
- **Date:** 2026-11-23

## Context

The common approach embedded the whole AI working environment in a single project repository. That environment was a
source of rules, instruction files generated from it for three tools, playbooks and gate scripts. Its problems:

- Every new project copied the environment, and projects drifted apart over time.
- Nearly every rule was text, and the model did not always follow it.
- Supporting several tools (Claude, Codex, Copilot) needed generation and parity maintenance.

The team is small and everyone has an individual Pro/Max account, so there are no managed settings. Still, every
project is expected to keep KVKK, SOC 2 and ISO 27001 level discipline.

## Decision

1. The environment is distributed as **a Claude Code plugin marketplace in a private GitHub repository**
   (`Nunoguz/ideal-agentic-env`).
2. Only **Claude Code** is targeted. No multi-tool generation, no parity checks.
3. The content is split into **13 plugins** installed as needed. Two are mandatory: `core` and `governance`. Plugins
   cannot carry the files that must stay project-specific (CLAUDE.md, permissions, CI); `core:init` installs those
   into the project.
4. Rules are enforced in three layers:
   - **Advice:** text.
   - **Rule:** Claude Code hooks.
   - **Law:** git hooks, CI and branch protection.

   Every rule in the "must never happen" class also lives in the Law layer.
5. Content for the machine is written in English, documents for people in Turkish.
6. A plugin's version lives only in `plugin.json` (semver). Repository rules are checked by `scripts/validate.mjs`, the
   official schema in CI by `claude plugin validate --strict`.

## Consequences

**Positive**

- Versioned and updated from one place.
- Projects install only the plugins they need, so context stays smaller.
- Hooks make rules deterministic.

**Negative and risks**

- Because the repository is private, everyone needs `gh auth login` and `gh auth setup-git`. Background auto-update is
  off by default.
- Without managed settings a developer can switch a plugin off. The Law layer in CI closes that gap.
- A plugin cannot carry a CLAUDE.md. Context that must apply in every session is injected by `core`'s SessionStart
  hook.

## Alternatives considered

- **A template repository:** simple, but projects drift apart and updates must be carried over by hand.
- **Only a global `~/.claude`:** cannot be shared with the team or versioned.
- **A public marketplace:** the easiest to install, but it exposes internal rules and processes.
