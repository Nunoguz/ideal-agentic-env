# ADR-0003: Build the Law layer on GitHub Free with compensating controls

- **Status:** Accepted. Amended by [ADR-0013](0013-one-step-onboarding.md): the repository is public and `main` has
  branch protection; these controls stay as a second line.
- **Date:** 2026-11-23

## Context

[ADR-0001](0001-marketplace-architecture.md) set up a three-layer model: Advice, Rule and Law. The unbypassable link of
the Law layer was **branch protection**: no code should reach `main` without a PR and green CI.

GitHub Free has no branch protection or rulesets for private repositories. The API returns `403 Upgrade to GitHub Pro or
make this repository public`. Repository-level auto-merge is off too. The owner decided to stay on the free plan. This
affects both this marketplace repository and the team's private project repositories.

On Free, private repositories also lack the following (they need GitHub Advanced Security):

- CodeQL code scanning
- `dependency-review-action`
- secret scanning push protection

Actions (with a monthly minutes quota), Dependabot alerts and Dependabot version updates are available.

## Decision

We replace the assurance of branch protection with **preventive** and **detective** compensating controls, enforced and
evidenced by the `core` and `governance` plugins.

1. **Preventive, for Claude (Rule):** `core`'s `shell-guard` asks for approval before **every** direct push to a
   protected branch (`main`, `master`, `develop`, `release/*`, `prod*`), including the implicit push of the current
   branch by `git push`. A force push to a protected branch is refused.
2. **Preventive, for people (Law, bypassable):** `core:init` installs `.githooks/pre-push` and sets `core.hooksPath`.
   The hook stops a direct push to a protected branch. `--no-verify` bypasses it; if Claude wants that flag,
   `shell-guard` asks.
3. **Detective (Law):** `governance`'s `change-audit` workflow runs on every push to `main` and checks two things:
   - every commit came from a merged PR;
   - that PR's head commit had green checks.

   If not, the job turns red and opens a `[change-control]` issue in the repository, so the exception becomes a lasting,
   auditable record.
4. **CI quality (Law):** security scans do not depend on GHAS; open-source tools run on the runner
   ([ADR-0004](0004-ci-security-tools.md)). The personal-data inventory gate (the `compliance` workflow) is a separate,
   light job.
5. **Process:** PRs merge only when every check is green and a person approves. `shell-guard` always asks before
   `gh pr merge`.
6. **Plan awareness:** `core:init` still recommends branch protection where it exists (public repositories, Pro, Team).
   The compensating controls are installed in every case; with branch protection on, they remain a harmless second line
   of defence.

## Consequences

**Positive**

- Continuous, automatic evidence for SOC 2 CC8.1 / ISO 27001 A.8.32 (change management) at no cost: every `main` commit
  links to a PR, and the PR to green checks.
- Exceptions do not disappear silently; each one is recorded as an issue.
- The controls do not depend on the plan. If the repository moves to Pro or goes public, they keep working unchanged.

**Negative and risks**

- Prevention is not complete. An authorized person can write to `main` directly with `--no-verify` or through the web
  interface; we only **detect** it afterwards. For an auditor this is a detective control, and the exception records
  must be reviewed regularly.
- `core.hooksPath` must be set once per clone. `core:init` does it for the current clone; teammates run the one command
  in the README.
- The Actions minutes quota is limited and Windows/macOS runners count for more. So governance workflows are a single
  ubuntu job. The cost of this repository's own three-platform CI must be watched separately.

## Alternatives considered

- **Moving to GitHub Pro or Team:** the strongest option, but the owner decided to stay on the free plan. If the plan
  changes, branch protection is turned on and this ADR's controls remain a second line.
- **Making the repository public:** branch protection becomes free, but internal rules and processes become public
  ([ADR-0001](0001-marketplace-architecture.md)).
- **Discipline only ("we do not push to main"):** produces no evidence; not acceptable for SOC 2 and ISO 27001.

## Links

- [docs/PLAN.md §2](../PLAN.md), [ADR-0001](0001-marketplace-architecture.md), [ADR-0004](0004-ci-security-tools.md)
