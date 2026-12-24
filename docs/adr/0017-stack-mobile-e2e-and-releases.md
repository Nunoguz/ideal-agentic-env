# ADR-0017: stack-mobile: Maestro E2E, guarded EAS releases, optional Expo plugin

- **Status:** Accepted
- **Date:** 2026-12-02
- **Related:** [ADR-0005](0005-ci-platform-matrix-and-minutes.md), [ADR-0006](0006-stack-contract.md), [ADR-0012](0012-v1-versioning-promise.md), [ADR-0015](0015-plugin-evals.md)

## Context

Teams building React Native and Expo apps with this marketplace asked for three things stack-mobile 0.1 did not give them:

1. **End-to-end tests they can trust.** `test` covers components and `device-verify` takes screenshots, but nothing exercised a whole journey (sign in, checkout) on a device, and nothing told Claude how to write such a test so it stays stable.
2. **A safe release path.** EAS commands reach real users: `eas submit` sends a binary to the stores, and `eas update` on the production channel changes the app on every installed device within minutes. Core's shell guard had no rule for any of them, so in auto mode such a command ran without a question.
3. **A stable plugin.** ADR-0012 keeps stack-mobile experimental until it is proven end to end.

Expo publishes an official Claude Code plugin (Expo skills plus a remote Expo MCP server; the MCP part needs a paid EAS plan and SDK 54+). Maestro's CLI ships an MCP server (`maestro mcp`). Both were reviewed for this decision.

## Decision

1. **New skill `e2e-flow` (model-invocable).** It writes Maestro flows with the `maestro` CLI: one journey per `.maestro/<journey>.yaml`, `testID` selectors, `extendedWaitUntil` instead of sleeps, seeded test data, `smoke` and `regression` tags, and the flow must pass twice in a row. It checks for `maestro` and stops with install instructions when it is missing; it never installs it. A new rule in `react-native.md` asks for a stable `testID` on interactive elements in core journeys.
2. **Maestro through its CLI, not its MCP server.** A flow file is reviewable, versioned with the code and runs the same in CI. The MCP server would add always-on context and a second way to drive the device for no gain over the CLI (PLAN §5: prefer a CLI).
3. **An optional `e2e` verify step.** `verify.full` gains `e2e`, added only when the root `package.json` has an `e2e` script. CI has no native build (ADR-0005 minutes), so the step prints a skip message when `CI` is set, unless the runner sets `E2E_IN_CI=1` because the project pays for a macOS runner with a simulator. Without the skip, adding an `e2e` script would turn every CI run red.
4. **New skill `release` (model-invocable).** It decides between an over-the-air update and a store build by comparing the runtime fingerprint with the latest store build, and defaults to a store build when it cannot tell. It bumps versions, drafts release notes from merged pull requests with `gh`, walks a store checklist (`references/store-checklist.md`) and then runs the EAS command, which the guard below makes ask.
5. **Guarded EAS commands** in `stack.json` `config.guardedCommands`, all `ask`. Setup copies them into `.claude/ideal-agentic-env.json`, where core's shell guard enforces them:
   - `eas submit`: submitting to a store;
   - `eas update` with `--branch`, `--channel` or `--environment` set to `production`: an update reaches production users (this also covers `eas update:republish`, which is how an update is rolled back);
   - `eas build --auto-submit`: a build that submits itself;
   - `eas secret:*` and `eas env:*` with `create`, `update`, `delete` or `push`: changing project secrets;
   - `eas credentials`: changing signing credentials;
   - `maestro cloud`: uploading the app to a third-party device cloud.

   The patterns also match `npx`, `npx -y`, `bunx`, `pnpm dlx`/`exec`, `yarn`/`yarn dlx` and `eas-cli@<version>`. `ask`, not `deny`: these commands are the normal way to ship, and the person decides. Read-only commands (`eas build:list`, `eas env:list`, preview builds and updates) stay silent.
