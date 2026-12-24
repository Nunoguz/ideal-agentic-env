# ui-audit

> **Status:** Stable, 1.x, for web applications (Chromium, WebKit, Firefox and Playwright's emulated phones) and for Android and
> iOS apps through Appium: it follows the versioning promise of [ADR-0012](../../docs/adr/0012-v1-versioning-promise.md). A
> new or better rule may report more in a minor release, as a warning; a rule starts to fail the gate only in a major one.
> **Experimental parts,** which may change in a minor release: real Safari and Chrome (`ios-simulator`,
> `android-emulator`), WebViews inside apps (`hybrid`) and the AI review (`/ui-audit:review`)
> ([ADR-0028](../../docs/adr/0028-ui-audit-plugin.md), amendment).

`design:ui-verify` answers "does the screen I just changed look right?". `ui-audit` answers "what is wrong with this
application?": every configured screen and theme is measured by deterministic rules for layout, touch, type, colour,
content and accessibility defects. Each finding comes with evidence (a screenshot, a box, the measured values) and a
stable identity, so later runs report only what is new or resolved. See [ADR-0028](../../docs/adr/0028-ui-audit-plugin.md)
and [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md).

## Installation

Tick `ui-audit` in `/core:plugins`, or install it by hand after `/core:init`:

```bash
claude plugin install ui-audit@ideal-agentic-env --scope project
```

Then run `/ui-audit:setup` in Claude Code. The engine uses the project's own `@playwright/test` and
`@axe-core/playwright`; setup asks before adding them.

## What it does

- **`/ui-audit:setup`** (user-only): installs the engine in `.github/scripts/ui-audit/` and the CI gate in
  `.github/workflows/ui-audit-gate.yml` as managed files (`--refresh` updates them), a `ui-audit/config.json` draft
  and `ui-audit/.gitignore` (output, sign-in sessions and raw recordings stay out of git), and prints a readiness
  checklist.
- **`audit`** (also "audit the UI", "UI/UX denetimi yap"): runs `node .github/scripts/ui-audit/cli.mjs run`, reads
  `ui-audit/out/findings.md` and the evidence, and reports new, open and resolved findings.
- **`/ui-audit:review`** (user-only): the visual AI review of the last audit, with read-only subagents (see below).
- **`/ui-audit:report`** (user-only): the decision report, a private Claude artifact or a static HTML file (see below).
- **`/ui-audit:plan`** (user-only): the "do" decisions as a phased plan and work-github work items (see below).
- **The CLI:** `init` (schema and config draft), `run [--screens a,b] [--replay] [--edge a,b] [--start]
  [--summary <file>]`, `record`, `login`, `diff`, `baseline update [--images]`, `rules test | list` (the project's own
  rules), `rules stats` (decisions and the false-positive rate per rule), `compare` (the first audit against now), `sarif [--out <file>] [--all]`, `readiness`, `browsers` (the
  Playwright browsers the matrix needs). Exit codes: 0 pass, 1 a new finding
  whose rule is an error, 2 an audit or config error (a request missing from the fixture included), 3 the shield
  refused a host or a control, or a secret stopped a recording. `review prepare | collect | merge`, `report` and
  `decisions import` serve the two skills above, `plan` and `plan fill-pbi` the plan; exit 4 means the review is over
  its cap. No command calls a model, and none calls GitHub.

## The AI review

Rules measure; the AI judges what rules cannot. It runs only in a Claude Code session, on request, never in CI.

- **Two eyes, independent of the rules.** The bug eye looks for overflow, overlap, clipping, mobile breakage and
  unreadable contrast, and gives no design advice (`--gate-like` runs it alone). The design eye judges hierarchy,
  language, liveliness and empty states, placement of actions and consistency. Both are the read-only
  `ui-audit:visual-reviewer` agent; with `design` installed the design eye is `design:design-critic`.
- **What the model sees:** per screen and combination, the first screen and the full page in viewport-high sections,
  and a summary from the Snapshot (screen, primary element, visible text). Never the rule results. Screens in
  `safety.aiExcludeScreens` are never sent, and `safety.mask` areas stay painted over.
- **The contract:** each answer is `{ screen, combo, findings: [{ class, category, severity, title, observation,
  recommendation, evidence: { image, box }, confidence }] }`; the engine drops a finding without a box, on an unknown
  image or of the other eye's categories, keeps at most `ai.maxFindingsPerScreen` (8) per screen and eye with a
  category balance, and asks for findings in `output.report.locale`.
- **Only what changed:** `review prepare --changed` leaves out screens that look the same as their baseline image
  (`baseline update --images`), so a second review costs only the screens that moved.
- **The cap:** screens × combinations × eyes over `ai.maxScreenCombos` (40) needs the user's yes.
- **Crops** are cut in the browser with a canvas and checked against the screenshot pixel by pixel (a full-page crop
  at the wrong offset would make the model judge the wrong area).
- **Verifier and merge:** `ui-audit:finding-verifier` re-checks every high-severity AI finding against its crop and
  the measured elements in its box; rejected ones are left out. An AI finding whose box meets a rule finding merges into
  it (`rule+ai`, higher confidence, same id and fingerprint); others are unverified AI findings with a warning gate.
  AI findings never fail the gate and never enter the baseline. `results.json` `ai` records the model, the agents and
  the verifier's tally.

## The decision report

`/ui-audit:report` asks once whether the team wants a **private Claude artifact** (decisions kept in the artifact's
data, read back by the skill) or a **static HTML file** (`ui-audit/out/report/report.html`, decisions saved to
`ui-audit/decisions.json` with `decisions import`, reviewable in pull requests), and records the answer in
`output.report.type`. The report has filters (class, severity, screen, decision), evidence crops, do / later / won't
with a reason and a note, screen scores and a gallery of first screens. Decisions are keyed by fingerprint, so they
survive new runs. The artifact starts private and leaves out images of screens kept from the AI; sharing it is the
user's step.

## The fix plan and work items

`/ui-audit:plan` needs [`work-github`](../work-github/README.md) set up (`/work-github:setup`); without it the skill
says what is missing and stops. From the decisions it writes `docs/plans/ui-audit-<date>.md`:

1. **Bug fixes:** broken layout, wrong content and accessibility errors (`bug`, `content` and `perf` findings, and
   `a11y` errors).
2. **Design foundation:** fixes that belong in tokens and shared components: type scale, touch targets, colour and
   theme, focus, boxes that grow with their text, and anything found on several screens.
3. **Screen by screen:** the rest, grouped by screen.
4. **Closing check:** the audit again, every fingerprint of the plan resolved in `cli.mjs diff`, the gate green.

Each "do" finding gets one work item in work-github's schema: a GitHub issue (`gh issue create` with
`type:<type>` and `status:needs-triage`) or a local PBI (work-github's `pbi.mjs new`, then `cli.mjs plan fill-pbi`).
Each item has the observation, the element and the measured values, testable acceptance criteria (the fingerprint is
no longer reported, the rule's own outcome, the gate passes), the evidence crop
(`docs/plans/ui-audit-<date>/<fingerprint>.png`, embedded with `--evidence-url`) and the line
`ui-audit fingerprint: <fingerprint>`. The engine builds every request; the skill shows the list and creates nothing
before the user's yes. A finding whose fingerprint is already in an issue (`--existing`, the output of
`gh issue list --json number,url,title,body,state`) or in `docs/pbi/` gets no second item. Screens in
`safety.aiExcludeScreens` get no image.

## Browsers and mobile web

```json
"matrix": {
  "web": [{ "size": "1440x900", "theme": ["light", "dark"], "engine": ["chromium", "webkit", "firefox"] }],
  "mobile-web": [{ "device": "iPhone 15", "engine": ["webkit", "chromium"], "theme": ["light", "dark"] }, { "device": "Pixel 8" }]
}
```

- `matrix.web[].engine` picks the desktop engines (default Chromium). `matrix["mobile-web"]` audits `targets.web` in an
  emulated phone: a Playwright device name (`devices[...]`: viewport, device pixel ratio, `isMobile`, `hasTouch`, user
  agent) on WebKit and/or Chromium (default: the device's own, WebKit for Apple devices). Firefox cannot emulate a
  mobile device. Install the browsers with `npx playwright install $(node .github/scripts/ui-audit/cli.mjs browsers)`;
  a missing one stops the run with that command.
- One defect seen in several engines or themes is one finding (the combination class leaves them out); its
  combinations say where it shows. WebKit catches iOS-Safari-only bugs that Chromium does not show.
- What emulation cannot show (checked with Playwright 1.65.2): no engine opens an on-screen keyboard, and only
  Chromium accepts `env(safe-area-inset-*)` values (through the DevTools protocol). `safe-area` is judged on Chromium
  with the device's insets (iPhones; `safeArea` in the matrix entry overrides them) and `keyboard-cover` is a geometric
  estimate; both report confidence below 1 (0.5 and 0.2 on WebKit's fixed bars).
- **Real mobile browsers.** `"engine": ["ios-simulator"]` audits the screen in Safari on an iOS Simulator and
  `["android-emulator"]` in Chrome on an Android emulator, through Appium. `targets.web.devices` names the simulator
  (`{ "name": "iPhone 17", "runtime": "iOS-27-0" }`) and the emulator (`{ "kind": "emulator", "avd": "Pixel_8" }`);
  `targets.web.writeProtection` is required (fail-closed, as for apps); `--boot` starts them. There the on-screen
  keyboard really opens: `keyboard-cover` measures the focused input against it (confidence 0.9), and `safe-area` reads
  the browser's own insets. axe-core runs injected when the project has `axe-core`. The Android emulator reaches the
  app's `localhost` port through `adb reverse`. Set `matrix.web` to `[]` for a run without Playwright. Chrome needs a
  Chromedriver for the emulator's Chrome: `targets.web.appium.chromedriverAutodownload: true` lets Appium download one
  (the Appium server must allow `chromedriver_autodownload`).

## Screens without an address (web steps)

The later steps of a wizard, or a result that shows only after a form, have no route of their own. `steps` lead there:

```json
{ "key": "checkout-review", "route": "/checkout",
  "steps": [
    { "fill": "#name", "value": "Ada Example" }, { "select": "#country", "value": "nl" }, { "check": "#terms" },
    { "click": "text=Next" }, { "waitFor": "h1:has-text('Delivery')" },
    { "click": "text=Continue" }, { "waitFor": "h1:has-text('Review')" }],
  "answers": [{ "url": "**/api/checkout/address", "status": 201, "body": { "id": 7 } }] }
```

- One action per step: `click`, `fill` and `select` (with `value`), `check`, `waitFor` or `waitMs`, with Playwright
  selectors. There is no key press, so Enter never submits a form. Use made-up values: the file is committed.
- **The shield stays on.** Before a click or a tick the label is checked against `neverClick`, and a control without a
  readable label is left alone. A write is still blocked. When the wizard goes on only after a write, `answers` lets the
  auditor answer it itself; the request never reaches the network, and the report lists it as answered.
- **The list ends with proof.** The last action must be a `waitFor` that only this screen satisfies. If it does not
  appear, or was already there before the click, the run is an audit error (exit 2) and names the write that was
  blocked on the way. So a form that refused to go on is never measured as the step after it.
- Give every step of the wizard its own screen with its own `key`. A screen with steps starts in a fresh browser
  session, and so does the one after it, so a draft kept in the browser changes nothing. Console errors count from the
  last click on, and `slow-first-content` is left to the route's own screen.
- `record` takes the same steps. In a replay with edge cases, a screen that an empty list or an API error closes off is
  listed as "not reached" instead of failing the run.

## Fixtures, replay and the CI gate

1. **Record.** `node .github/scripts/ui-audit/cli.mjs record` opens every screen of the running app (a local or
   staging build), keeps the API requests that match `data.replayUrls` (default `**/api/**`), anonymizes them and
   writes `ui-audit/fixtures/app.har`. Review its diff, then commit it. Ids are replaced too, except those a screen's
   `route` names: the configuration already holds them. An app whose server fetches the data has nothing to record here.
2. **Replay.** `run --replay` serves those requests from the fixture; the app itself (HTML, scripts) still comes from
   the running build. A request the fixture lacks fails the run with "refresh the fixture"; record again after the API
   changes.
3. **Edge cases.** `run --replay --edge long-text,empty-list` (or `matrix.edgeCases`) injects very long text, long
   unbroken ids, empty or very long lists, big numbers, an API error or a slow answer into the replayed data. Scoped
   cases go in a file named by `data.edgeCases`: `{ "cases": [{ "name": "orders-empty", "use": "empty-list", "urls":
   ["**/api/orders*"] }] }`.
4. **The gate.** Set `targets.web.start` (and `targets.web.build` if needed), for example `npm run preview`. The
   `ui-audit-gate` workflow then builds and starts the app, runs `run --replay --start`, fails on a new error finding
   measured with at least `gate.minConfidence` (default 0.8; lower ones are listed as "to confirm") or an audit error, writes the diff to the job summary and uploads `ui-audit/out/` (anonymized data only; on a public
   repository the artifact is public). It makes no model calls and skips itself until a fixture and a start command
   exist.

**Sign-in.** `cli.mjs login` opens a visible browser; a person signs in once and the session is kept in
`ui-audit/auth/` (`targets.web.auth.mode`: `"storage-state"` or `"profile"`). Session files must be git-ignored: the
engine refuses a path git would commit. Replay needs no session, so the gate runs without one.

**Suppressions.** `ui-audit/suppressions.json` silences a finding on purpose: `{ "suppressions": [{ "fingerprint":
"…", "reason": "third-party widget", "owner": "@web-team", "expires": "2027-03-31" }] }` (or `rule` with an optional
`screen` and `path`). Reason, owner and expiry are required. After the expiry date the finding is new again and fails
the gate.

## Native Android

```json
"targets": { "android": { "package": "com.example.app", "activity": ".MainActivity", "device": { "kind": "emulator", "avd": "Pixel_8" },
  "writeProtection": { "kind": "wiremock", "url": "http://127.0.0.1:8089" } } },
"matrix": { "android": [{ "theme": ["light", "dark"] }] },
"screens": [{ "key": "settings", "deepLink": "myapp://settings" }, { "key": "cart", "steps": [{ "tap": "id:open_cart" }] }]
```

- `node .github/scripts/ui-audit/cli.mjs run --platform android` drives the app with the project's Appium (checked with 4.0.2, UiAutomator2 10.4.1 and XCUITest 13.8.5; drivers from the last months need Appium 4)
  and the UiAutomator2 driver over W3C WebDriver; the client is plain `fetch`, with no dependency. `--boot` starts the
  AVD when no device is attached. `cli.mjs doctor android` checks Appium, the driver, a JDK, the SDK, adb, the emulator
  and an AVD and prints the fix for each missing one; ui-audit installs none of them.
- The element tree becomes the same Snapshot the web rules read, in dp and sp, so the 48 dp touch target and 12 sp text
  thresholds apply. Screens open by `deepLink`, `intent` (`mobile: startActivity`) or `steps` (`tap` with `id:`, `desc:`,
  `text:` (scrolled into view) or `textContains:`, `back`, `waitMs`). A WebView is measured in its own context and
  placed inside the native screen. Logcat lines of the app's process become `console-error` findings.
- Theme (`cmd uimode night`), font scale and rotation are set through adb; animation scales are set to 0 and the
  accelerometer is locked for the run. Only the settings that are changed are saved (`ui-audit/out/android-restore.json`)
  and they are put back when the run ends, fails or crashes; `cli.mjs restore android` puts back what a killed run left.
  `clockExtra` passes a frozen time to the app as an intent extra when it supports one.
- Each base screen is measured again at font scale 2.0 (`font-scale`; Android 14+ scales large text less, which the
  size estimate follows), in landscape (`orientation`) and during a scroll (`jank`, from `dumpsys gfxinfo`).
- The Accessibility Test Framework (ATF) is an Android library that needs the app's views on the device: running it
  would mean building an instrumentation APK into the app. ui-audit does not change the app, so it redoes ATF's checks
  that the element tree can answer as `atf/*` rules (low confidence); touch target size and contrast are
  `small-target` and `contrast`.
- What an emulator cannot tell: its software renderer drops frames a phone would not, so `jank` on an emulator has
  confidence 0.2. Text sizes come from UiAutomator2's extra rendering info, which some screens leave out; then
  `text-truncated` has nothing to measure and `font-scale` compares the screen at both scales instead.

## Native iOS

```json
"targets": { "ios": { "bundleId": "com.example.app", "device": { "kind": "simulator", "name": "iPhone 17", "runtime": "iOS-27-0" },
  "writeProtection": { "kind": "wiremock", "url": "http://127.0.0.1:8089" }, "hybrid": true } },
"matrix": { "ios": [{ "theme": ["light", "dark"] }] },
"screens": [{ "key": "settings", "deepLink": "myapp://settings" }, { "key": "cart", "steps": [{ "tap": "id:open_cart" }] }]
```

- `node .github/scripts/ui-audit/cli.mjs run --platform ios` (macOS) drives the app on a simulator with the project's
  Appium and the XCUITest driver. It finds the simulator by name or UDID (`--boot` boots it; it never creates one),
  installs `targets.ios.app` when given and opens screens by deep link (`mobile: deepLink`) or `steps`.
  `cli.mjs doctor ios` checks Xcode, `simctl`, a runtime, a simulator, Appium and the driver.
- The element tree becomes a Snapshot in points, so the 44 pt touch target and 11 pt text thresholds apply. XCUITest
  gives no font size: it is estimated from a text's height (`small-text` at confidence 0.5). The safe area comes from
  the status bar (top) and the home indicator (34 pt bottom on Face ID iPhones); `targets.ios.safeArea` overrides it.
  `os_log` errors and faults of the app's process become `console-error` findings (Apple's own subsystems left out;
  `logSubsystems` narrows them further).
- Appearance and Dynamic Type are set with `xcrun simctl ui`, Reduce Motion with the simulator's accessibility
  defaults. Only the changed settings are saved (`ui-audit/out/ios-restore.json`) and they are always put back;
  `cli.mjs restore ios` puts back what a killed run left.
- Each base screen is measured again at Dynamic Type AX5 (`font-scale`), in landscape (`orientation`) and with the
  keyboard open on its first text field (`keyboard-cover`, measured). Xcode's accessibility audit runs through
  `mobile: performAccessibilityAudit` (`xcui-audit/*`: hit region, contrast, Dynamic Type, clipped text, element
  description and more); its clipped text at AX5 feeds `font-scale`.
- **Hybrid apps.** With `hybrid: true` (Android or iOS) each WebView the driver can see is measured as a web page in its
  own context: the web rules and injected axe-core run on it, in a separate combination (`…+webview`). On iOS a
  WKWebView must be `isInspectable` (debug builds).

## Safety

The auditor is read-only, enforced in code and tested on both paths:

- every request other than GET and HEAD is aborted and listed as "blocked by the auditor"; WebSockets are closed and
  service workers blocked. `safety.blockWrites` cannot be set to `false`;
- only hosts in `safety.allowHosts` are opened, and a host that looks like production (no `localhost`, private IP,
  `.test`/`.localhost` name or staging, dev, qa, preview label) is refused even when listed. A server redirect to
  another host is refused after the fact;
- a control whose label matches `safety.neverClick` or the built-in list (`Delete`, `Submit`, `Pay`, `Sil`, `Gönder`,
  `Onayla`, `Öde` and more) is never clicked, and neither is one whose label cannot be read or that has none;
- `answers` of a screen never let a write through: the auditor answers it in the browser, for the listed endpoint only;
- `safety.readOnlyPosts` lets through POSTs to listed search or GraphQL endpoints that only read; a GraphQL mutation or
  subscription, a body that cannot be checked (a persisted query) and a catch-all glob are still blocked. In replay
  those POSTs come from the fixture;
- screenshots stay in `ui-audit/out/`, which is git-ignored; `safety.mask` selectors are painted over in them and their
  text is replaced with bullets of the same length in the Snapshot. `safety.aiExcludeScreens` marks screens the AI
  review never sees (a misspelled key is a config error);
- an Android run needs `targets.android.writeProtection`: the project's own WireMock (with at least one stub that
  answers POST, PUT, PATCH or DELETE) or mitmproxy, which the app's writes go to. The run checks it is reachable before
  it touches the device and refuses to start otherwise (fail-closed); ui-audit never installs either. On an emulator
  the device proxy is set to it (`10.0.2.2`) for the run and removed after. An iOS run needs
  `targets.ios.writeProtection` the same way; the simulator uses the Mac's network, so it reaches the stand-in at
  `localhost` and a mitmproxy must be the Mac's proxy (`deviceProxy` is refused). Real device browsers need
  `targets.web.writeProtection`;
- a recording is anonymized and secret-scanned before it is written, and the raw capture (kept outside the project)
  is deleted after success and after every failure. Replay refuses a fixture that `record` did not write or that holds
  a secret.

## Visual regression

`cli.mjs baseline update --images` keeps the last run's full-page screenshots in `ui-audit/baseline-images/`
(`output.baselineImages`), one per screen and combination; commit them with the baseline. Every later run compares its
screenshot with that image in Node (`node:zlib`, no browser and no dependency): a pixel counts when its perceptual
colour distance (YIQ, threshold 0.1) is over the limit and it is not anti-aliasing (a one-pixel shift of an edge), the
pixels are grouped into regions on a 16 px grid, and tiny regions are dropped. A change is a `visual-diff` finding
(warning): one per screen and combination class, one instance per region, with the elements inside each region and a
diff image (`ui-audit/out/diff/`) as evidence. An intended change is accepted with `baseline update --images`. Take the
baseline images where the gate runs (the gate uploads `ui-audit/out/` as an artifact): fonts render differently on
macOS and Linux.

## Design tokens, states and performance

- **`off-token`** reads the tokens from the page itself (every CSS custom property its stylesheets declare, resolved by
  the browser) and from token files: `rules.tokens` globs, else `design.tokenFiles` when the `design` plugin set the
  project up, else the design plugin's default globs (CSS and SCSS variables, Tailwind `@theme`, W3C Design Tokens
  JSON, colour and length literals in TS or JS token modules). It reports colours, paddings and radii that no token has,
  once per value and screen. Without tokens it is silent.
