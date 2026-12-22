# Plan: year-end refresh, onboarding fix, MCP guards and version support

- **Status:** In progress. R1 to R5 are done; §5 lists what to watch.
- **Date:** 2026-12-22
- **Audience:** the owner, and a Claude Code session that implements one work package
- **Scope:** what a review of all 13 plugins on 2026-12-22 found: Claude Code 2.1.347–2.1.355, the Claude 5.6 models,
  and the runtimes and frameworks the stack plugins name. Items that wait for the owner stay in the
  [wrap-up plan](2026-12-wrap-up.md); ui-audit's trial (U9) stays postponed.

## 0. Verdict

- The repository is healthy: `npm run check` is green (936 tests) and `main`'s CI is green.
- **No new plugin is needed now** (§4). The work is one onboarding defect, one gap in the guards and version upkeep.
- Five small packages, R1–R5, one pull request each. R1 and R2 matter most.

## 1. Findings

| # | Finding | Evidence | Goes to |
| --- | --- | --- | --- |
| 1 | **Teammates may work without core's guards.** README, GETTING-STARTED and `core:init` say Claude Code offers to install the plugins after a clone. Since 2.1.349, interactive sessions no longer load uninstalled plugins from a project's `enabledPlugins`; the docs say each contributor runs `claude plugin install <name>@<marketplace> --scope project`. Without core no hook runs, so nothing warns them. | changelog 2.1.349; code.claude.com/docs/en/plugins/org | R1 |
| 2 | **MCP tools bypass core's guards.** `PreToolUse` matches only the shell, read and edit tools. `gh pr merge` asks, but a GitHub MCP server's merge tool does not; the same holds for database MCP tools. The audit trail does record them. Our plugins ship no MCP server, but a project or a claude.ai connector can add one. | `plugins/core/hooks/hooks.json` | R2 |
| 3 | CI pins Claude Code 2.1.346; npm `latest` is 2.1.355. | workflows, npm | R3 |
| 4 | Opus 5.6 and Sonnet 5.6 shipped (2.1.354). `CLAUDE.md` asks for a prompt audit on each new model, and `/doctor prompt-audit` was improved in the same release. `architect` (`opus`) and `test-engineer` (`sonnet`) move to 5.6 on their own, and effort now starts at medium. | changelog 2.1.354 | R3 |
| 5 | Dependabot PR #83 is red only because the shipped templates still have the old pins; it needs `npm run sync` on its branch. | CI log | R3 |
| 6 | **No plugin warns about an unsupported runtime or framework.** .NET 8 and 9 reached end of life on 2026-11-10; Spring Boot 4.0 does on 2026-12-31. | endoflife.date; search of `plugins/` | R4 |
| 7 | CI templates pin Node 22 (npm 10, which ignores `allowScripts`). Node 24 and 26 are LTS. | templates; `shared/rules/npm-dependencies.md` | R4 |
| 8 | The rule "TypeScript 7 ships no JS API" is out of date: 7.1 (2026-12-17) exports one. The advice still holds: `typescript-eslint` 8.77.0 accepts `<6.1.0`, and `typescript-language-server` 6.1.0 uses `tsserver`. | npm; TypeScript 7.1 announcement | R4 |
| 9 | npm's `latest` tag for `prisma` is a release candidate (8.0.0-rc.45); 7.10.1 is under `prev`. A plain install or an upgrade to `latest` takes a pre-release. | npm dist-tags | R4 |
| 10 | ui-audit's docs and `doctor` accept "Appium 2 or newer", but the current UiAutomator2 (9 on) and XCUITest (13 on) drivers need Appium 4, and Appium 4 needs Node 22.22.2, 24.15 or 26. Corrected on 2026-12-22: the first version of this row said ui-audit had not run on Appium 4; it was built and accepted on 4.0.2 (ui-audit plan, U6 and U7). | npm `peerDependencies`; ui-audit plan §10 | R5 |
| 11 | Expo SDK 59 (React Native 0.89) is in beta. | npm `next` tag; Expo changelog | §5 |

