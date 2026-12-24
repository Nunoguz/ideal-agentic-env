# Changelog — stack-mobile

## 1.2.1

- `release` points to appsec's `mobile-security` for the built app, and names three Android permissions that Expo's template adds and
  most apps do not use. A real release build of `fixtures/expo-app` had them.

## 1.2.0

- **`release` checks the app config against dated store rules** (expansion plan M1): `store-check.mjs` reads the resolved Expo
  config and reports the target API level, minimum iOS, Xcode image, restricted Android permissions (also those a library
  adds), purpose strings, encryption and the privacy manifest. Each finding has its date and the official page.
- Rules that start within 90 days warn before they fail, for example Play's location rule on 2027-01-27. The facts carry the
  date they were checked, and the script says when that is more than 60 days ago.
- A permission whose declaration Play accepted is listed in `store.declared` of `.claude/ideal-agentic-env.json`.
- The checklist gained trader status, user-generated content, 16 KB pages, technical quality and the current age questions.

## 1.1.0

- **Install protection** (expansion plan A1): `.github/scripts/install-guard.mjs` checks in `verify --fast` that the package
  manager refuses releases younger than 14 days, unreviewed install scripts, and git or tarball sources. Its `--init` writes
  the settings for npm, pnpm and Yarn 4, and an exception needs a reason and an end date. This repository's CI proves the
  settings with the real package managers.
- Run `/stack-mobile:setup --refresh` to get the step and the updated npm rule. The step only reports until you run `--init`.
  Developers need npm 11.17 or newer: older versions ignore the settings.
- `.npmrc`, `.yarnrc.yml` and `pnpm-workspace.yaml` are now protected paths: Claude asks before it edits them.

## 1.0.0

**Stable for React Native and Expo.** From this release the plugin follows the versioning promise of ADR-0012. These change
only in a major release with a migration note:

- the skill names and arguments of `setup`, `scaffold`, `test`, `upgrade-deps`, `device-verify`, `e2e-flow` and `app-feature`;
- the options and exit codes of `device-shots.mjs`;
- the rule files, the `stack.json` contract, the guard list and the `e2e` verify step with `E2E_IN_CI`.

**Experimental parts, outside the promise:** `release` (no real EAS build, update or store submission has run) and the `game`
profile with `game-engine` (no game has been tried on a device). Each says so.

What it rests on: the demo app built in release mode for an iOS simulator and an Android emulator, with five journeys
that passed twice in a row on both (0.5.0, 0.6.0). Repeating the journeys also found two last bugs, one in a flow and one in the
app: the Android notification shade did not open on every swipe, and a push service that never answers held up the settings
screen and the sign-out. The `app-feature` push reference has the fix.

**Migration note.** Nothing to do after 0.6.0. From 0.4.x or earlier, read the notes of 0.5.0.

## 0.6.0

- **New skill `app-feature`** (coverage plan, M2): sign-in and sessions, offline data and sync, push notifications, crash
  and error reports. One reference each, with a decision table, what the server must do, the mistakes that are easy to make
  and a test list. The code in the references is the demo app's (`fixtures/expo-app`): CI tests it with Jest on Node's
  SQLite, and it ran in release builds on an iOS simulator and an Android emulator.