- **`component-drift`** compares controls of one kind (tag, role, filled or plain) across the screens of a combination
  and reports the one whose height, text size, weight or radius differs from the clear majority.
- **`states`** moves the pointer over and focuses the first screen's controls (nothing is clicked): a state that
  changes the size or moves other controls (`states/shift`), drops the contrast (`states/contrast`) or shows nothing on
  hover (`states/no-hover`, low confidence), a disabled control that looks enabled (`states/disabled`), and, in a
  replay with edge cases, an empty list or a failed API that silently drops content (`states/empty`, `states/error`) or
  slow answers with no loading indicator (`states/loading`).
- **`forced-colors`** measures the page again under `forced-colors: active` (Chromium; WebKit only matches the media
  query and Firefox keeps the context's setting).
- **`rtl`** measures the page again with `dir="rtl"` when `app.rtl` is true or a locale is right to left.
- **`slow-first-content`** is LCP on a Chromium reload with Lighthouse's slow 4G and a 4× slower CPU (the plain load on
  WebKit and Firefox), and **`long-task`** the slowest interaction the driver itself made (the screen's state click,
  the Tab walk) by Event Timing, with long tasks on Chromium.

## Custom rules

A team adds its own rules in the folder `rules.custom` names (for example `ui-audit/rules/`), one module per rule:

