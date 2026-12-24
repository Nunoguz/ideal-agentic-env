# stack-mobile

> **Status:** Stable, 1.x, for React Native and Expo: it follows the versioning promise of
> [ADR-0012](../../docs/adr/0012-v1-versioning-promise.md). Proven on a demo app (`fixtures/expo-app`): release builds for
> the iOS simulator and the Android emulator, screens behind sign-in, and Maestro journeys that passed twice in a row on
> both. **Experimental parts,** which may change in a minor release: the `release` skill (no real EAS build, update or store
> submission has run) and the `game` profile with `game-engine` (no game has been tried on a device). See
> [ADR-0017](../../docs/adr/0017-stack-mobile-e2e-and-releases.md) and
> [ADR-0018](../../docs/adr/0018-turn-based-games.md). Native iOS (Swift/SwiftUI) and Android (Kotlin/Compose) profiles come
> when a project asks for them.

## What it does

- **Path-scoped rules:** `/stack-mobile:setup` writes rules for the app packages it detects into `.claude/rules/stack-mobile/`.
  - `react-native.md`: `FlatList` for data that grows, theme and dark mode from the design tokens, the four data states and offline, accessibility (role, label, 44/48 touch targets, large text), a stable `testID` on interactive elements in core journeys, tokens in the Keychain or Keystore, everything in the bundle is public, deep links are untrusted input.
  - `expo.md`: the SDK decides native package versions (`npx expo install`), a typed `app.config.ts`, only `EXPO_PUBLIC_*`, EAS secrets, the limits of over-the-air updates (`runtimeVersion` fingerprint), permission purpose strings, the privacy manifest, Play data safety, in-app account deletion.
  - `game.md` (profile `game`): turn-based games. A pure, seeded engine shared by the app and the server (multiplayer is server-authoritative), a UI that renders state and never decides legality, UI-thread animation and per-piece memoization for 60 fps on a mid-range Android device, feedback within 100 ms, optional haptics and sound, reduced motion, accessible cells and cards with tap-to-move, store and gambling rules, licences. It loads for every TypeScript file in the repository, so the shared engine package gets it too. Setup detects it from `chess.js`, `boardgame.io` or `react-native-game-engine`, or from engine files under a `game` path (`packages/game-engine/`, `src/game/engine/`) next to React Native. Opt in by hand with `/stack-mobile:setup --profiles game`. stack-node's `game-server.md` covers the server side.
  - `npm-dependencies.md`: shared with stack-node and stack-web.
- **Verify:** `fast` runs `typecheck`, `lint` and `test:unit`; `full` runs `test`, `expo:check` (`expo install --check`), `expo:export` (iOS and Android bundles without a native build, cheap on ubuntu) and `e2e`. Each step is added only when the root `package.json` has that script.
  - `e2e` (for example `maestro test .maestro --include-tags smoke`) needs a running simulator. It runs locally and is skipped in CI, unless the runner has a simulator and sets `E2E_IN_CI=1` (a macOS runner the project pays for). This repository's CI templates have no native build.
- **Guarded commands:** setup writes these into `.claude/ideal-agentic-env.json`, and core's shell guard asks before any of them runs:

  | Command | Why it asks |
  | --- | --- |
  | `eas submit` | submits a build to an app store |
  | `eas update` with `--branch`, `--channel` or `--environment` `production` (also `update:republish`) | the update reaches production users |
  | `eas build --auto-submit` | the build submits itself |
  | `eas secret:*` / `eas env:*` with `create`, `update`, `delete`, `push` | changes the project's secrets |
  | `eas credentials` | changes signing credentials |
  | `maestro cloud` | uploads the app to a third-party device cloud |

  The patterns also match `npx`, `bunx`, `pnpm dlx`, `yarn` and `eas-cli@<version>`. Preview builds, non-production updates and read-only commands (`eas build:list`, `eas env:list`) do not ask.
