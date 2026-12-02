# Maestro flow rules

## Layout

- Flows live in `.maestro/` at the app root, one user journey per file: `login.yaml`, `checkout-guest.yaml`.
- Steps shared by several journeys (signing in, accepting onboarding) go in `.maestro/subflows/` and are included with `runFlow`. Subflows have no tags, so tag filters never run them on their own.
- Every flow has at least one tag: `smoke` for the few journeys that must always work (sign in, the core action), `regression` for the rest. `maestro test .maestro --include-tags smoke` is the quick local check.

## Selectors

- Select by `id:`, which matches the React Native `testID` (the accessibility identifier on iOS, the resource id on Android).
- Visible text changes with copy edits and languages, so it is not a selector. Assert on text only when the text is the result being checked ("Order confirmed").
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

## Where it runs

- Locally, against a simulator or emulator. Maestro needs Java 17 or newer.
- This environment's CI has no native build (minutes budget), so `verify --full` skips `e2e` in CI unless `E2E_IN_CI=1` is set on a runner that has a simulator, which the project pays for.
- `maestro cloud` uploads the app binary to Maestro's device cloud. That is a third-party service: core's shell guard asks before it runs, and the data inventory must list it if the team adopts it.
- Maestro's CLI also ships an MCP server. This plugin uses the CLI only; a flow file in the repository is reviewable and runs the same way in CI.