```js
// ui-audit/rules/no-lorem.mjs
import { defineRule } from "../../.github/scripts/ui-audit/rules/api.mjs";

export default defineRule({
  id: "shop/no-lorem", // <namespace>/<name>; not a built-in rule or engine (axe, atf, xcui-audit, states, …)
  platforms: ["web", "mobile-web"],
  gate: "error",
  title: "Placeholder copy on screen",
  check(snapshot) {
    return snapshot.nodes.filter((n) => /lorem ipsum/i.test(n.text)).map((n) => ({ node: n, observation: `"${n.text}" is placeholder copy.` }));
  },
  fixtures: { bad: ["fixtures/no-lorem-bad.json"], good: ["fixtures/no-lorem-good.json"] },
});
```

`check` reads the Snapshot (`.github/scripts/ui-audit/core/types.mjs`) and returns issues: `{ node }` or
`{ path, bounds }`, an `observation`, and optionally `measured`, `confidence`, `severity` and `rule`
(`<id>/<sub-rule>`). Fixtures are `{ "description", "snapshot" }` files like the plugin's own. Every run, the CI gate
included, runs the fixtures first: a rule whose bad fixture gives no issue or whose good fixture gives one is an audit
error and does not run. A rule that throws is an audit error for that screen (exit 2), never ignored. Its findings
count like built-in ones: an `error` rule fails the gate, and fingerprints, suppressions, the baseline and the report
work the same. `cli.mjs rules test` runs the fixtures and `rules list` lists the rules.

