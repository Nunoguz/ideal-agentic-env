---
name: setup
description: Wire ui-audit into the current project - the audit engine as managed files in .github/scripts/ui-audit/, a ui-audit/config.json draft, git-ignored output, a path-scoped rule and the readiness checklist. Add-only; asks before adding Playwright or axe. Use only when the user runs /ui-audit:setup or explicitly asks to set up the UI audit.
disable-model-invocation: true
argument-hint: "[--refresh] [--adopt a,b]"
---

# Set up the UI audit

`scripts/setup.mjs` in this skill's directory applies the plugin's `stack.json` contract with the shared setup code. It
never overwrites a file the project owns. Run `/core:init` first.

## 1. Dry run

Run `node "<this skill's directory>/scripts/setup.mjs" --target . --dry-run`. Show the user every `create`, `update`
and `skip` line and the notes, and ask them to confirm. A project with neither a web framework nor a mobile app
(an `AndroidManifest.xml`, an Xcode project, or React Native or Expo) gets nothing.

## 2. Apply

Run the same command without `--dry-run`. It installs:
- **The engine:** `.github/scripts/ui-audit/` (`cli.mjs`, `core/`, `drivers/`, `rules/`), each file with the managed
  mark, so `--refresh` can update it later. The CI gate and local runs use this same copy.
- **The CI gate:** `.github/workflows/ui-audit-gate.yml`, a managed workflow with pinned actions. It runs the audit in
  replay mode on every pull request and skips itself until the project has a fixture and `targets.web.start`.
- **The configuration:** `ui-audit/config.json`, a draft with one screen and safe defaults (writes blocked, only
  `localhost` and `127.0.0.1` allowed, a `neverClick` list). It is the project's file from now on.
- **`ui-audit/.gitignore`:** keeps `ui-audit/out/` (screenshots, snapshots, results), sign-in sessions
  (`ui-audit/auth/`) and raw recordings out of git.
- **A rule:** `.claude/rules/ui-audit/ui-audit.md`, loaded when files under `ui-audit/` are edited.

## 3. Dependencies (ask first)

The engine drives the app with the project's own Playwright and runs the project's `@axe-core/playwright`. If the
notes say either is missing, ask the user before adding it, with a version past the 14-day cooldown (the note gives
the `--before` date):

```bash
npm install -D @playwright/test @axe-core/playwright --before <date from the note>
npx playwright install chromium
```

A matrix with WebKit, Firefox or `matrix["mobile-web"]` needs those browsers too:
`npx playwright install $(node .github/scripts/ui-audit/cli.mjs browsers)`.

Without axe the audit refuses to run unless `rules.override.axe` is `"off"`, so accessibility is never skipped
silently.

## 4. Configure and check readiness (web)

1. Run `node .github/scripts/ui-audit/cli.mjs init`. It writes `ui-audit/ui-audit.schema.json` for editors and keeps
   the existing config.
2. Run `node .github/scripts/ui-audit/cli.mjs readiness` and give the user its checklist: test ids on key elements,
   a token source, intentional line clamping, `data-pii` on sensitive elements, a theme switch, and whether a build runs
   without signing in. Missing items are advice, not blockers.
