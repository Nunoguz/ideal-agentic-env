# Maestro flow rules

## Layout

- Flows live in `.maestro/` at the app root, one user journey per file: `login.yaml`, `checkout-guest.yaml`.
- Steps shared by several journeys (signing in, accepting onboarding) go in `.maestro/subflows/` and are included with `runFlow`. Subflows have no tags, so tag filters never run them on their own.
- Every flow has at least one tag: `smoke` for the few journeys that must always work (sign in, the core action), `regression` for the rest. `maestro test .maestro --include-tags smoke` is the quick local check.

## Selectors

- Select by `id:`, which matches the React Native `testID` (the accessibility identifier on iOS, the resource id on Android).
- Visible text changes with copy edits and languages, so it is not a selector. Assert on text only when the text is the result being checked ("Order confirmed").
- A row of a list has the same `testID` as its neighbours. Add what it shows: `id: "tasks-item"` with `text: "Buy milk.*"`. `text` is a regular expression over the whole text or label.
- System dialogs have no `testID`: tap their text (`tapOn: "Allow"`), on a device in the language the flow expects.
- Never select by position (`index:`, `point:`) unless nothing else exists, and add a comment saying why.

## Waiting

- No fixed delays. Wait for the state you need:

  ```yaml
  - extendedWaitUntil:
      visible:
        id: "home-screen"
      timeout: 15000
  ```

- `waitForAnimationToEnd` is fine after a transition. A flow that only passes with a longer timeout points to a slow screen; report it.

## Data and state

- Start every flow from a known state: `launchApp` with `clearState: true` (add `clearKeychain: true` on iOS when the session lives in the Keychain).
- **Permissions:** `launchApp` grants all of them unless told otherwise, so the app's own question never shows. Pass `permissions: { all: unset }` in a flow about notifications, camera or location.
- **The server is part of the state.** Give the test server a reset, and call it from the flow with `runScript` and `http.post(...)`. The script runs on the computer, so `localhost` is right for both platforms. The same way a flow can make the server fail, end a session, or read back what was really saved (`assertTrue: ${output.tasks == "Buy milk:true"}`).
- Test accounts and fixtures are synthetic and seeded for the test. Pass them with `-e EMAIL=... -e PASSWORD=...` or an `env:` block, never hard-code a real credential in a flow, and never commit a production secret.
- A flow cleans up what it creates, or makes its data unique with a value passed in (`-e RUN_ID=...`), so two runs never collide.

## Example

```yaml
appId: com.example.app
tags:
  - smoke
---
- launchApp:
    clearState: true
- tapOn:
    id: "login-email"
- inputText: ${EMAIL}
- tapOn:
    id: "login-password"
- inputText: ${PASSWORD}
- tapOn:
    id: "login-submit"
- extendedWaitUntil:
    visible:
      id: "home-screen"
    timeout: 15000
- assertVisible:
    id: "home-greeting"
```

Run it with `maestro test -e EMAIL=tester@example.com -e PASSWORD=<seeded test password> .maestro/login.yaml`.

## Restarts, notifications and crashes

- Stay signed in, offline changes, crash reports: `stopApp`, then `launchApp` without `clearState`. `launchApp` alone starts the app again too; `launchApp: { stopApp: false }` brings it to the front.
- **Notifications:** on iOS Maestro sees one app at a time, so a banner over your app is not in its tree. Press Home first (`pressKey: Home`) and tap the banner there. On Android wait for the icon in the status bar (label "<app> notification: <title>"), then open the shade with a swipe from the top, inside `runFlow: { when: { platform: Android } }`; repeat the swipe while the notification is not visible, because the system drops some of them; start a little below the edge (`25%, 1%`). Select the notification so that the icon's label does not match too, or the tap goes to the icon. For a push from outside, `xcrun simctl push <udid> <bundle-id> payload.json` works without credentials.
- **Crashes on Android:** after two crashes close together Android covers the next start with "<app> keeps stopping". Switch that off on the test emulator: `adb shell settings put global hide_error_dialogs 1`.
- **Work in the background** (a crash report, an upload) has no element to wait for: let the script that reads the test server ask again until it is there, with an end time. On Android such work may also wait for the phone's own network, and an emulator loses that with the computer's.
- **No network:** `setAirplaneMode` works on Android only. For both, let the test server refuse every request, and test a stopped server once by hand.

## Seeded games and other random journeys

A journey with randomness (a shuffled deck, a dealt hand, a random opponent) is only testable when the seed is fixed. Then a flow can play a whole game move by move and assert the result.

- Fix the seed through a **debug-only** entry point: a deep link (`openLink: "myapp://debug/new-game?seed=42"`) or a launch argument (`launchApp: arguments: { seed: "42" }`, read with a launch-arguments library). Prefer the deep link; it needs no native code.
- The handler exists only in development and E2E builds: guard it with `__DEV__` or a build-time flag set only by a dedicated E2E build profile in `eas.json`, so it is stripped from production bundles. Treat the link as untrusted input (the `react-native.md` deep link rule): validate the seed as an integer and change nothing else.
- Add a check that proves it: a unit test that the route is not registered when the production flag is set, or a `grep` of the production export (the `expo:export` output folder, `dist/`) for the route name in the release checklist.
- **Online games:** the server owns the seed. Start the local test server with a fixed seed (for example `GAME_SEED=42` read only when `NODE_ENV=test`), never let a client choose the seed in production, and never ship a "set seed" endpoint.
- Write down the moves of the seeded game next to the flow (`.maestro/fixtures/<game>-seed-42.json`), ideally the same replay fixture the engine's tests use, so a rule change that breaks the flow also breaks a fast unit test.
- Select pieces and cards by `testID` built from stable ids (`card-r7a`, `cell-e4`), never by position on screen.

## Where it runs

- Locally, against a simulator or emulator. Maestro needs Java 17 or newer.
- This environment's CI has no native build (minutes budget), so `verify --full` skips `e2e` in CI unless `E2E_IN_CI=1` is set on a runner that has a simulator, which the project pays for.
- `maestro cloud` uploads the app binary to Maestro's device cloud. That is a third-party service: core's shell guard asks before it runs, and the data inventory must list it if the team adopts it.
- Maestro's CLI also ships an MCP server. This plugin uses the CLI only; a flow file in the repository is reviewable and runs the same way in CI.