Custom rules are the project's own code. They load only from paths inside the project root (no `..`, no absolute path
elsewhere, no symbolic link out) and run in the audit's own Node process with no sandbox: review them as you review the
rest of the repository.

## The closing comparison and SARIF

The first `baseline update` keeps the audit in `ui-audit/first-audit.json` (`output.firstAudit`). `cli.mjs compare`
sets the last run against it in `ui-audit/out/compare.md`: findings by class and rule, fixed and new fingerprints, and
per screen the page height in screens, whether the primary element is in the first screen and the number of distinct
type sizes, colours, radii and spacings. `cli.mjs sarif` writes `ui-audit/out/results.sarif` (SARIF 2.1.0) for GitHub
code scanning or another viewer: one rule per ui-audit rule, `error` or `warning` as the gate, each result located at
the screen's `key` line in `ui-audit/config.json`, and the finding's fingerprint in `partialFingerprints`
(`primaryLocationLineHash`, which GitHub reads, and `uiAudit/v1`). Suppressed, resolved and AI findings stay out unless
`--all`. Uploading it is the project's choice (`github/codeql-action/upload-sarif`, which needs
`security-events: write`).

## Rules

`cli.mjs rules catalog` lists every built-in rule; `cli.mjs rules explain <id>` shows one: what it measures, its
thresholds with this project's overrides, the fix and its references. Layout findings (`text-spill`, `text-clipped`,
`offscreen-x`, `page-overflow-x`, `covered`, `ancestor-clip`, `text-overlap`, `squeezed`, `pseudo-loc`, `font-scale`)
name a **likely cause** when the computed style shows one, in the observation and as `measured.cause`: "white-space:
nowrap keeps the text on one line in a 140 px wide box", "[data-testid="price"] is positioned (absolute) and does not
move when the other text grows". A test keeps this table in step with the rules and their gates.

