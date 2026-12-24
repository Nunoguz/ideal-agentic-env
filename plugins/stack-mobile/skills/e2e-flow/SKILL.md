---
name: e2e-flow
description: Write and run a Maestro end-to-end flow for a React Native or Expo app on the iOS simulator or Android emulator - one user journey per .maestro/*.yaml file, testID selectors, no sleeps, passes twice in a row. Use when asked for an E2E or UI test of a journey (login, checkout, onboarding) or to test a flow on the simulator.
---

# Write an end-to-end flow with Maestro

A flow drives the real app the way a user does. It complements component tests (`test`) and screenshots (`device-verify`); it does not replace them. Read `references/maestro.md` before writing the first flow in a project.

## 1. Check the tools

- `maestro --version`. If it is missing, stop and tell the user how to install it (docs.maestro.dev; Homebrew on macOS: `brew tap mobile-dev-inc/tap` then `brew install mobile-dev-inc/tap/maestro`; it needs Java 17 or newer). Never install it from this skill, and never pipe an install script into a shell.
- A booted iOS simulator (`xcrun simctl list devices booted`) or a running Android emulator (`adb devices`). Start one and run the app as in `device-verify` step 1; ask before starting or building anything.
- Prefer a release build (`device-verify`'s `references/native-builds.md`), or a development build (`npx expo run:ios`, `npx expo run:android`), over Expo Go: the `appId` is the app's own bundle id and `launchApp` works without a deep link. Only a release build shows how the app starts and fails for users.
- Turn off Maestro's usage statistics and update check: `MAESTRO_CLI_NO_ANALYTICS=1 MAESTRO_DISABLE_UPDATE_CHECK=true`.
- With several devices, name one: `maestro --udid <udid-or-serial> test ...`. Never start a second run on a device that has one: it replaces the driver, and both fail.

## 2. Prepare the app

- Read the screens of the journey. Every element the flow touches needs a stable `testID` (the `react-native.md` rule). Add the missing ones in the app code first, named `<screen>-<element>` (`login-email`, `login-submit`).
- The journey needs known data: a seeded test account or a local API with fixtures. Never use a real person's account or data. Pass values with `maestro test -e KEY=value` and read them as `${KEY}`.
- A journey with randomness (a game, a shuffled deck) needs a fixed seed, set through a debug-only deep link or launch argument that production builds never contain. Follow "Seeded games and other random journeys" in `references/maestro.md`.

## 3. Walk the journey

Build the flow step by step instead of writing it blind:
1. Run `maestro hierarchy` on the current screen to see the ids Maestro can match.
2. Add the next steps to `.maestro/<journey>.yaml` (one journey per file, kebab-case name, `smoke` or `regression` tag).
3. Run `maestro test .maestro/<journey>.yaml` and read the output. On failure, run `maestro hierarchy` again, fix the selector or the app, and repeat.

Select by `id:` (the `testID`). Wait with `extendedWaitUntil`, never a fixed delay. End the flow with an assertion on the result the user cares about (the home screen is visible, the order number is shown), and ask the test server too when the result is a saved change.

## 4. Prove it is stable

Run the finished flow twice in a row from a clean state (`launchApp` with `clearState: true`). Both runs must pass, on iOS and on Android: the same flow file runs on both, and each platform fails in its own way. A flow that passes once and fails once is flaky: find the cause (a missing wait, shared state, an animation) instead of retrying.

If the root `package.json` has no `e2e` script, suggest `"e2e": "maestro test .maestro --include-tags smoke"`; setup then adds it to `verify --full`. It runs locally and is skipped in CI unless the runner has a simulator and sets `E2E_IN_CI=1`.

## 5. Report

Name the flow file, the platform and device it ran on, both run results, and anything not covered (for example: Android not run, no emulator available). `maestro cloud` uploads the app to a third-party service; it asks first, and only the user decides to use it.
