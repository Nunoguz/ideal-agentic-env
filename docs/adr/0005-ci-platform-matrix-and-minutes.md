# ADR-0005: Drop the macOS leg from pull requests in this repository's CI

- **Status:** Accepted
- **Date:** 2026-11-23
- **Changes:** [ADR-0002](0002-cross-platform-hooks.md) item 7

## Context

[ADR-0002](0002-cross-platform-hooks.md) asks this repository's `validate` workflow to run on `ubuntu`, `windows` and
`macos` every time.

The repository is private and on GitHub Free ([ADR-0003](0003-law-layer-on-github-free.md)). That plan has a monthly
Actions minutes quota. Billing rounds each job up to the minute and applies a multiplier per operating system: Linux 1x,
Windows 2x, macOS 10x.

Job durations at the end of phase 2 (2026-11-23):

| Job | Duration | Billed |
| --- | --- | --- |
| Repo rules and tests (ubuntu) | ~10 s | 1 min |
| Repo rules and tests (windows) | ~40 s | 2 min |
| Repo rules and tests (macos) | ~10 s | **10 min** |
| `claude plugin validate --strict` | ~10 s | 1 min |
| security | ~30 s | 1 min |
| compliance | ~7 s | 1 min |

One PR push bills about 16 minutes, 10 of them macOS. Phase 3 will bring more pushes.

We could not read the real monthly usage: the billing API needs the `user` scope. The figures were computed from job
durations.

The platforms do not carry equal risk:

- **Windows** really is different: path separators, PowerShell and running `.cmd` files, line endings. Hooks are most
  likely to break here.
- **macOS** is POSIX, and Node behaves very much as on Linux. The differences are a case-insensitive file system and
  BSD tools. Our hooks call no external tools ([ADR-0002](0002-cross-platform-hooks.md) item 2).

## Decision

1. On PRs, `validate` runs only on **ubuntu and windows**.
2. The macOS leg runs:
   - on every push to `main`,
   - weekly (`schedule`),
   - by hand (`workflow_dispatch`).
3. The `concurrency` group includes the event type, so a scheduled run does not cancel the run of a push to `main`.
4. The CI templates we ship to projects are not affected; they are already a single ubuntu job
   ([ADR-0003](0003-law-layer-on-github-free.md)).

## Consequences

**Positive**

- The billed time per PR push drops from about 16 minutes to 6.
- Windows, the riskiest platform, is still tested on every PR.

**Negative and risks**

- A macOS-only bug shows up on `main` after the merge, not on the PR. This is a detective control: `validate` turns red
  on main and the next PR fixes it.
- change-audit looks at the checks on the PR head. The macOS leg is not there, so it does not affect change-audit's
  "green checks" condition.

## Alternatives considered

- **Three platforms on every PR:** today's state. The quota would run out quickly in phase 3.
- **Dropping macOS entirely:** some developers on the team use macOS. Weekly and main runs are cheap assurance.
- **macOS only when hook files change (a `paths` filter):** switching one matrix leg by path needs an extra job and more
  complexity. Shared code lives under `shared/`, so the path list would easily go stale.

## Links

- [ADR-0002](0002-cross-platform-hooks.md), [ADR-0003](0003-law-layer-on-github-free.md), `.github/workflows/validate.yml`