**Web-only rules, and why.** A rule runs on native only where the accessibility tree has the data it measures, and
only after it stays silent on a real recorded tree (the native clean corpus). The native trees have no colours,
no CSS and no network log. So `off-token`, `component-drift`, `type-scale`, `near-alignment`, `spacing-rhythm` and
`primary-action-count` (styles), `failed-request`, `broken-image`, `missing-font` and `image-*` (the network and
image sizes), and `heading-structure` (iOS and Android headings have no level) stay web-only. `case-consistency`,
`caps-length` and `button-wrap` stay web-only because a native tree gives the text before Android's `textAllCaps`
and without its line count, so they would judge text the user never sees. 

**`rtl` on native** starts the app again in a right-to-left language and puts it back, on light combinations. Only the app
changes, never the device: Android 13 and newer keep a language per app (saved before the run, restored after it, also after a
crash; an older Android is not measured and a note says so), and on iOS the language is a launch argument that ends with that start.
An app that mirrors nothing is one finding per screen, not one per element.
On iOS the direction is forced, also for React Native, so the layout is measured even before the app has a translation. The
rule therefore does not notice that an iOS app lacks the right-to-left localization it needs to mirror for its users.

| Rule | Measures | Gate |
| --- | --- | --- |
| `offscreen-x` | element outside the viewport left or right (intentional scrollers excluded) | error |
| `page-overflow-x` | the page scrolls horizontally | error |
| `text-spill` | text overflows its box | error |
| `text-overlap` | two texts intersect | error |
| `covered` | a control's centre is under another element | error |
| `ancestor-clip` | under 90% of an element visible inside an `overflow: hidden` container | error |
| `text-clipped` | text cut off with no tooltip or full-text label; a line clamp is intentional | error |
| `squeezed` | text in a column narrower than about four characters | error |
| `first-screen` | the screen's `primary` element is not in the first screen | warning |
| `small-target` | web < 24×24 CSS px (WCAG 2.5.8: inline links, a label that widens the target and the spacing exception exempt), Android < 48×48 dp, iOS < 44×44 pt | error |
| `small-text` | web < 11 px, Android < 12 sp, iOS < 11 pt (estimated from the height) | error |
| `sr-text` | a control without a role, a name or its state | error |
| `axe/<id>` | axe-core, WCAG 2.0, 2.1 and 2.2 A and AA (contrast included); with `rules.axeBestPractice: true` also axe's best practices (heading order, landmarks, region), as warnings | error |
| `raw-key` | a translation key, `[object Object]`, `{{…}}`, `${…}`, a price of `NaN`, `Hello, undefined undefined` or `Invalid Date` on screen (prose and code left out; a lone `null` is to confirm) | error |
| `console-error` | an error in the console while the screen opens | warning |
| `safe-area` | content under the notch, status bar or home indicator: mobile web with `viewport-fit=cover` (emulated on Chromium, or a real browser's insets), or native iOS | error |
| `keyboard-cover` | a focused input under the on-screen keyboard (an estimate under emulation, measured on a real device) | error |
| `sticky-stack` | fixed and sticky bars cover over half the first screen (mobile) | warning |
| `page-length` | page taller than 10 screens on mobile, 8 on web | warning |
| `target-spacing` | two controls closer than 8 px on mobile when one is under 44 px (4 px on web, under 24 px) | warning |
| `focus-visible` | Tab reaches an element whose look does not change (web; Chromium and Firefox) | error |
| `focus-order` | Tab jumps back up the page, or a positive `tabindex` | warning |
| `focus-trap` | Tab leaves an open dialog, or focus does not return to the opener after Escape | error |
| `hover-only` | content or an action revealed only by `:hover` (mobile; `@media (hover: hover)` reveals are fine) | error |
| `font-scale` | at 200% page zoom (the page in half the CSS pixels; widths ≥ 640), system font scale 2.0 on Android or Dynamic Type AX5 on iOS, text overflows, clips, overlaps or is cut off | error |
| `dark-parity` | in the dark theme an element disappears or fades into the background, or a surface keeps its light colour | error |
| `layout-shift` | Cumulative Layout Shift over 0.1 while the screen loads (Chromium reports it) | warning |
| `color-only` | marks of one component that differ only by colour (no word or shape tells the states apart), or an `aria-invalid` field without a message | warning |
| `mixed-language` | a sentence in another script, or with another language's function words, than `app.locale` (low confidence; `lang`-marked text and code left out) | warning |
| `pseudo-loc` | overflow, clipping or overlap once every text is 35% longer and accented in the browser; a warning in an app that ships one language | error |
| `format` | numbers, currency amounts, numeric dates or 12-hour times against the locale's conventions (`Intl`) | warning |
| `duplicate-content` | an item repeated in a list of distinct items, or a long passage shown twice | warning |
| `text-truncated` | native text whose size needs more lines or width than its box gives (estimate) | warning |
| `orientation` | in landscape (Android, iOS) text overflows, clips or overlaps; skipped when the app locks rotation | error |
| `contrast` | native text below 4.5:1 (3:1 at 18 sp and up), colours sampled from the screenshot; disabled controls left out | error |
| `jank` | over 10% janky frames during a scroll (`dumpsys gfxinfo`; low confidence on an emulator) | warning |
| `atf/<check>` | Android ATF checks on the element tree: duplicate clickable bounds, a description that repeats the role, an editable field with a description, text sized in dp | warning |
| `xcui-audit/<type>` | Xcode's accessibility audit on iOS (`performAccessibilityAudit`): hit region, contrast, Dynamic Type, clipped text, element description, trait, action, parent/child | warning |
| `states/<kind>` | hover or focus shifts the layout or drops contrast, a button without a hover look, a disabled control that looks enabled, no empty, error or loading state in the replay's edge cases (web) | warning |
| `line-length` | body text over 100 or under 20 characters per line | warning |
| `forced-colors` | text, a status mark or a control's edge disappears in forced colours (Chromium) | warning |
| `rtl` | right to left, something overflows or stays where it was instead of mirroring (when the app ships an RTL locale) | warning |
| `off-token` | a colour, padding or radius outside the design tokens | warning |
| `component-drift` | a control that differs in height, text size, weight or radius from its kind on the other screens | warning |
| `visual-diff` | the screenshot changed against the baseline image (regions, elements and a diff image) | warning |
| `slow-first-content` | LCP over 2.5 s on a throttled reload (Chromium; plain load elsewhere) | warning |
| `long-task` | an interaction slower than 200 ms to the next frame, or a long task after it | warning |
| `failed-request` | a fetch, XHR, script or stylesheet of the screen answered 4xx or 5xx or failed (401, cancelled requests, analytics hosts and `ignore` globs left out; a 4xx fetch is to confirm) | error |
| `broken-image` | a visible `<img>` that failed or finished with no pixels (lazy images, 1 px spacers and SVGs without a failed request left out) | error |
| `image-distortion` | an `object-fit: fill` image drawn over 5% off its own aspect ratio | warning |
| `image-blurry` | an image upscaled past 1.33 screen pixels per image pixel (density counted up to 2×; blurred and pixel-art images left out) | warning |
| `missing-font` | a web font download failed and visible text falls back (`local()`-only faces left out) | warning |
| `stuck-loading` | a spinner, skeleton, indeterminate progress bar or `aria-busy` region in the first screen still there seconds after the screen settled | error |
| `placeholder-text` | lorem ipsum, `TODO:` or stand-in copy on screen (`allow` for a deliberate phrase) | error |
| `input-zoom` | mobile web: a text field under 16 px, which iOS Safari zooms into on focus (a select or a date field opens a picker and does not zoom) | warning |
| `input-purpose` | an email, phone, URL, postal code or one-time code field without its `type`, `inputmode` or `autocomplete` (WCAG 1.3.5) | warning |
| `placeholder-label` | a text field whose only label is its placeholder (search boxes left out) | warning |
| `dead-link` | a link whose address is empty, `#` or `javascript:` and that no attribute ties to something on the page (back-to-top links left out; to confirm, one finding per screen) | warning |
| `page-title` | a starter template's title (`Vite App`, `Document`), or one title on all of three or more audited screens | warning |
| `button-wrap` | a short button, tab or menu item label that breaks over lines | warning |
| `heading-structure` | headings without an `h1`, or a skipped level (`h2` then `h4`); a dialog is its own outline | warning |
| `near-alignment` | an item in a column that starts 1 to 2 px off the edge the others share (large type pulled left on purpose left out) | warning |
| `spacing-rhythm` | a gap 1 to 2 px off the gap most siblings in a stack share | warning |
| `type-scale` | more than 10 text sizes, 4 weights or 10 text colours on one screen | warning |
| `primary-action-count` | two buttons filled alike, side by side in one row (toggles left out) | warning |
| `case-consistency` | buttons of one kind mixing Title Case, sentence case or capitals (`text-transform`, acronyms and brand names left out) | warning |
| `generic-link-text` | a link or button named "click here" or "here", or several named "Read more" with nothing to tell them apart (web and native) | warning |
| `reduced-motion` | with `prefers-reduced-motion: reduce`, an endless animation still moves an element over 48 px (a transform, a position); spinners stay | warning |
| `text-over-image` | text over an image, gradient or another element that axe could not judge, under 4.5:1 (3:1 large) on a tenth of its area, measured with the text hidden (to confirm) | error |
| `nested-scroll` | mobile web: a scroll container inside another on the same axis (the page's own scroller left out) | warning |
| `caps-length` | over 30 characters of running text in capitals, typed or by `text-transform` (acronym lists left out) | warning |

With a dialog open only the dialog is measured. Measurements that change the page run last on each screen: the light
twin of a dark combination (`dark-parity`), the page at 200% zoom (`font-scale`), the page with pseudo-localized text
(`pseudo-loc`; light combinations only, the text is put back right after), hover and focus over at most 12 controls
(`states`; light desktop combinations), forced colours and `dir="rtl"` (light combinations), a Tab walk of at most 40
steps (`focus-*`; only Tab, and Escape when a dialog is open, are pressed), a second look for loading indicators
(`stuck-loading`), the page with reduced motion emulated (`reduced-motion`; light combinations) and, last, the throttled reload for LCP
(light Chromium combinations). Thresholds are overridden in `rules.override`: a number, an object of named thresholds
(`{ "failed-request": { "ignore": ["**/api/optional/**"] } }`), a per-platform value or object, or `"off"`. Each screen also gets an inventory of the font sizes, weights, colours, radii and paddings it uses.

### How often the rules were wrong

Before 1.0.0 the engine ran over four web applications (10 screens, five browser and size configurations, light and
dark) and one Expo app on an iPhone simulator and an Android emulator (3 screens each). Every finding was judged by hand:

| | First run | After the fixes |
| --- | --- | --- |
| Findings | 100 | 69 (one true Android finding was not reported again) |
| False | 30 | 0 |
| Right, but no reason to stop a pull request | 43 (`pseudo-loc` in an app with one language, an error then) | 43, a warning now |

The false ones came from six causes, all fixed with a test: a selected filter that is bolder on purpose (`component-drift`,
12), Safari's own rounding of a `select` (`off-token`, 6), Safari not zooming into a `select` (`input-zoom`, 3), a style
the auditor itself added against the page's security policy (`console-error`, 6), Android's own log lines
(`console-error`, 2) and React Native's doubled text on iOS (`duplicate-content`, 1). No rule was raised from warning to
error: five applications are too few to show that a rule is never wrong. The sample is small and made by one team, so
expect a wrong finding now and then: `rules stats` counts yours.

## Files in a project

- `ui-audit/config.json`: targets, matrix, screens, safety, rules, output (`${ENV}` is interpolated).
- `ui-audit/baseline.json`: the accepted findings (written by `baseline update`, never by hand).
- `ui-audit/baseline-images/`: the baseline screenshots of visual regression (written by `baseline update --images`).
- `ui-audit/first-audit.json`: the first accepted audit, for `compare` (written by the first `baseline update`).
- `ui-audit/rules/`: the project's own rules and their fixtures (`rules.custom`).
- `ui-audit/suppressions.json`: findings silenced on purpose, each with a reason, an owner and an expiry.
- `ui-audit/decisions.json`: do / later / won't per finding fingerprint (the html report type).
- `ui-audit/fixtures/app.har`: the anonymized recording replay serves (committed).
- `ui-audit/auth/`: the signed-in session (git-ignored).
- `docs/plans/ui-audit-<date>.md` and `docs/plans/ui-audit-<date>/`: the fix plan and its evidence images (written by
  `plan`).
- `ui-audit/out/`: `results.json`, `findings.md`, screenshots, snapshots, `diff/`, `compare.md`, `results.sarif`,
  `review/`, `report/` and `plan/` (git-ignored).
- `.github/scripts/ui-audit/` and `.github/workflows/ui-audit-gate.yml`: the engine and the gate (managed by setup).

## Development

The Android driver is tested in `npm test` without a device: a fake WebDriver server answers from page sources captured
on an emulator, and canned adb outputs (devices, density, gfxinfo, logcat) stand in for the device; the restore after a
crash and the write-protection refusal are tested on both paths. The iOS, hybrid and real-browser drivers are tested the
same way (`scripts/u7-ios.test.mjs`): page sources, an accessibility audit and `os_log` lines recorded on an iOS 27
simulator, and canned `simctl` outputs. Every rule has a bad and a good Snapshot fixture in `skills/setup/fixtures/rules/<rule>/` that `npm test` runs without
a browser, and a bad and a good HTML fixture that the `ui-audit-fixtures` workflow runs in real browsers (Chromium,
WebKit, Firefox and an emulated iPhone 15) with a pinned Playwright installed in a scratch directory
(`skills/setup/scripts/browser-fixtures.mjs`), together with an iOS-Safari-only bug that must be found on WebKit and
not on Chromium (`fixtures/ios-safari/`), the mutation shield's end-to-end checks on every engine, a determinism check,
and the fixture flow on every engine (record against a live server, replay with no
API request reaching it, an edge case, a missing request, masking checked on the screenshot's pixels). The AI review's
deterministic parts (contract, caps, balance, merge, crops, report and decisions) are tested in `npm test` without a
model, and so is the plan: a "do" decision builds its work-item request without calling GitHub. The workflow also
checks that pseudo-loc overflows are reported on desktop and in an emulated iPhone, prepares a review of the trial pages (`fixtures/review/`) with real canvas crops, collects a
recorded answer and builds the HTML report. U8's parts are tested in `npm test` without a browser
(`scripts/u8.test.mjs`: the custom rule API, the pixel diff, tokens, component drift, edge-case states, `compare` and
SARIF), and the workflow runs the new rules' HTML fixtures and a visual regression against a baseline image in
Chromium.

## What it does not cover

- **Steps in a real Safari or Chrome** (`ios-simulator`, `android-emulator`): they run only in Playwright's engines,
  where the shield is. A step that opens only after a control on the `neverClick` list cannot be reached either.
- **Android and iOS in CI:** the gate runs web and mobile web. Native audits run on a developer's machine, with its Appium.
- **Replay of an application whose server fetches the data** (server components, server-rendered pages): the browser
  makes no API request to record. Audit it live, or run it with test data.
- **Backend, security and SEO defects:** see `governance` and `growth`.
- **Proof that a UI is good:** it finds measurable defects. People with disabilities and real users still have to try it.