- **Dependabot:** setup adds the `npm` entry (weekly, 14-day cooldown, one minor-and-patch group). In an Expo app the entry also ignores the packages the SDK pins: `expo`, `expo-*`, `@expo/*`, `react`, `react-dom`, `react-native` and the community native modules in Expo's `bundledNativeModules.json` (the list is in `stack.json`). A Dependabot bump of one of them fails `expo:check`; they move with `npx expo install --fix` or an SDK upgrade (`upgrade-deps`). Setup never edits an `npm` entry that already exists (another stack plugin may have written it): it names the ignores that entry lacks, and you add them by hand.
- **Device checks:** the `device-verify` skill and `device-shots.mjs` open each screen by deep link on the iOS simulator and the Android emulator, also behind sign-in, and take light and dark screenshots; the script fails when the links did not open their screens. A reference covers release builds on your own computer and what they download. Device checks are local.
- **Hints:** setup says when an Expo app has no secure storage library. It also notes that Expo publishes an official Claude Code plugin: it is optional, nothing here depends on it, and its MCP part needs a paid EAS plan and SDK 54+.
- **Store rules:** `store-check.mjs` in the `release` skill compares the resolved Expo config with what Google Play and the
  App Store require, with the start date and the official page of each rule. It runs before a store build, not in `verify`.
- **Install protection:** `.github/scripts/install-guard.mjs` runs in `verify --fast`. It checks that the package manager
  refuses releases younger than 14 days, unreviewed install scripts, and git or tarball sources (npm 11.17+, pnpm, Yarn 4).
  Setup offers `--init`, which writes the settings; until then the step only reports.

## Skills

| Skill | How it runs | What it does |
| --- | --- | --- |
| `setup` | `/stack-mobile:setup` | Applies the contract to the project, add-only. |
| `scaffold` | `/stack-mobile:scaffold` | Creates an expo-router app with `create-expo-app` (pinned version) and hardens it. |
| `upgrade-deps` | `/stack-mobile:upgrade-deps` | Upgrades the Expo SDK one major at a time, other packages with a 14-day cooldown. |
| `test` | Automatic | Component tests with jest-expo and Testing Library. |
| `app-feature` | Automatic | Sign-in and sessions, offline data and sync, push notifications, crash reports: a reference each, with code that CI tests. |
| `device-verify` | Automatic | Light and dark screenshots on the simulator and the emulator, then a review. |
| `e2e-flow` | Automatic | A Maestro flow per journey in `.maestro/`, `testID` selectors, no sleeps, passes twice in a row; a game runs with a fixed seed set through a debug-only deep link. Needs the `maestro` CLI and Java 17; it never installs them. |
| `game-engine` | Automatic | Experimental. Writes a turn-based game's rules as a pure, seeded TypeScript engine (`packages/game-engine` or `src/game/engine/`) shared by app and server, with `fast-check` property tests and replay fixtures. |
| `release` | Automatic | Experimental. Decides between an over-the-air update and a store build from the runtime fingerprint, bumps versions, drafts release notes from merged PRs, walks the store checklist, then runs the guarded EAS command. |

## Install

Run `/core:init` and `/governance:setup` first.

```bash
claude plugin install stack-mobile@ideal-agentic-env --scope project
```

Then run `/stack-mobile:setup` in the project. After upgrading from 0.1.x, run `/stack-mobile:setup --refresh` to update the rules; setup adds the guarded commands and the `e2e` step on its next run.

## What it does not cover

- **Store rules outside the app config:** `store-check.mjs` cannot see the store consoles, the built binary (16 KB pages, code
  size) or an app without Expo. It asks about these instead. Its facts are read by hand and carry their date.
- **Bun and Yarn 1:** `install-guard.mjs` does not know Bun's settings (untested), and Yarn 1 has none. A young version that is
  already in the lockfile installs too: `npm ci` does not check its age.
- **Tried only on simulators:** push notifications through Apple's or Google's service, a real crash server and sign-in with
  an outside provider have guidance in `app-feature`, but no real account ran them.
- **Other app features:** payments and in-app purchases, maps, camera, background location, Bluetooth.
- **Native builds in CI:** the verify steps only bundle the JavaScript. Native builds were tried by hand, on a simulator and
  an emulator (release mode, no signing certificate). An EAS build and a store submission have not been tried yet.
- **Native Swift and Kotlin apps, and Flutter.**
- **Physical devices:** `device-verify` uses the simulator and the emulator.