## 2. Work packages

Every package: branch from `main`, `npm run check` green, version bumps with CHANGELOG sections, no paid service.

### R1: teammate onboarding (core patch)

- First reproduce it: clone a scaffolded project under a clean `CLAUDE_CONFIG_DIR` with the current CLI, trust the
  folder, and record what is offered, installed and loaded. The docs and the changelog do not fully agree.
- Correct the README, GETTING-STARTED, `core/README.md` and `core:init`'s hand-over text.
- Give teammates a short path: install core, restart, then `/core:update`, which already installs the plugins a clone
  lacks. Check that the path works from a clean clone.
- Make a missing core visible without core: a line in the `CLAUDE.md` template that tells Claude to say so when the
  constitution is not in context.
- **Done when** a clean clone reaches working guards by the documented steps, and a session without core says so.

### R2: guards for MCP write tools (core minor, ADR)

- A `PreToolUse` guard on `mcp__.*`, fail closed like the other safety hooks, that **asks** for actions the shell guard
  already asks about: merge, release, repository or branch deletion, secrets, deploys. Read tools pass silently.
- SQL sent through an MCP tool goes through the existing destructive-SQL rules.
- Match on known servers and precise verbs, not on every tool with "delete" in its name; false prompts teach people to
  click yes. Tests cover the block, ask and allow paths. The ADR records the list and its limits: an unknown server
  with unusual names is not caught.
- **Done when** a GitHub MCP merge asks and a GitHub MCP read does not.

### R3: platform alignment, package 4

- PR #83: run `npm run sync` on its branch, wait for green, merge.
- Raise the CI pin to 2.1.355 and record a decision for each relevant change in 2.1.347–2.1.355. The floor stays
  2.1.332 unless R1 or R2 needs more. Already checked: no skill uses `$N` arguments, `SubagentStop` or `mcp_tool` hooks.
- Run `/doctor prompt-audit plugins` on 2.1.355 with Opus 5.6, check each finding, fix the real ones.
- Skills from MCP servers left beta (2.1.353), which was on the watch list: record adopt or reject. Expected: reject,
  since the marketplace ships no MCP server.

### R4: version support (shared, stack-*, data-sql)

- Setup notes for unsupported versions, built on the shared `dependencyMajor` condition where it fits: .NET 8 and 9,
  Spring Boot 4.0 and older, Node 20 and older. Dates live in one reviewed file under `shared/`, with a source and a
  "checked on" date. Setup makes no network call (wrap-up decision D3). Notes never fail CI.
- Move the CI templates to one Node LTS (**decision E1**) and update the npm 10 note in the shared rule.
- Reword the TypeScript 7 rule: the API exists since 7.1, the tools do not support it yet. Keep the 6.0 pin.
- Prisma rule: install an explicit stable version, never the `latest` tag while it points to a pre-release. `npm-cooldown`
  already skips pre-releases and has a test for it; only the rule's text is missing.
- `stack-dotnet:scaffold` stays on .NET 10 (LTS); .NET 11 is not an LTS release.

### R5: ui-audit and Appium 4 (ui-audit patch)

- `doctor` reports a driver that the installed Appium cannot load, and the docs name the tested versions.
- Smoke-test the client on Appium 4 with an iOS simulator and an Android emulator.

## 3. Order

R1, R2, R3, R4, R5. R3's PR #83 step can go first. R4 and R5 are independent of each other.

## 4. New plugins considered

| Candidate | Verdict | Why |
| --- | --- | --- |
| AI features in products (prompt injection, model output validation, evals, cost limits) | Best next candidate, not now | No plugin covers it, but no project has asked. Claude Code already ships `/claude-api` and a docs plugin. Reconsider with the first project that has a model-backed feature. |
| `stack-python`, `data-nosql`, native mobile | Stay frozen | Owner decision (next plan §9): only when a real project asks. |
| End-to-end testing | No | `design:ui-verify`, `ui-audit`, `stack-web` and `stack-mobile:e2e-flow` cover it. |
| Observability or cloud | No | `devops-selfhosted` covers self-hosting; [ADDING-A-CLOUD](../ADDING-A-CLOUD.md) describes the path for a cloud. |