3. Help the user list the screens in `ui-audit/config.json`: a stable `key`, a `route` (or `discover` to take a few
   detail pages from a list), `primary` for the element that must be in the first screen, and `state.click` for a
   dialog or tab. A screen with no address (a wizard's later step) takes `steps` from its route: `click`, `fill`,
   `select`, `check`, each move followed by a `waitFor` on something only the next screen shows, and `answers` for a
   write the wizard waits for (read the plugin README, "Screens without an address"). Read the page's code for the
   selectors, use made-up values, and give each step its own `key`. `targets.web.baseUrl` takes `${UI_AUDIT_BASE_URL}`; set it when the app runs elsewhere than
   `http://localhost:3000`. Only local, preview and staging hosts are allowed.

4. For the CI gate: set `targets.web.start` (and `targets.web.build`) to the commands that serve a production-like
   build, list read-only POST endpoints (search, GraphQL queries) in `safety.readOnlyPosts`, then have the user run
   `node .github/scripts/ui-audit/cli.mjs record` against a running local build and review the fixture diff before
   committing `ui-audit/fixtures/app.har`. If screens need a signed-in user, the user runs `cli.mjs login` once first.

## 5. Android apps

1. Run `node .github/scripts/ui-audit/cli.mjs doctor android`. It checks Appium (4 for current drivers), the UiAutomator2
   driver, a JDK, the Android SDK, adb, the emulator and an AVD, and prints the fix for each one that is missing. Ask
   the user before installing anything; ui-audit installs nothing itself.
2. Fill `targets.android` in `ui-audit/config.json`: `package` (required), `activity` or a built `app` (.apk),
   `device` (`{ "kind": "emulator", "avd": "<name>" }` or a serial) and `writeProtection`. Screens take a `deepLink`,
   an `intent` (`{ "action", "uri" }`) or `steps` (`tap`, `back`, `waitMs`) instead of a route; `matrix.android` lists
   devices, themes, `fontScale` and `orientation`.
3. Write protection is required and fail-closed: `writeProtection` names the project's own WireMock (`kind:
   "wiremock"`, with at least one stub for POST, PUT, PATCH or DELETE) or mitmproxy (`kind: "mitmproxy"`) that the app
   talks to. A run refuses to start, before touching the device, when it is not reachable. ui-audit never installs
   either; help the user point the debug build at it.
4. A run: `node .github/scripts/ui-audit/cli.mjs run --platform android [--boot]` (`--boot` starts the AVD when no
   device is attached). It sets theme, font scale, rotation and animation scales through adb and always puts them
   back; after a crash, `cli.mjs restore android` restores them. `targets.android.hybrid: true` also measures the
   app's WebViews with the web rules.

## 6. iOS apps and real mobile browsers (macOS)

1. Run `node .github/scripts/ui-audit/cli.mjs doctor ios`. It checks Xcode, `xcrun simctl`, an iOS runtime, a
   simulator, Appium and the XCUITest driver, and prints the fix for each one that is missing. Ask the user before
   installing anything.
2. Fill `targets.ios`: `bundleId` (required), a simulator `app` (.app) to install if it is not installed, `device`
   (`{ "kind": "simulator", "name": "iPhone 17", "runtime": "iOS-27-0" }` or a `udid`), `deepLinks` and
   `writeProtection` (required, fail-closed, as on Android; the simulator reaches the Mac at `localhost`). Screens take
   a `deepLink` or `steps`. `matrix.ios` lists devices, themes, `dynamicType` (`XS` to `AX5`) and `orientation`.
   Elements are found by their `accessibilityIdentifier`: suggest adding one to controls that lack it.
3. `hybrid: true` measures the app's WebViews with the web rules. A WKWebView must set `isInspectable = true` in debug
   builds, or the run notes it cannot see inside.
4. A run: `node .github/scripts/ui-audit/cli.mjs run --platform ios [--boot]`. It sets appearance, Dynamic Type and
   Reduce Motion through `simctl` and always puts them back; after a crash, `cli.mjs restore ios` restores them.
5. Real mobile browsers: add `"engine": ["ios-simulator"]` (Safari) or `["android-emulator"]` (Chrome) to a
   `matrix["mobile-web"]` entry, with `targets.web.devices` naming the simulator or emulator and
   `targets.web.writeProtection`. Set `matrix.web` to `[]` for a run with no Playwright. Chrome needs a Chromedriver
   that matches the emulator's Chrome: `targets.web.appium.chromedriverAutodownload: true` lets Appium fetch it (ask
   first; the Appium server must run with `--allow-insecure '*:chromedriver_autodownload'`).

Then suggest a first audit (`/ui-audit:audit`, or ask "audit the UI").

## Updating after a plugin upgrade

Run the dry run with `--refresh`. It updates engine files nobody edited (ADR-0008). A file that was edited by hand shows
as `skip`: show the difference with `node "<this skill's directory>/scripts/setup.mjs" --target . --print <path>` and
replace it only when the user says so (`--adopt <path>`).