6. **The guard list shape is validated for every plugin.** `scripts/validate.mjs` checked `guardedCommands` only for cloud plugins. It now checks them in any `stack.json`, contract-wide and per profile: the entry shape, a valid regular expression, and at most 300 characters (core's config loader drops longer patterns, so a mistake would silently remove the guard in every project).
7. **Expo's official plugin is recommended, not vendored and not required.** When `expo` is a dependency, setup prints a note: the plugin exists, it is optional, and its MCP part needs a paid EAS plan. Nothing in stack-mobile depends on it, and it is not a plugin dependency. This follows the admission policy: an official vendor plugin may be recommended in setup notes, with the reason recorded here.

## Version: 0.2.0, not 1.0.0

ADR-0012 promises 1.0 only for a plugin proven end to end. This change adds behavior that cannot be verified in this repository: a real Maestro run against a running app, and a real EAS build, submission or update. The owner chose to ship it as **0.2.0 (experimental)**.

What 1.0.0 will promise, once a real Expo app has run `e2e-flow` and a `release` (a preview build and an update to a non-production channel) end to end:
- the skill names and arguments (`setup`, `scaffold`, `test`, `upgrade-deps`, `device-verify`, `e2e-flow`, `release`);
- the `stack.json` contract, including the guard list and the `e2e` verify step and its `E2E_IN_CI` switch;
- removing a guard or turning `ask` into `deny` is a breaking change; adding a guard is a minor change with a note, because it only adds a question.

## Consequences

- In a project set up with stack-mobile, the six command families above now ask before they run. A team that ran them unattended (for example from a Claude session in auto mode) gets a question. Re-running `/stack-mobile:setup` adds the guards; it never removes ones the project added.
- E2E flows need Maestro and Java 17 on the developer's machine. CI does not run them unless the project provides a runner with a simulator.
- The fingerprint comparison depends on `expo-updates` and EAS commands whose output may change between versions. The skill falls back to a store build when it cannot tell, which is slower but never ships an update to an incompatible binary.

## Considered and not done

- **Maestro's MCP server, Expo's MCP server.** See decisions 2 and 7.
- **Detox instead of Maestro.** Detox needs native test code and a build per platform, and is harder to keep stable. Expo recommends Maestro for E2E.
- **`deny` for production updates.** A production update is the normal release path for JS-only fixes. Denying it would push teams to run it outside Claude, where nothing asks.

## Amendment (2026-12-24): stack-mobile 1.0.0 without a real EAS release

The section "Version" asked for a real `e2e-flow` run and a real `release` run before 1.0.0. The first has happened, the
second cannot: an EAS build and a store submission need the owner's paid or personal accounts and certificates. The owner
decided (coverage plan, M3) to release the proven part as stable and to keep the unproven part experimental, as ADR-0012
allows for a stable plugin with an untested part.

**Proven** (2026-12-24, demo app `fixtures/expo-app`, Expo SDK 58): release builds with the plugin's own steps for an iOS 17.5
simulator and an Android 15 emulator; five Maestro journeys (sign-in, offline changes, an ended session, a notification, crash
reports) twice in a row on each; `device-verify` behind sign-in; the code of `app-feature` in CI.

**The promise of 1.x** covers the names and arguments of `setup`, `scaffold`, `test`, `upgrade-deps`, `device-verify`, `e2e-flow`
and `app-feature`, the options and exit codes of `device-shots.mjs`, the rule files, the `stack.json` contract and the `e2e`
verify step with `E2E_IN_CI`. The guard list keeps the promise written above, because it protects users whether or not
`release` is proven.

**Experimental, outside the promise:** the `release` skill, until a real account has run a build and an update to a
non-production channel; the `game` profile and `game-engine` ([ADR-0018](0018-turn-based-games.md)), until a game has run on a
device. Not proven either, and named in the README: a physical phone, a message through APNs or FCM, a real crash server.