Depth is worth more than breadth now: four parts still wait for a real trial (stack-mobile, growth, ui-audit,
Kubernetes and Gradle support).

## 5. Watch list

- Expo SDK 59 stable: update `stack-mobile` and creative's React Native version references.
- `typescript-eslint` accepting TypeScript 7: lift the 6.0 pin.
- Prisma 8 stable. Spring Boot 4.2 in the fixture, after the cooldown.
- `optionalDependencies` is still undocumented (checked 2026-12-22); ADR-0021 stands.

## 6. Decisions (2026-12-22, the recommendations, on the owner's go-ahead)

- **E1:** Node 24 or 26 in the CI templates. Chosen: 24. It is LTS until 2028-04 and older projects are more
  likely to run on it.
- **E2:** R2 asks or denies. Chosen: ask, the same answer the shell guard gives for the same action.

## 7. Progress

- [x] R1 teammate onboarding (core 1.11.0). Reproduced on 2026-12-22 with a clean config folder: after the folder is
  trusted, 2.1.346 loads core by itself; 2.1.355 loads nothing and shows it only as "Errors (3)" in `/plugin`. So
  existing clones lose the guards too when Claude Code is updated. The documented path was run on 2.1.355: one command
  installs core, `/core:update`'s script installs the rest. Live sessions (Sonnet 5.6): without core Claude warns in
  its first answer, with core it does not. In a folder that was never trusted, `claude -p` did not load `CLAUDE.md`, so
  the warning did not appear there.
- [x] R2 MCP guards (core 1.12.0, [ADR-0029](../adr/0029-mcp-guard.md))
- [x] R3 platform alignment 4: PR #83 synced; CI pinned to 2.1.355; the floor stays 2.1.332. Decisions:
  - 2.1.349, plugins of a project load only when installed: R1.
  - 2.1.352, permission rules on one parameter of an MCP tool: named in ADR-0029 for projects that need more; not
    scaffolded, because rules need exact server names.
  - 2.1.352, auto mode blocks a flagged recursive delete even when an ask rule covers it: stricter than shell-guard, no
    change.
  - 2.1.353, skills from MCP servers are generally available: rejected, the marketplace ships no MCP server.
  - 2.1.354, `sandbox.filesystem.ask`: not adopted; core's read-guard already blocks secret files.
  - 2.1.347 and 2.1.348, `$N` arguments and piped arguments in skills: not used here.
  - 2.1.354, Opus 5.6 and Sonnet 5.6: `architect` and `test-engineer` follow the family names, no change.
  - `/doctor prompt-audit plugins` (2.1.355, Opus 5.6, 2026-12-22): 9 findings, all real and fixed. Of the 8 it only
    flagged, 4 are fixed (asking before `fast-check`, the plan comment in `take-issue`, Flyway next to a migration Job, a
    wording slip) and 4 stay: "large or risky change" in the constitution is deliberately broad, `pre-pr`'s two passes
    are the gate, "ideally in a fresh session" is a preference, and ADR numbers in setup skills are harmless.
- [x] R4 version support: `shared/support.mjs` and the `support` key of the stack contract (.NET, Spring Boot, Node.js);
  Node 24 in the CI templates and this repository's workflows; the TypeScript 7 and Prisma rules
- [x] R5 Appium 4 (ui-audit 0.15.1): `doctor` and the docs. Device check on 2026-12-22, Appium 4.0.2: the client ran its
  session, tree, screenshot, settings, element and log calls against the Settings app on an iOS 27.0 simulator
  (XCUITest 13.8.5, with `performAccessibilityAudit`) and an Android emulator (UiAutomator2 10.4.1). This was a check of
  the client, not a full audit run; the full runs are U6 and U7. Appium 4.1.0 and newer drivers were inside the 14-day
  cooldown and were not installed.