- Not proven: a message through APNs or FCM (it needs the owner's credentials), a real crash server, a real phone, an
  OpenID Connect sign-in in the system browser.

## 0.5.0

First native trial (coverage plan, M1): a demo app (`fixtures/expo-app`, Expo SDK 58) built in release mode for the iOS
simulator and the Android emulator, with five Maestro journeys that ran twice in a row on both. What it found:

- **`device-shots.mjs` took the wrong pictures and said nothing.** On iOS the system asks "Open in <app>?" before the first
  link, and the question covered every screenshot. `--app <bundle-id>` answers it beforehand. The script now fails when two
  routes give the same picture (that question, a sign-in screen, a route that does not exist). On Android a link with `&`
  lost everything after it.
- **New reference `device-verify/references/native-builds.md`:** how to build and install a release build without an
  account or a certificate, and what the build downloads. Gradle installs a missing JDK 17 and missing SDK parts without
  asking; the reference names the two switches that stop it.
- **Screens behind sign-in:** `device-verify` says how (the project's Maestro sign-in flow first, then the links).
- **`e2e-flow`:** Maestro grants every permission unless told otherwise, does not see an iOS banner over the app, and rows of
  a list are selected by `testID` plus text. A flow resets the test server and reads back what was saved.
- **`scaffold`:** the template is pinned to an SDK past the cooldown (`default@sdk-<NN>`; plain `default` takes the newest),
  the sign-in screen is the only one open to everybody, the root layout has an `ErrorBoundary`, and Testing Library 14 needs
  `test-renderer`.
- **`test`:** Testing Library 14 is asynchronous (`await render`, `await fireEvent`); ES-module-only packages in Jest; test
  the real parts together once.
- **`expo.md`:** `Stack.Protected` and the `ErrorBoundary` rule.

**Migration note.** Run `/stack-mobile:setup --refresh` for the rule. `device-shots.mjs` now exits 1 where it used to
report covered or repeated screenshots as a success: pass `--app`, or sign in first.

## 0.4.2

- `game-engine` asks before it adds `fast-check`, like every other new dependency.
- The npm rule is right about TypeScript 7.1 again: it has a JS API now, but `typescript-eslint` and the language server do not support it, so the 6.0 pin stays.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 0.4.1

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 0.4.0

Expo's first run, found by the creative C7 trial and checked on a fresh `create-expo-app` (SDK 58)
([ADR-0027](../../docs/adr/0027-expo-first-run.md)).

- **Typecheck on a fresh clone.** The Expo template git-ignores `expo-env.d.ts`, so `tsc --noEmit` failed on every
  clone and in CI (`TS2307` for CSS modules). The recommended `typecheck` script is now
  `expo customize tsconfig.json && tsc --noEmit`: it writes the file and the typed-route types offline and leaves a
  complete `tsconfig.json` alone. Setup notes a plain `tsc` typecheck in an Expo project.
- **First `expo lint`.** Without an ESLint config, `expo lint` installs `eslint` and `eslint-config-expo` and writes
  `eslint.config.js`, exit 0, also in CI. Setup now says so while no config exists: run it once and commit the result.
  The scaffold skill does that step.
- **Export folder.** The recommended `expo:export` writes to `dist/`, which the template already ignores, instead of
  `.expo-export/`. A script that still writes `.expo-export/` without a `.gitignore` line gets a note.
- **Template agent files.** Setup notes the `expo@claude-plugins-official` plugin the template enables (optional,
  kept, how to turn it off) instead of offering it again, and notes that `AGENTS.md`'s EAS advice stays under
  stack-mobile's guards. The scaffold skill says what to do with both files in a workspace.

**Migration note.** Nothing is rewritten. In an existing Expo project, run `/stack-mobile:setup` and act on its
notes, typically: change `typecheck` to `expo customize tsconfig.json && tsc --noEmit` and add `.expo-export/` to
`.gitignore` (or export to `dist/`).

## 0.3.5

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
- `device-verify`: `open -a Simulator` fails on Xcode 27, which has no `Simulator.app` (its `DeviceHub.app` sits in
  `Xcode.app/Contents/Applications`). The skill boots with `xcrun simctl boot`, says a booted simulator needs no
  window for screenshots, and keeps `open -a Simulator` for Xcode 26 and older (creative C7 Expo trial).

## 0.3.4

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 0.3.3

- In an Expo app, the `npm` Dependabot entry that setup writes now has an `ignore:` list for the packages the SDK pins: `expo`, `expo-*`, `@expo/*`, `eslint-config-expo`, `jest-expo`, `react`, `react-dom`, `react-native`, `react-native-web` and the community native modules in Expo's `bundledNativeModules.json` (gesture handler, Reanimated, worklets, screens, safe area context, SVG, Skia, FlashList and others; the full list is in `stack.json`). Before, the `npm-minor-and-patch` group bumped them (for example `react` 19.3.0 to 19.3.1, `react-native-reanimated` 4.7.1 to 4.8.0) and `expo:check` (`expo install --check`) failed. They move only with `npx expo install --fix` or an SDK upgrade (`/stack-mobile:upgrade-deps`). A React Native app without Expo gets the entry without the list.
- Setup stays add-only: when `.github/dependabot.yml` already has an `npm` entry, setup leaves it alone and its note names the ignores the entry lacks.

**Migration note.** The Dependabot entry is not a managed file, so `/stack-mobile:setup --refresh` does not rewrite it. In an existing Expo project, run `/stack-mobile:setup`: its dry run shows a `.github/dependabot.yml` line that names the missing ignores. Add each as `- dependency-name: "<name>"` under the `npm` entry's `ignore:` key (create the key if the entry has none), then close any open Dependabot pull request that moves one of them.

## 0.3.2

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 0.3.1

- `react-native.md` gains a "Rating prompts" section: `requestReview()` only after a success moment, never on launch, after an error, mid-flow or from a button; no questions, routing or rewards around the prompt (both stores forbid review gating; [ADR-0022](../../docs/adr/0022-growth-plugin.md)). Run `/stack-mobile:setup --refresh` to update the copy in your project.

## 0.3.0

- New rule `game.md` in a new profile `game` ([ADR-0018](../../docs/adr/0018-turn-based-games.md)): a pure, seeded engine shared by app and server, a UI that never decides legality and rolls back rejected optimistic moves, UI-thread animation and per-piece memoization (60 fps on a mid-range Android device), feedback within 100 ms, optional haptics and sound, reduced motion, accessible cells and cards with tap-to-move, store and gambling rules, licences (no GPL engine inside a closed-source app). The profile is repo-scoped, so the shared engine package gets the rules too. It is detected from `chess.js`, `boardgame.io` or `react-native-game-engine`, or from engine files under a `game` path in a React Native repository; opt in by hand with `/stack-mobile:setup --profiles game`.
- New skill `game-engine`: scaffolds `packages/game-engine` (or `src/game/engine/`) with `initialState`, `applyMove`, `legalMoves`, `isTerminal`, `score` and `viewFor`, a seeded sfc32 PRNG kept in the state, `fast-check` property tests and replay fixtures. Patterns in `skills/game-engine/references/engine-patterns.md`.
- `e2e-flow`: how to play a whole game in a Maestro flow with a fixed seed, set through a debug-only deep link or launch argument that production builds never contain; in online games the local test server owns the seed.

**Migration note.** Nothing changes for an app that is not a game. In a game project, re-run `/stack-mobile:setup` to add `game.md` (or pass `--profiles game` when it is not detected). Skills and their references update with the plugin.

## 0.2.0

- New skill `e2e-flow`: Maestro flows through the `maestro` CLI, one journey per `.maestro/<journey>.yaml`, `testID` selectors, no sleeps, seeded data, `smoke` and `regression` tags; a flow must pass twice in a row. Rules in `skills/e2e-flow/references/maestro.md` ([ADR-0017](../../docs/adr/0017-stack-mobile-e2e-and-releases.md)).
- New skill `release`: over-the-air update or store build from the runtime fingerprint (a store build when it cannot tell), version bump, release notes from merged PRs, the store checklist in `skills/release/references/store-checklist.md`, then the guarded EAS command.
- Rule change in `react-native.md`: interactive elements in core journeys get a stable `testID`. Run `/stack-mobile:setup --refresh` to update the copy in your project.
- Verify: a new `e2e` step in `full`, added only when the root `package.json` has an `e2e` script. It is skipped in CI unless `E2E_IN_CI=1` is set on a runner with a simulator.
- Guarded commands (all `ask`), written into `.claude/ideal-agentic-env.json` by setup: `eas submit`, `eas update` to `production` (including `update:republish`), `eas build --auto-submit`, `eas secret:*` and `eas env:*` changes, `eas credentials`, `maestro cloud`.
- Setup notes that Expo's official Claude Code plugin exists. It is optional, and its MCP part needs a paid EAS plan.
- README translated to English.

**Migration note.** Re-run `/stack-mobile:setup` to add the guards and the `e2e` step, and `/stack-mobile:setup --refresh` for the rule change. After that, the commands above ask before they run, where they ran without a question before. A session that ran them unattended now stops for a yes.

## 0.1.2

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 0.1.1

- Labelled experimental (the marketplace description starts with `[experimental]`, and the README has a status line); [ADR-0012](../../docs/adr/0012-v1-versioning-promise.md).
- The shared setup library (`stack-lib.mjs`) was updated: Maven and Gradle manifests, a `dependencyPrefixes` condition, per-platform verify commands, conditional Dependabot entries. The LSP check now looks the binary up on PATH instead of running it. No behavior change in this plugin.

## 0.1.0

- First release: React Native and Expo profiles, the `react-native.md` and `expo.md` rules, the shared `npm-dependencies.md`.
- `setup`: formatter, verify steps (including `expo:check` and `expo:export`), the `npm` Dependabot entry, the secure storage hint, the `typescript-language-server` check.
- Skills: `scaffold` (create-expo-app), `test` (jest-expo), `upgrade-deps` (one SDK major at a time), `device-verify` (iOS simulator and Android emulator screenshots, `device-shots.mjs`).
- `expo:check` runs with `EXPO_OFFLINE=1`: online, `expo install --check` demands the newest patch of every package and breaks the 14-day cooldown; offline it compares against the installed SDK's list (found in the sample repository).
- `device-shots.mjs` counts the screenshots taken on iOS correctly (tried on a real simulator: Expo Go, iOS 17.5, light and dark).
- Native iOS and Android profiles were deferred to Phase 5.

## 0.0.1

- Skeleton created (Phase 0).
