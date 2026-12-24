# Plan: ui-audit plugin (UI and UX defects and recommendations, with evidence)

- **Status:** Done (1.0.0). U1 (#60), U2 (#62), U3 (#63), U4 (#65), U5 (#67), U6 (#69), U7 (#71) and U8 (#73) merged; U9, the owner's trial, was replaced by audits of the sample and demo applications (X6 of [the coverage plan](2026-12-coverage.md)), after [the quality plan](2026-12-ui-audit-quality.md) (Q1–Q6, §10).
- **Date:** 2026-12-15
- **Audience:** a Claude Code session that implements one phase of this plan in this repository
- **Scope:** a new experimental `ui-audit` plugin in nine phases (U1–U9), each in its own session and pull request
- **Decision record:** [ADR-0028](../adr/0028-ui-audit-plugin.md)

## 0. How to use this plan

1. Read `CLAUDE.md`, ADR-0006, ADR-0008, ADR-0012, ADR-0014, ADR-0015 and ADR-0028, and the `design` plugin
   (`ui-verify`, `design-critic`, `setup`): `ui-audit` uses it when present and never copies it.
2. Re-check every fact in §8 that your phase relies on, and date what you find in the references you write.
3. Work one phase per session and per PR, in order. Branch from an up-to-date `main` (`feat/ui-audit-<area>`),
   Conventional Commits (`feat(ui-audit): …`), `npm run check` green before every commit.
4. Restate the phase's short plan to the owner before starting it. Decisions are in §2; do not re-ask them.
5. Push, open the PR and wait for every check. Ask the owner before running the billed `npm run evals`
   (one plugin, `--runs 1`, `--cases` for the new or changed cases, a cost cap).
6. After a PR merges, tick its boxes in §10 and record what the phase found in §9.

## 1. Why

`design:ui-verify` answers "does the screen I just changed look right?". Nobody answers "what is wrong with this
application?": every screen and state of a web, mobile web or native app, measured for layout, touch, type, colour,
content and accessibility defects, each finding with evidence and a stable identity across runs, and a team deciding
per finding: do, later, won't. The owner's design document describes such an auditor; this plan turns it into
phases that fit this repository. The plan carries everything a session needs from that document (§3, §4, §5).

Principles, from the owner's document:

1. **Read-only.** The auditor never changes the app's data or code and never produces designs. It finds; a person
   decides.
2. **Deterministic measurement first, AI second.** Everything measurable is measured by a rule, which gives the same
   result on every run and can be a CI gate. AI judges what cannot be measured: hierarchy, meaning, language,
   consistency.
3. **No finding without evidence:** a crop of the screenshot, the measured values and the element's location.
4. **Diff-first.** After the first run only new and resolved findings are reported.
5. **Two independent eyes.** The visual AI pass never sees the rule results; they are cross-checked afterwards.
6. **App- and platform-independent core.** App knowledge (screens, primary elements, tokens, sign-in, privacy) lives in
   configuration; platform knowledge lives only in drivers and platform-tagged rules.
7. **Safe defaults:** writes blocked, production hosts refused, images local, AI use opt-in.

## 2. Decisions (2026-12-15)

Decided before implementation started. Do not ask them again.

1. **A separate `ui-audit` plugin that depends only on `core`** (`dependencies: ["core"]`), experimental 0.x. When
   `design` is installed it reads `DESIGN.md` and `design.tokenFiles` and uses `design:design-critic` as the design eye;
   `design:ui-verify` stays the quick per-change check. `design` does not change.
2. **The engine lives in the plugin**, zero-dependency ES modules with JSDoc types and no build step. Playwright and
   `@axe-core/playwright` are the project's devDependencies (ask first, 14-day cooldown), resolved from the project root.
   No separate npm package.
3. **Native is in full scope:** Appium 2 with UiAutomator2 and XCUITest, ATF on Android, `performAccessibilityAudit` on
   iOS. Experimental until a real app has been audited (U9).
4. **The decision report's form is asked on first use:** a Claude artifact, or a static HTML report plus
   `ui-audit/decisions.json` in the repository. The answer is stored in `ui-audit/config.json`.
5. **The engine reaches CI as managed files** in `.github/scripts/ui-audit/` (ADR-0008 marks, `--refresh`).
6. **The AI pass runs only in a Claude Code session**, as read-only subagents. The CI gate makes no model calls. The
   cost cap counts screens × combinations × eyes, not dollars.
7. **Configuration is JSON** (`ui-audit/config.json`, `${ENV}` interpolation, a JSON Schema shipped with the plugin).
8. **Work items go through `work-github`** (GitHub Issues or local PBI files). Other trackers, an internal package feed
   and organisational ownership from the owner's document are out of scope.
9. **CI templates are GitHub Actions only**, pinned like every shipped workflow.

## 3. Architecture

```
ui-audit/config.json ── targets · matrix · screens · rules · safety · ai · output
        │
  1 Environment ─▶ 2 Discovery and ─▶ 3 Snapshot ─▶ 4 Rule engine + a11y engine ─┐
  (fixtures, clock,   navigation                │                                 │
   auth, motion)      (routes, states)          └─▶ 5 Visual AI pass (session) ──┤
                                                                                  ▼
                                    6 Merge: cross-check, clustering, fingerprint, diff
                                                                                  │
                  decision report · CI gate + findings.md · work items · baseline ┘
```

| Layer | Job | Platform-specific? |
| --- | --- | --- |
| Environment | stable, repeatable app state | partly |
| Discovery | find screens and states and go there | yes (driver) |
| Snapshot | turn a screen into one shared data structure | yes (driver) |
| Rule engine | deterministic measurement | rules carry platform tags |
| Visual AI | judge what cannot be measured | no |
| Merge | remove duplicates and false positives, give stable identities | no |
| Outputs | report, gate, export, baseline | no |

### 3.1 Driver interface

```js
/** @typedef {{
 *   open(target, combo): Promise<void>,      // prepare the app and the combination
 *   navigate(screen): Promise<void>,         // route, deep link or steps
 *   settle(): Promise<void>,                 // network, animations, fonts, scroll at rest
 *   snapshot(): Promise<Snapshot>,
 *   runA11yEngine(): Promise<A11yViolation[]>,
 *   applyState(state): Promise<void>,        // open a modal, switch a tab, an error state
 *   close(): Promise<void>,
 * }} Driver */
```

| Driver | Technology | For | Phase |
| --- | --- | --- | --- |
| `web` | Playwright Chromium, WebKit, Firefox | desktop and tablet web | U1 (WebKit, Firefox: U3) |
| `mobile-web` | Playwright device emulation + WebKit | mobile browsers (iOS Safari bugs do not show in Chromium) | U3 |
| `android` | Appium 2 + UiAutomator2 over WebDriver HTTP, on a local Android emulator (AVD) | native Android, WebView | U6 |
| `ios` | Appium 2 + XCUITest over WebDriver HTTP, on a local iOS Simulator | native iOS, WebView | U7 |
| `hybrid` | a native driver switching to the WebView context | Capacitor, Cordova, in-app web | U7 |
| `real-device` | a USB-connected device through the same Appium drivers | real font rendering, real performance | after 1.0 |

Native notes: React Native and Flutter are read through the native accessibility tree; a Flutter app without
`Semantics` gives a thin tree, which is itself a finding. Native has no computed styles, so some rules are heuristic
(a visible "…" against the full accessibility label, OCR-free box comparisons) and report low confidence. Maestro
flows may be used as navigation steps; measurement always comes from Appium's element tree.

### 3.2 Where native runs: emulators and simulators on the developer's machine

Native audits run on the developer's own computer, against an **Android emulator** and an **iOS Simulator**. These are
the default and the only native targets until 1.0; a physical device is optional (`real-device`). CI has no native
run ([ADR-0005](../adr/0005-ci-platform-matrix-and-minutes.md): no paid macOS runners).

- **Configuration.** `targets.android.device` and `targets.ios.device` name the target:
  `{ "kind": "emulator", "avd": "Pixel_8_API_35" }` or `{ "kind": "simulator", "name": "iPhone 15", "runtime": "iOS-27-1" }`.
  Without one, the driver uses the only booted emulator or simulator and stops with a clear message when there are
  none or several.
- **Finding and booting.** Android: `adb devices`, `emulator -list-avds`, `emulator -avd <name> -no-snapshot-save`,
  then wait for `sys.boot_completed`. iOS: `xcrun simctl list devices available`, `xcrun simctl boot <udid>`,
  `xcrun simctl bootstatus <udid>`. The driver boots a named target only when `--boot` is given or the user agrees, and
  shuts down only what it booted. It never creates or deletes AVDs or simulator runtimes.
- **Installing the build.** `targets.<platform>.app` points to a debug build: an `.apk` (`adb install -r`) or a
  simulator `.app` (`xcrun simctl install`). Building it is the project's job (Gradle, `xcodebuild`, `expo run:*`); the
  driver never builds. Expo projects may use a development build; Expo Go is not supported because deep links and
  `testID`s behave differently there.
- **The matrix on the device.** Theme: `adb shell cmd uimode night yes|no`, `xcrun simctl ui <udid> appearance
  dark|light`. Text size: `adb shell settings put system font_scale 2.0`,
  `xcrun simctl ui <udid> content_size accessibility-extra-extra-extra-large` (AX5). Motion: the three Android
  animation scales set to 0; Reduce Motion on iOS through `simctl` or the XCUITest driver's settings (§8). Locale:
  the app's launch arguments when it supports them, otherwise the device locale. Every setting the driver changes is
  restored when the run ends, also after a crash (a `finally` plus a restore file in `ui-audit/out/`).
- **Clock and network.** The emulator's and simulator's clock cannot be frozen reliably; the app's own flag or the
  fixture data keep relative dates stable, and an unstable date text is reported as low confidence. The mock server
  runs on the host: the Android emulator reaches it at `10.0.2.2`, the iOS Simulator at `localhost`.
- **Mobile web on real mobile browsers.** The same drivers can open Safari in the iOS Simulator and Chrome in the
  Android emulator (Appium's browser sessions), which shows real iOS WebKit rendering, the real safe area and the real
  keyboard that Playwright's emulation only approximates. This is the `mobile-web` target's `engine: "ios-simulator"`
  and `engine: "android-emulator"` options (U7).
- **Reuse.** `stack-mobile:device-verify` already boots simulators and emulators and sets appearance and text size for
  a quick visual check; `ui-audit` follows the same commands (and its notes about Xcode 27, where `Simulator.app` is
  gone and `xcrun simctl` is the interface) but measures through Appium's element tree.

### 3.3 Snapshot (the shared data structure)

Rules and the AI see the Snapshot, never the platform. That is what keeps the core platform-independent.

```js
/** @typedef {{
 *   screen: string, combo: Combo,                       // device, theme, locale, font scale, orientation
 *   viewport: { w: number, h: number, dpr: number, safeArea?: Insets },
 *   screenshot: { full: string, firstScreen: string },  // file paths under ui-audit/out/
 *   nodes: Node[],                                      // flattened element tree
 *   a11yTree: A11yNode[],                               // role, name, state, focus order
 *   console: LogEntry[],                                // web console; logcat / os_log filtered
 *   network: NetEntry[],                                // failed, slow and blocked requests
 *   scroll: { pageHeight: number, overflowX: boolean },
 *   perf?: PerfMetrics,
 * }} Snapshot
 * @typedef {{
 *   path: string, role: string, text?: string, label?: string,
 *   bounds: Rect, visibleBounds: Rect,                  // visibleBounds: clipping ancestors applied
 *   interactive: boolean,
 *   style?: { fontSize?, fontWeight?, lineClamp?, color?, background?, overflow?, radius?, padding? },
 *   clippedBy?: string, inModal?: boolean,
 * }} Node */
```

**Stable element path.** A finding keeps its identity across runs only through this. Order: `data-testid` / `testID` /
`accessibilityIdentifier`, then role plus accessible name, then a structural path (fragile, last resort).

### 3.4 Finding schema (versioned core contract)

```js
/** @typedef {{
 *   schemaVersion: '1',
 *   id: string,                 // short id in the report: H1, A2, V19
 *   fingerprint: string,        // stable across runs (§5 U4)
 *   class: 'bug'|'a11y'|'visual'|'content'|'perf',
 *   source: 'rule'|'a11y-engine'|'ai'|'rule+ai',
 *   rule?: string, severity: 'high'|'medium'|'low', gate: 'error'|'warning',
 *   confidence: number,         // 0-1; native heuristics and unverified AI findings are low
 *   platforms: ('web'|'mobile-web'|'android'|'ios')[], screens: string[], combos: string[],
 *   instances: { screen, combo, path, bounds: Rect, measured?: Record<string, number|string> }[],
 *   title: string, observation: string, recommendation: string,
 *   references?: string[],      // 'WCAG 2.5.8', 'Apple HIG', 'Material Design'
 *   evidence: { image: string, box?: Rect }[],
 *   firstSeen: string, lastSeen: string,
 *   status: 'new'|'open'|'resolved'|'suppressed',
 *   decision?: { value: 'do'|'later'|'wont', reason?: 'false-positive'|'by-design'|'other', note?, by?, at },
 * }} Finding */
```

### 3.5 Configuration example

```json
{
  "$schema": "./.ui-audit.schema.json",
  "app": { "name": "example", "locale": "tr-TR" },
  "targets": {
    "web": { "baseUrl": "${UI_AUDIT_BASE_URL}", "build": "${UI_AUDIT_BUILD_CMD}", "auth": { "mode": "storage-state" } },
    "android": { "app": "${UI_AUDIT_ANDROID_APP}", "device": { "kind": "emulator", "avd": "Pixel_8_API_35" }, "deepLinks": { "home": "app://home", "detail": "app://items/{id}" } },
    "ios": { "app": "${UI_AUDIT_IOS_APP}", "device": { "kind": "simulator", "name": "iPhone 15" }, "deepLinks": { "home": "app://home" } }
  },
  "matrix": {
    "web": [{ "size": "1440x900", "theme": ["light", "dark"] }, { "size": "1024x768", "theme": ["light"] }],
    "mobile-web": [{ "device": "iPhone 15", "engine": ["webkit", "chromium"], "theme": ["light", "dark"] }],
    "android": [{ "device": "Pixel 8", "theme": ["light", "dark"], "fontScale": [1.0, 2.0] }],
    "ios": [{ "device": "iPhone 15", "theme": ["light", "dark"], "dynamicType": ["L", "AX5"] }],
    "locale": ["tr-TR", "pseudo"]
  },
  "screens": [
    { "key": "home", "route": "/", "primary": "[data-testid=main-action]" },
    { "key": "detail", "discover": { "from": "/items", "link": "a[href^='/items/']", "take": 2 } },
    { "key": "create-dialog", "route": "/", "state": { "click": "[data-testid=new]" } }
  ],
  "data": { "replay": "./ui-audit/fixtures/app.har", "edgeCases": "./ui-audit/fixtures/edge-cases.json", "freezeTime": "2026-01-15T10:00:00Z" },
  "safety": {
    "blockWrites": true, "allowHosts": ["localhost", "127.0.0.1"],
    "neverClick": ["Sil", "Gönder", "Onayla", "Öde", "Delete", "Submit", "Pay"],
    "mask": ["[data-pii]"], "aiExcludeScreens": []
  },
  "rules": { "preset": "recommended", "override": { "small-target": { "web": 24, "ios": 44, "android": 48 } }, "custom": "./ui-audit/rules/" },
  "ai": { "enabled": "on-demand", "passes": ["bugs", "design"], "maxScreenCombos": 40, "verifier": true },
  "output": {
    "dir": "./ui-audit/out", "baseline": "./ui-audit/baseline.json", "suppressions": "./ui-audit/suppressions.json",
    "report": { "type": null, "locale": "tr-TR" }, "tracker": { "type": "work-github", "onDecision": "do" }
  }
}
```

`output.report.type` is `null` until `/ui-audit:report` asks the user (`artifact` or `html`). The `neverClick` labels
are data, not prose, so Turkish labels stay.

## 4. Rule catalogue

Every rule has: an id, platform tags, a gate class (`error` fails the gate, `warning` does not), a WCAG or platform
guideline reference, thresholds overridable in config, and a bad and a good fixture (web: HTML; native: a recorded
Snapshot). The phase column says where it ships.

### 4.1 Layout

| Rule | Measures | Platforms | Gate | Phase |
| --- | --- | --- | --- | --- |
| `offscreen-x` | element outside the viewport left or right | all | error | U1 |
| `page-overflow-x` | page-level horizontal scroll | web, mobile-web | error | U1 |
| `text-spill` | text overflows its box | all | error | U1 |
| `text-overlap` | two text boxes intersect | all | error | U1 |
| `covered` | an interactive element's centre is under another element; with a modal open only the modal is checked | web; native by z-order | error | U1 |
| `ancestor-clip` | under 90% of the element visible because of an `overflow:hidden` ancestor; intentional scroll containers excluded | all | error | U1 |
| `text-clipped` | text cut with no tooltip or way to the full text; a computed `-webkit-line-clamp` is intentional | all | error | U1 |
| `squeezed` | a text box narrower than ~4 characters, breaking word by word | all | error | U1 |
| `first-screen` | the configured primary element is not in the first screen | all | warning | U1 |
| `safe-area` | content under the notch, status bar or home indicator | ios, android, mobile-web | error | U3 |
| `keyboard-cover` | the focused input is under the keyboard | ios, android, mobile-web | error | U3 |
| `sticky-stack` | sticky headers and footers cover over half the first screen | mobile | warning | U3 |
| `page-length` | page height over the threshold (mobile: 4 screens) | all | warning | U3 |
| `orientation` | layout breaks in landscape | ios, android, tablet | error | U6/U7 |

### 4.2 Touch and interaction

| Rule | Measures | Platforms | Gate | Phase |
| --- | --- | --- | --- | --- |
| `small-target` | web < 24×24 CSS px (WCAG 2.5.8), iOS < 44 pt, Android < 48 dp | all | error | U1 |
| `target-spacing` | too little space between two targets | all | warning | U3 |
| `focus-visible` | no visible focus ring on keyboard focus | web | error | U3 |
| `focus-order` | Tab order disagrees with visual order | web, native | warning | U3 |
| `focus-trap` | focus escapes an open modal, or does not return when it closes | web | error | U3 |
| `hover-only` | information or an action only visible on hover | mobile | error | U3 |
| `states` | hover, focus, pressed or disabled state shifts layout or drops contrast | web | warning | U8 |

### 4.3 Typography

| Rule | Measures | Platforms | Gate | Phase |
| --- | --- | --- | --- | --- |
| `small-text` | web < 11 px, iOS < 11 pt, Android < 12 sp | all | error | U1 |
| `font-scale` | overflow or clipping at the largest system text size (iOS AX5, Android 2.0, web 200% zoom) | all | error | U3 (web), U6/U7 |
| `line-length` | body lines > 100 or < 20 characters | all | warning | U8 |

### 4.4 Colour and theme

| Rule | Measures | Platforms | Gate | Phase |
| --- | --- | --- | --- | --- |
| contrast | web: axe `color-contrast`; native: foreground and background sampled from the screenshot | all | error | U1 web, U6/U7 native |
| `dark-parity` | an element disappears in dark mode, or a light-theme literal colour remains | all | error | U3 |
| `color-only` | state shown by colour alone, no icon or text | all | warning | U5 |
| `forced-colors` | content disappears in `forced-colors` / high contrast | web | warning | U8 |

### 4.5 Accessibility engines

| Platform | Engine | Phase |
| --- | --- | --- |
| web, mobile-web | axe-core, WCAG 2.0/2.1/2.2 A and AA | U1 |
| android | Accessibility Test Framework for Android (ATF) | U6 |
| ios | `performAccessibilityAudit()` (Xcode 15+) | U7 |
| all | screen reader text: every interactive element has a role, a name and a state | U1 |

### 4.6 Content and language

| Rule | Measures | Platforms | Gate | Phase |
| --- | --- | --- | --- | --- |
| `raw-key` | a translation key (`menu.settings.title`), `undefined`, `null`, `NaN`, `[object Object]` or `{{…}}` on screen | all | error | U1 |
| `mixed-language` | a sentence in another language than the UI locale; code and proper names excluded | all | warning | U5 |
| `pseudo-loc` | overflow when every text node is lengthened by 35% and accented in the browser | all | error | U5 |
| `format` | date, number or currency format disagrees with the locale | all | warning | U5 |
| `duplicate-content` | the same item more than once on one screen | all | warning | U5 |
| `rtl` | the layout does not mirror or breaks in a right-to-left locale | all | warning | U8 (required if the app ships an RTL locale) |

`pseudo-loc` is the cheapest way to catch overflow before translations arrive, and it needs no app support: the
driver transforms text nodes in place and measures again.

### 4.7 Design-system conformance

| Rule | Measures | Phase |
| --- | --- | --- |
| inventory | distinct font sizes, weights, radii, spacings and colours per screen | U1 |
| `off-token` | a value not in the token source (CSS variables, Tailwind `@theme`, W3C Design Tokens JSON; `design.tokenFiles` when present) | U8 |
| `component-drift` | the same component with different measurements across screens | U8 |

### 4.8 Performance-caused UX

| Rule | Measures | Platforms | Phase |
| --- | --- | --- | --- |
| `console-error` | an error in the console or app log while the screen opens | all | U1 |
| `layout-shift` | CLS > 0.1 | web | U3 |
| `slow-first-content` | LCP > 2.5 s with fixtures on a throttled network | web | U8 |
| `long-task` | > 200 ms main-thread block after an interaction (INP approximation) | web | U8 |
| `jank` | dropped frames while scrolling (Android `gfxinfo`) | native | U6 |

### 4.9 Known traps (each one is a kept fixture)

| Trap | Result | Fix |
| --- | --- | --- |
| the background is checked while a modal is open | hundreds of false `covered` / `text-overlap` | only the modal's content is checked |
| intentional line clamping | counted as clipped text | read the computed `-webkit-line-clamp`, not just `display:-webkit-box` |
| the page scrolls by itself (a live feed) | a sticky header counted as overlap | scroll to top before measuring |
| an `overflow:hidden` ancestor clips the element | overflow rules miss it | `ancestor-clip` |
| a full-page screenshot is cropped at the wrong offset | the AI judges the wrong area | crop in the browser with a canvas and verify the crop |

## 5. Phases (one session and one PR each)

The order is U1 → U9. U5 does not depend on U3 and may run in a parallel session after U4; both change `plugin.json`'s
version and the CHANGELOG, so the second one needs a rebase. U6 and U7 share the native driver code: U7 starts after
U6 merges.

### U1: foundation and the web core (ui-audit 0.1.0)

- Plugin skeleton: `plugin.json` (`dependencies: ["core"]`, the current engines floor), README with the experimental
  status line, CHANGELOG, the marketplace entry, the root README catalog row, `docs/PLAN.md` §4.9 and a §8 entry,
  `/core:plugins` and `/core:update` know `ui-audit` (a core minor, as creative's C2 did).
- `/ui-audit:setup` (user-only): applies a `stack.json` contract with the shared setup code; detects web packages,
  copies the engine into `.github/scripts/ui-audit/` as managed files, writes a `ui-audit/config.json` draft, adds
  `ui-audit/out/` and session files to `.gitignore`, and runs the readiness checklist (§7) as notes. It proposes
  `@playwright/test` and `@axe-core/playwright` and asks before adding them.
- Engine core: config loader with `${ENV}` interpolation and the JSON Schema; the Snapshot and Finding schemas; the
  `web` driver on Chromium (`settle`: network idle, skeletons gone, `document.fonts.ready`, scroll stable across two
  frames, scroll to top; `prefers-reduced-motion`; `page.clock` frozen time); stable element paths.
- **Mutation shield, fail closed:** non-GET/HEAD requests aborted and reported as "blocked by the auditor";
  `allowHosts` enforced and production-looking hosts refused; `neverClick` labels never clicked. Tests for the block
  and the allow path of each.
- Rules: §4.1 U1 rows, `small-target`, `small-text`, axe, screen reader text, `raw-key`, inventory, `console-error`.
- Fingerprint `hash(rule + screen + stable path + combination class)`, clustering by rule + component signature,
  baseline and diff (new / open / resolved), `results.json`, `findings.md`, the CLI (`init`, `run`, `diff`,
  `baseline update`) with an exit code for the gate.
- Tests: every rule's bad and good Snapshot fixture in `npm test`; a path-filtered workflow runs the HTML fixtures in a
  real Chromium with a pinned Playwright in a scratch directory; a determinism test (two runs, identical output apart
  from timestamps).
- Skill `audit` (model-invocable): runs the engine, reads the results, summarizes. Evals: `audit-trigger` (an English
  and a Turkish prompt), `ui-verify-boundary` (checking a just-changed page stays with `design:ui-verify`), `off-topic`.

### U2: fixtures, privacy and the CI gate (0.2.0)

- `record`: HAR capture from a live session, then `routeFromHAR` replay; a request missing from the recording is an
  audit error that says "refresh the fixture".
- Anonymization: `Authorization`, `Cookie`, `Set-Cookie` removed; names, emails and ids replaced with fixed fake values
  of the same length (overflow tests need real lengths). Secret scan (JWT, `Bearer`, connection strings, known token
  patterns) stops the recording. The raw recording is deleted right after anonymization and never committed.
- Edge-case injection into the replay: very long text, long unbroken ids, empty list, very long list, big numbers, API
  error, slow response.
- Sign-in: `storageState` or a persistent profile; a person signs in once; session files are git-ignored. An
  unauthenticated or mock build when the app has one.
- Image masking for `safety.mask` selectors in live mode; `aiExcludeScreens`.
- Suppressions with reason, owner and expiry; an expired suppression becomes a finding again.
- The CI gate: a GitHub Actions template (pinned) that runs replay mode, fails on a new `error` finding and writes the
  diff summary to the job summary; setup adds it as a managed workflow.

### U3: mobile web and keyboard (0.3.0)

- `mobile-web` driver: device emulation on WebKit and Chromium; WebKit and Firefox for `web` too.
- Rules: §4.1 U3 rows, §4.2 U3 rows, `font-scale` (web 200% zoom), `dark-parity`, `layout-shift`.
- Safe-area emulation and the virtual keyboard: decide from §8 how far Playwright can emulate them, and mark what only
  a real device shows.
- Acceptance: finds one known iOS-Safari-only bug in a fixture.

### U4: the AI pass, merging and the decision report (0.4.0)

- Skill `review` (user-only, or called by `audit` on request): the bug eye (overflow, overlap, clipping, mobile
  breakage, unreadable contrast; no design advice; the only eye in gate-like runs) and the design eye (hierarchy and
  repetition, meaning and language, liveliness and empty states, placement of actions, consistency).
- Agents, read-only (`Read, Glob, Grep`): `visual-reviewer` (bug eye; design eye when `design` is absent) and
  `finding-verifier` (re-checks high-severity AI findings against the image and the measurements). With `design`
  installed, the design eye calls `design:design-critic` with the output contract in the prompt.
- Input per screen: first-screen and full-page images per combination and a short text summary from the Snapshot
  (screen name, primary element, visible text). No rule results.
- Output contract (schema-checked; a finding without an evidence box is dropped):
  `{ screen, combo, findings: [{ class, category, severity, title, observation, recommendation,
  evidence: { image, box }, confidence }] }`.
- Quality: crops made in the browser with a canvas and checked; a findings cap per screen and a category balance; the
  model and version recorded; findings written in `output.report.locale`; the screens × combinations × eyes cap asked
  for again when exceeded.
- Merge: an AI finding whose box intersects a rule finding merges into `rule+ai` with higher confidence; otherwise it is
  marked unverified.
- Skill `report` (user-only): on first use asks artifact or static HTML and records the answer. The report has filters
  (class, severity, screen, decision), evidence images, do / later / won't with a note, screen scores and a gallery.
  Artifact: decisions in the artifact's data, read back later. HTML: a self-contained file whose decisions are saved
  to `ui-audit/decisions.json`. The report is private by default; sharing is the user's step.
- Acceptance: at least 90% of high-severity AI findings pass the verifier on the trial fixtures.

### U5: content rules, plans and work items (0.5.0)

- Rules: `mixed-language` (zero-dependency script and stop-word heuristics, low confidence), `pseudo-loc`, `format`,
  `duplicate-content`, `color-only`.
- Skill `plan` (user-only): from the decisions, a phased plan in `docs/plans/` (bug fixes, design foundation, screen by
  screen, closing check); "do" findings become work items through `work-github` with the evidence image, acceptance
  criteria and the fingerprint.
- Acceptance: a "do" decision opens a work item; pseudo-loc overflows are reported.

### U6: Android (0.6.0)

- Appium 2 client over W3C WebDriver HTTP with `fetch`; the `android` driver (UiAutomator2): element tree with bounds,
  deep links and step scripts, theme and font scale through `adb`, animation scales to 0, a frozen clock or app flag,
  logcat filtered into `console`; WebView context switching.
- Write protection: a mock server or proxy (WireMock or mitmproxy, the project's choice, never installed by the plugin)
  answers writes with a fake success.
- ATF without changing the app (§8 decides how), `orientation`, `font-scale` at 2.0, native contrast sampling, `jank`.
- Runs on a local Android emulator (§3.2): finding or booting the AVD, installing the `.apk`, setting and restoring
  theme, font scale and animation scales.
- Setup checks Appium, the driver, Java, the Android SDK, `adb`, `emulator` and at least one AVD, and names what is
  missing.
- Acceptance: overflow at the largest font scale found in the trial app on an emulator.

### U7: iOS and hybrid (0.7.0)

- `ios` driver (XCUITest): Dynamic Type up to AX5, Reduce Motion, appearance, `os_log` filtered, deep links;
  `performAccessibilityAudit` through Appium (§8); `safe-area` on native; the `hybrid` driver.
- Runs on a local iOS Simulator (§3.2): finding or booting it, installing the simulator `.app`, setting and restoring
  appearance and content size. Setup checks Xcode, `xcrun simctl`, Appium's XCUITest driver and an available runtime.
- `mobile-web` on real mobile browsers: Safari in the iOS Simulator and Chrome in the Android emulator (§3.2).
- Acceptance: Dynamic Type AX5 and safe-area findings in the trial app on a simulator.

### U8: regression, tokens, custom rules (0.8.0)

- Visual regression against baseline images with a thresholded perceptual diff ("what changed where").
- `off-token`, `component-drift`, `states`, `line-length`, `forced-colors`, `rtl`, `slow-first-content`, `long-task`.
- The custom rule API (`defineRule({ id, platforms, gate, check(snapshot), fixtures })`), loaded from
  `rules.custom`; a team rule has fixtures like ours.
- A closing comparison (first audit against now: finding counts and measurable goals such as page height, primary
  element in the first screen, inventory); an optional SARIF export.
- Acceptance: a custom rule written in a project runs in its CI.

### U9: trial and maturity (the owner's work plus a fix PR)

- End to end on one web app and one native app (on an Android emulator and an iOS Simulator): setup, record, run, review, report, decisions, plan, CI gate.
- A known-bug set from those apps that every release must find; the false-positive rate per rule from "won't:
  false positive" decisions, demoting a noisy rule to `warning`.
- Live checks in `LIVE-CHECKS.md`; fixes; the 1.0 decision (ADR-0012), with native possibly staying experimental.

## 6. Plugin layout

```
plugins/ui-audit/
  .claude-plugin/plugin.json        # dependencies: core
  stack.json                        # profiles: web (U1), mobile-web (U3), android (U6), ios (U7)
  skills/setup/ audit/ review/ report/ plan/
  skills/setup/engine/              # the engine sources copied as managed files
    core/ drivers/web/ drivers/native/ rules/ fixtures-kit/ report/ cli.mjs ui-audit.schema.json
  agents/visual-reviewer.md finding-verifier.md
  ci/ui-audit-gate.yml
  evals/audit-trigger/ ui-verify-boundary/ off-topic/
```

Model-invocable: `audit` and the two agents. User-only (`disable-model-invocation: true`): `setup`, `review`,
`report`, `plan`. The always-on total stays within the ~900-token limit.

## 7. Readiness checklist (setup reports what is missing)

| Readiness | Why |
| --- | --- |
| test ids on key elements (`data-testid`, `testID`, `accessibilityIdentifier`) | stable finding identity, primary element |
| an unauthenticated or mock build | the gate runs in CI without a person |
| deep links (native) | screens reached without step scripts |
| theme and locale selectable by URL, setting or launch argument | the matrix runs by itself |
| a token source (CSS variables, Tailwind `@theme`, token JSON) | `off-token` |
| intentional clipping with `line-clamp` or `title` | no false "clipped text" |
| `data-pii` on sensitive elements | image masking |

## 8. Facts to re-check during implementation

Not verified on 2026-12-15. Re-check the ones your phase relies on, and date them in the references you write.

- Playwright's current `routeFromHAR`, `page.clock` and device descriptors; how a project's Playwright is resolved
  from a script outside `node_modules` (`createRequire` from the project root).
- How far Playwright emulates safe-area insets and the virtual keyboard on WebKit (U3).
- `@axe-core/playwright` and axe-core's current WCAG 2.2 tags.
- Appium 2's current UiAutomator2 and XCUITest driver versions and their `mobile:` commands; whether the XCUITest
  driver exposes `performAccessibilityAudit` (U7).
- The emulator and simulator commands in §3.2: `cmd uimode night`, `font_scale`, `simctl ui appearance` and
  `content_size` on the current Android and Xcode releases; how Reduce Motion is set on a simulator (`simctl` or the
  XCUITest driver's settings); Appium's Safari-in-simulator and Chrome-in-emulator sessions (U6, U7).
- How to run ATF checks without adding code to the app: a host-side run on the UiAutomator hierarchy, or an
  instrumentation the plugin may not add. If neither works, U6 records native accessibility as our own rules on the
  element tree, low confidence (U6).
- What a Claude artifact can store and how a skill reads its data back (U4).
- `work-github`'s current issue schema (U5).
- The current Claude Code engines floor and whether `bin/` in a plugin is still reported as a note by
  `claude plugin validate --strict` (U1).

## 9. Findings

### U1 (2026-12-15, #60)

Facts re-checked for U1 on 2026-12-15:
- Playwright 1.66.0 is the newest release; 1.65.1 is the newest past the 14-day cooldown. It has `page.clock`
  (`setFixedTime`, `install`), `routeFromHAR`, `devices["iPhone 15"]`, `context.routeWebSocket` and
  `serviceWorkers: "block"`. `createRequire(<project root>/package.json)` resolves `playwright`, `@playwright/test` or
  `playwright-core` from a script under `.github/scripts/`; `@axe-core/playwright` hides its `package.json` behind
  `exports`, so its version is read by walking up from its entry point.
- `@axe-core/playwright` and axe-core 4.14.1: the WCAG tags are `wcag2a`, `wcag2aa`, `wcag21a`, `wcag21aa` and
  `wcag22aa`. There is no `wcag22a` (WCAG 2.2 added no new level-A criterion that axe tags).
- Claude Code: the engines floor stays 2.1.332; CI validates with 2.1.346. `claude plugin validate --strict` still
  reports `bin/` as a note ("claude.ai refuses them"), not an error. ui-audit ships no `bin/`.

What the phase found:
- **The engine ships as templates, not in `skills/setup/engine/` (§6).** As `.mjs.tmpl` files under
  `skills/setup/templates/.github/scripts/ui-audit/`, the shared setup code installs them as ADR-0008 managed files
  with no change to `stack-lib.mjs`, so no other plugin's version moved. Tests import the engine exactly as setup
  renders it (`scripts/engine.mjs`).
- **The JSON Schema cannot be a managed file:** the managed mark would be a `#` line, which breaks JSON. The schema
  lives in `core/schema.mjs`, and `cli.mjs init` writes `ui-audit/ui-audit.schema.json`.
- **The write block hides read requests sent as POST** (GraphQL, search APIs): such screens may look broken in live
  mode. The report lists every blocked request; U2's replay is the fix.
- **A failed fetch caused by the shield looked like an app error.** `console-error` now ignores generic network
  failures on a screen where the shield blocked a request (found in an end-to-end run, kept as a fixture).
- **Server-side redirects bypass the route handler**, so the driver checks the host the page ended up on.
- **axe's `target-size` and our `small-target` report the same element**; merging them belongs to U4.
- **semgrep p/default** flagged the shield fixtures (a Django CSRF rule on plain HTML forms and an unencrypted WebSocket URL literal).
  The forms carry a `nosemgrep` note; the WebSocket URL is built from `location.origin`.
- The evals passed 4 of 4 (`audit-trigger`, `audit-trigger-tr`, `ui-verify-boundary`, `off-topic`; `--runs 1`,
  about $0.57). In a real Chromium the good HTML fixtures produced no finding at 1280 px.

### U2 (2026-12-16, #62)

- **§8 re-checked on 2026-12-15** (playwright.dev, newest "Added in" tag v1.66; the fixtures workflow pins 1.65.1):
  `routeFromHAR(har, { notFound: "abort"|"fallback", update, updateContent: "embed"|"attach", updateMode:
  "full"|"minimal", url })` matches URL and method strictly and a POST body strictly, and picks the entry with the most
  matching headers among several. `newContext({ recordHar: { path, content: "omit"|"embed"|"attach", mode:
  "full"|"minimal", urlFilter } })` writes the HAR when the context closes (await `context.close()` before
  `browser.close()`). Routes do not see service-worker requests, so `serviceWorkers: "block"` stays.
- **Replay uses our own router, not `routeFromHAR`.** It follows the same matching (URL, method, POST body; a JSON
  body also matches with another key order), but edge-case injection must rewrite answers, which `routeFromHAR` cannot.
  Recording uses Playwright's `recordHar` (`content: "embed"`, `mode: "minimal"`).
- **Route order confirmed in Chromium:** the replay route is registered after the shield and runs first for
  `data.replayUrls`; the browser fixtures show no API request reaching the server in replay.
- **A write in replay is blocked, not missing.** The first browser run reported a GraphQL mutation as "not in the
  recording"; replay now applies the shield's verdict first, so only reads can be "missing" ("refresh the fixture").
- **Read-only POSTs need an explicit list** (`safety.readOnlyPosts`): the shield cannot tell a search POST from a write
  by itself. GraphQL bodies are parsed, and a mutation, a subscription or a persisted query without query text stays
  blocked; a catch-all glob is a config error.
- **Ids are faked only from 4 characters up**, in bodies and URLs alike; shorter ids (page 1, item 7) are not personal,
  and faking them in URLs broke routes. Fakes keep length and character classes and are assigned in recording order,
  so the same recording gives the same fixture.
- **Masking needed the Snapshot too.** U1 masked screenshots only; the masked element's text (and a parent's
  `innerText` copy of it) reached `snapshots/*.json`. Now replaced with bullets of the same length; a browser check
  reads the screenshot's pixels to confirm the paint.
- **The gate workflow is a setup template** (`skills/setup/templates/.github/workflows/ui-audit-gate.yml.tmpl`), not
  `ci/ui-audit-gate.yml` as §6 drew it: a stack plugin's `ci/` holds blocks for the project's `ci.yml`, while a whole
  managed workflow comes from the templates (ADR-0008), as governance's do. Its pins are checked by `npm run sync`.
- **The gate needs the app served in CI**, so `targets.web.start` (and `build`) and `run --start` were added; the
  workflow skips itself until a fixture and a start command exist.
- **Edge cases run once per size**, in that size's first theme, and carry the case's name in the combination class, so
  their findings keep their own identity.
- `login` runs without the write block (a person signs in, which posts), opens only an allowed host and refuses a
  session path git would commit (`git check-ignore`; a tracked file counts as not ignored).

### U3 (2026-12-16, #63)

- **§8 re-checked on 2026-12-16** with Playwright 1.65.2 (past the 14-day cooldown; 1.66.0 is newer). The fixtures
  workflow moved from 1.65.1 to 1.65.2. It bundles Chromium 159, WebKit 27.2 and Firefox 159 and ships 207 device
  descriptors, among them `iPhone 15`–`17`, `16e`, `17e` and `Pixel 7`–`9`, each with a `landscape` variant.
  `devices["iPhone 15"]` is a 393×659 viewport, a 393×852 screen, `deviceScaleFactor` 3, `isMobile`, `hasTouch` and
  `defaultBrowserType: "webkit"`. Firefox has no `isMobile`, so `mobile-web` accepts only WebKit and Chromium. Under
  touch emulation `(hover: hover)` is false and `(pointer: coarse)` is true on all three engines.
- **Safe area:** Playwright has no API for it. Chromium accepts `Emulation.setSafeAreaInsetsOverride` over CDP, and
  `env(safe-area-inset-*)` then resolves to the values given. WebKit and Firefox keep 0. `safe-area` is therefore
  judged on Chromium only, with viewport-fit=cover, using a per-device table of insets (`core/devices.mjs`; the largest
  values, as in a home-screen app). Confidence is 0.7.
- **Virtual keyboard:** no engine opens one. Focusing an input changes neither `innerHeight` nor `visualViewport`, and
  `navigator.virtualKeyboard` is missing even on Chromium under mobile emulation. `keyboard-cover` is geometry, with the
  keyboard taking 40% of the viewport:
  - 0.7 when the page asks the keyboard to overlay it (`interactive-widget=overlays-content`);
  - 0.3 for an input in a fixed bar on WebKit, the known iOS Safari behaviour.
  Both cases need U7's `engine: "ios-simulator"` (real Safari, real keyboard) to confirm.
- **Tab differs by engine.** WebKit moves Tab only between form fields, which is Safari's default ("Press Tab to
  highlight each item" off). The keyboard walk, and with it the `focus-*` rules, therefore runs on Chromium and Firefox.
  - The first Firefox run flagged a correct order as broken. The walk compared rounded bounds with raw ones, so a wrap
    back to the first element was not seen. Steps are now keyed by path and rounded place.
  - A step after focus leaves the page, or onto the document's first focusable element, is marked `wrap`.
- **Only Chromium reports `layout-shift` entries.** WebKit and Firefox Snapshots carry `perf.cls: null`.
- **Acceptance bug: `requestIdleCallback`.** WebKit 27.2 lacks it, like shipping Safari; Chromium and Firefox have it.
  Other candidates did not reproduce under emulation:
  - `100vh` under the toolbar: there is no toolbar in emulation;
  - input zoom below 16 px: WebKit does not zoom on focus when emulated;
  - the space-separated `Date` string: it parses on WebKit 27.2 too;
  - `field-sizing`, `calc-size()`, `width: stretch`: all supported by this WebKit.
- **Probe after the a11y engine.** `dark-parity`, `font-scale` and the focus rules need data the Snapshot did not have.
  A driver `probe()` collects it after the screenshot and axe, because it changes the page (theme, viewport, focus,
  Escape). The Snapshot keeps it as `counterpart`, `fontScale` and `focus`, so rules stay pure functions over one
  Snapshot.
- **`font-scale` on web is page zoom:** the page laid out in half the CSS pixels, which equals 200% browser zoom. It is
  skipped below 640 px, where half the width is under WCAG 1.4.10's 320 px.
- The U1 and U2 rule fixtures pass unchanged on WebKit and Firefox. The shield blocks every write, and record, replay
  and masking work on all three engines.

### U4 (2026-12-16, #65)

- **§8 re-checked on 2026-12-16** (code.claude.com docs and the artifacts connector, runtime contract 0.2.110):
  - Subagent frontmatter has `name`, `description`, `tools` and `model`. `model` is `inherit`, an alias (`sonnet`,
    `opus`, `haiku`, `fable`) or a full id. A plugin agent is called as `<plugin>:<agent>`. Both new agents use
    `inherit`; the review records the model id the session passes (`--model`).
  - `disable-model-invocation: true` keeps a skill out of always-on context while `/<plugin>:<skill>` still runs it.
    `review` and `report` use it; ui-audit's always-on total stays at about 300 tokens.
  - An artifact keeps data in its own database. The page writes with `claude.use("db")`, `db.doc("decisions/<fp>").set()`
    and watches with `collection().onSnapshot()`. The database is declared with `declare_capabilities` after the
    first publish. A skill reads it back with `db_list(slug, "decisions")`. `cli.mjs decisions import` accepts those
    rows.
- **The engine does the deterministic work; the skill only runs the agents.** `review prepare` writes one job file per
  screen × combination × eye, `review collect` checks the answers against the contract and writes the verifier's job,
  and `review merge` folds them into `results.json`. Every step is tested in `npm test` without a model call. Merge
  refuses when an audit ran after prepare, because the boxes would point at another page.
- **Crops are checked, not trusted.** The browser cuts them with a canvas, and Node decodes both PNGs and compares a
  9 × 9 grid of pixels. When the browser is missing, the zero-dependency Node cropper is used and the report says so.
  A test proves that a crop shifted by a few pixels fails the check.
- **Full pages go as sections** one first screen tall, at most six per page, so a long page does not turn into an
  unreadable strip. Boxes are image pixels on the section; the engine maps them back to CSS pixels on the page.
- **AI findings never move the gate or the baseline.** They are `warning`, `unverified` unless they merge into a rule
  finding (`rule+ai`, noisy-or confidence), and `baselineOf` skips `source: "ai"`. Rule fingerprints are unchanged.
- **Acceptance met: 9 of 10 (0.90).** On the trial fixtures (checkout, orders, wishlist; web 1280 × 800 and iPhone 15
  Chromium; both eyes; 12 jobs, run as subagents on claude-opus-5-5), the eyes returned 39 candidates. 25 merged into
  rule findings and 12 stayed as AI findings. The verifier confirmed 9 of the 10 high-severity ones: the clipped pay
  label and the badge over the price on both sizes, the orders table off the mobile screen, the bare wishlist empty
  state on both sizes and "Clear list" between safe actions. It rejected one design finding ("pay button before the
  delivery details") as a matter of taste. No answer was dropped by the contract check.
- **The design eye judges taste; the verifier keeps it honest.** The only rejection came from the design eye, which is
  why high-severity AI findings are verified and the design eye never runs in gate-like runs.

### U5 (2026-12-16, #67)

- **§8 re-checked on 2026-12-16:**
  - `work-github` 1.2.1 has no issue API of its own. `write-issue` creates an issue with
    `gh issue create --title … --body-file … --label "type:<type>" --label "status:needs-triage"`. The body uses the
    schema's `### <Section>` headings: Type, Context, Acceptance criteria, Out of scope, Risks, Test plan, Compliance
    impact. A local PBI comes from `pbi.mjs new --title --type --priority`, which writes `docs/pbi/PBI-NNNN-<slug>.md`
    with a header list and `## <Section>` headings. The work source is `work.source` in
    `.claude/ideal-agentic-env.json`. ui-audit builds those same requests and never copies `pbi.mjs`.
  - `gh` 2.97.0: `issue create` has `--title`, `--body-file`, `--label` (repeatable), `--type`, `--parent`,
    `--project`, `--milestone`, `--blocked-by` and `--blocking`. `issue list` takes `--state all`, `--search` and
    `--json number,url,title,body,state`.
    - `--type` names GitHub's issue types, which are separate from work-github's `type:` labels. ui-audit keeps the
      labels.
    - The CLI cannot attach an image to an issue. The evidence is therefore a file next to the plan, embedded by URL
      (`--evidence-url`) once the plan is committed.
  - `Intl` on Node 24.19 (ICU 78.3) and Node 22 (CI) ships full ICU.
    - tr-TR: group ".", decimal ",", dates d.m.y with ".", 24-hour clock.
    - en-US: m/d/y with "/", 12-hour clock.
    - de-DE puts "€" after the amount; fr-FR groups with U+202F (narrow no-break space).
    - The rules run in Node, so browser `Intl` does not matter. A runtime without data for the locale makes `format`
      silent instead of wrong.
- **Pseudo-loc runs in the browser and is put back.** The probe accents every text node, lengthens it by 35% (in
  five-character words, so it wraps like text), measures again and restores the text before the keyboard walk.
  - Element paths carry accessible names, so the lengthened page would get new paths. The probe therefore measures
    the real page right before and gives each element its real path back when the element counts and tags agree
    (`aligned`). Otherwise a start-point match keeps an existing overflow from being reported a second time.
  - It runs on light combinations only: the dark twin has the same layout.
- **Colour-only marks needed a new Snapshot field.** A status dot has no text, so the collector never kept it. `cues`
  holds small marks with no text and no control (background, border or SVG fill, at most 300), with the text of their
  parent. A mark family is reported when no word in that text, and no shape, tells its colours apart. Digits do not
  count, so "Order 1042" vs "Order 1043" is not a difference.
- **`mixed-language` stays a heuristic.** It looks at the script, then at function words per language, where letters
  only one language uses count double. Shared words such as "de", "en" and "is" appear in several lists, so a margin
  of 2 is needed. Text marked with its own `lang` (below `<html>`), code and short labels are left out. Confidence is
  0.4 (0.6 for a script mismatch).
- **`format` stays narrow on purpose.**
  - Numbers are reported only when they have both a group and a decimal separator. "1,234" alone is ambiguous across
    locales.
  - Currency checks the symbol side only for symbols: "1.234,56 TL" is normal Turkish though Intl writes "₺1.234,56".
  - ISO dates are accepted everywhere.
  - A 12-hour time in a 24-hour locale has low confidence: en-GB is h23 in CLDR, yet its apps often show AM/PM.
- **`duplicate-content` groups by component, not path.** A path made from role and name contains the text itself. A
  group is a tag, role, type and colour. A repeat is reported only when the rest of the list is mostly distinct, so
  repeated buttons ("Add to cart") stay quiet.
- **The plan builds requests, never sends them.** `cli.mjs plan` writes the plan, the evidence crops (Node cropper,
  checked against the screenshot), the bodies and `items.json` with the exact `gh` or `pbi.mjs` call. The skill shows
  the list and creates nothing before a yes.
  - Duplicates are matched on the line `ui-audit fingerprint: <fp>` in issue bodies (from `gh issue list --search`) or
    in `docs/pbi/`.
  - A plan file without the generated mark is never overwritten.
- **Screens kept from the AI keep their images local in work items too:** an issue would publish the image.
- **No eval case for `review`, `report` or `plan`.** All three are user-only (`disable-model-invocation`), so nothing
  can trigger them. The validator asks eval cases only of model-invocable skills, and `audit`'s cases did not change.
  The four existing cases were not rerun.

### U6 (2026-12-16, #69)

- **§8 re-checked on 2026-12-16:**
  - Appium 4.0.2 (2026-11-27) and the UiAutomator2 driver 10.4.1 (2026-11-27) were the newest releases past the 14-day
    cooldown. UiAutomator2 9 and later supports Appium 4 only. Endpoints sit at the server root (`GET /status`, no
    `/wd/hub`).
  - The `mobile:` commands used are `deepLink`, `startActivity` (action, uri, wait), `activateApp`, `terminateApp` and
    `scrollGesture`. Logs come from `/se/log` (`logcat`); contexts from `/contexts`; `includeExtraRenderingInfo`
    from `/appium/settings`.
  - adb on Android 15 (API 35), emulator 37.2.13, adb 37.0.1:
    - `cmd uimode night yes|no`;
    - `settings put system font_scale`, `user_rotation` and `accelerometer_rotation`;
    - the three animation scales and `global http_proxy` (clearing it takes `:0` and then a delete);
    - `wm density`, `wm size`, `emu avd name`, `getprop sys.boot_completed`, `pidof`, `logcat -d -v threadtime --pid`,
      `cmd statusbar collapse` and `dumpsys gfxinfo <pkg> [reset]`. All behave as §3.2 expects.
  - **ATF:** Accessibility Test Framework for Android 4.1.1 is an AAR that needs the app's Views or
    AccessibilityNodeInfo on the device.
    - A host-side run on the UiAutomator hierarchy is not supported.
    - An on-device run needs an instrumentation APK built against the app, which ui-audit may not add.
    - Neither Appium driver exposes ATF, and Accessibility Scanner has no adb interface.
    - Decision: the checks the element tree can answer become `atf/*` rules at low confidence: duplicate clickable
      bounds, redundant description, editable content description and text sized in dp. Target size and contrast are
      `small-target` and `contrast`.
  - Android 14+ scales large text non-linearly. The size estimate follows AOSP's table for 2.0.
  - Appium's Chrome-in-emulator session was not checked: mobile web stays on Playwright (U3).
- **UiAutomator2's page source has gaps:**
  - `text-size` and `text-unit` appear only with `includeExtraRenderingInfo`, and not on every screen (Settings' App
    info had none).
  - Bounds are physical pixels, already clipped to the visible area.
  - `<hierarchy width height>` leaves out the system bars, so the viewport comes from the root nodes' bounds.
- **Text cut at the largest font scale is found by comparing two scales.** With no text sizes, a single-line text is
  reported when it reaches its column's right edge only at 2.0 and its width at 1.0, times the measured scale ratio,
  no longer fits. This is `font-scale`'s `grown-text` check, confidence 0.6. `text-truncated` estimates from the text
  size when the size is there.
- **Rows cut by a scrolling list's edge are not small targets.** The tree clips them to the visible part, so they are
  marked `edgeClipped` and left out of `small-target` and `target-spacing`.
- **The jank scroll must stay away from the screen edges.** A gesture from the top edge pulled down the notification
  shade and covered the next screen. The gesture is inset by 20%, and navigation collapses the status bar first.
- **An emulator's renderer drops frames.** Settings showed 70-96% janky frames on the emulator, so `jank` there has
  confidence 0.2 (0.5 on a device).
- **Only changed settings are restored.** Restoring every read value wrote `:0` into an unset `http_proxy`. The
  restore file now holds only the keys the run changes, and a null value is deleted.
- **Acceptance (2026-12-16):**
  - Setup: AVD on Android 15 (arm64), Appium 4.0.2 and UiAutomator2 10.4.1. The trial app was the built-in Settings
    app (home, Display & touch, App info), with a small stand-in for WireMock's admin API (health and one POST stub).
    No WireMock or mitmproxy was installed.
  - Result: `run --platform android` failed the gate on one `font-scale` finding. App info's "1.13 MB used in internal
    storage" stays on one line at 2.0, needs about 376 dp and its box ends at 371 dp. This is overflow at the largest
    font scale, so acceptance is met.
  - Other findings: `atf/text-size-unit` on the screen title, `console-error` warnings from logcat and `jank` at 0.2.
  - Every changed setting was back after the run.
- **Not exercised on a device:** WebView context switching (Settings has no WebView), `mobile: deepLink`, mitmproxy,
  `--boot`, apk install and the clock extra. The fake-server tests cover each one.
- **No eval case changed.** `audit`'s description is unchanged and `setup` is user-only. Only skill bodies changed, so
  the existing cases were not rerun.

### U7 (2026-12-17, #71)

- **§8 re-checked on 2026-12-17:**
  - The XCUITest driver 13.8.5 was the newest release past the 14-day cooldown (13.11.1 was newer). It runs on Appium
    4.0.2 with Xcode 27.1 and iOS 27.0 simulators; WebDriverAgent builds on the first session (about a minute).
  - The `mobile:` commands used are `deviceScreenInfo` (status bar size and scale), `getAppearance`, `contentSize`,
    `deepLink` (url, bundleId), `activateApp`, `terminateApp`, `getContexts` (`waitForWebviewMs`), `hideKeyboard` and
    `performAccessibilityAudit`. Log types are `syslog`, `crashlog`, `performance`, `safariConsole`, `safariNetwork`
    and `server`.
  - **`performAccessibilityAudit` works through Appium.** It returns each issue's audit type, description and element
    (label, identifier, rect). Decision: it becomes the `xcui-audit/*` rule (gate warning), and its TextClipped at AX5
    feeds `font-scale`.
  - `xcrun simctl ui <udid> appearance light|dark` and `content_size <size>` (extra-small to
    accessibility-extra-extra-extra-large) work, and a SwiftUI app relayouts live. Reduce Motion has no `simctl ui`
    switch: `simctl spawn <udid> defaults write com.apple.Accessibility ReduceMotionEnabled -bool true`, deleted to
    restore. `simctl appinfo`, `list devices|runtimes -j`, `boot` and `bootstatus -b` behave as §3.2 expects. Xcode
    27 has no Simulator.app; everything goes through `simctl`.
  - **WebView contexts on iOS:** a WKWebView appears only when it sets `isInspectable = true`. A debug app built outside
    Xcode is listed by the remote debugger as `process-<CFBundleExecutable>`, so the session passes
    `additionalWebviewBundleIds`. Inside the WebView CSS px equal points.
  - `os_log`: `simctl spawn <udid> log show --style ndjson --predicate 'process == "…" AND (messageType == error OR
    messageType == fault)'`. Most errors in an app's process come from Apple's own subsystems; those are dropped.
  - Appium's Safari session (`browserName: Safari`) starts in about 7 s in a WEBVIEW context. Chrome in the Android
    emulator needs a Chromedriver that matches the emulator's Chrome (124 on the API 35 image); Appium downloads one
    only with the `chromedriver_autodownload` insecure feature and the capability, so it is opt-in
    (`targets.web.appium.chromedriverAutodownload`).
- **XCUITest's page source has gaps:**
  - No font size: it is estimated from a text's height (`h / 1.19`), so iOS `small-text` has confidence 0.5.
  - `visible="false"` marks elements under the status bar, so it cannot mean hidden; only a zero size or an off-screen
    box does.
  - No safe-area API: the top inset is the status bar (54 pt on iPhone 17), the bottom 34 pt on Face ID iPhones. The
    real WebView there starts at 62 pt, so `targets.ios.safeArea` overrides the estimate.
- **Real Safari on iOS 27 changes U3's estimates.** In a portrait tab `env(safe-area-inset-*)` is 0 even with
  `viewport-fit=cover`, and the keyboard pushed a fixed bottom bar above itself: U3's "WebKit leaves fixed bars behind
  the keyboard" did not reproduce. The emulated `safe-area` drops to 0.5 and the WebKit fixed-bar `keyboard-cover` to
  0.2; on a real device both are measured (0.9).
- **Safari's WebView element covers the whole screen.** Its y is not where the page starts. The page offset comes from
  the focused input's native twin (native 435 pt, CSS 373 px: 62).
- **Acceptance (2026-12-17):**
  - Setup: iPhone 17 simulator, iOS 27.0, Xcode 27.1, Appium 4.0.2, XCUITest 13.8.5. The trial app was a small SwiftUI
    app built with `swiftc` for the simulator, with deliberate defects (a title under the status bar, a button over the
    home indicator, a fixed one-line summary, 9 pt fine print, a 4 pt info button, an `os_log` error and a WebView
    screen). Write protection was a small stand-in for WireMock's admin API. No WireMock or mitmproxy was installed.
  - Result: `run --platform ios` (light and dark, hybrid on) failed the gate on 20 findings. They included `safe-area`
    for the title, the summary and Continue, and `font-scale` at Dynamic Type AX5 (title, summary and fine print
    overlapping). Also `xcui-audit/*` (hit region, contrast, Dynamic Type, text clipped, element description),
    `small-text` (about 10 pt), `small-target`, `contrast` and `console-error`. The WebView combination got
    `page-overflow-x`, `offscreen-x`, `raw-key` and `small-target`. Acceptance is met.
  - Appearance, content size and Reduce Motion were back to light, large and unset after each run.
  - Safari (`engine: "ios-simulator"`) on a chat page: the keyboard was measured (top at 528 px in the page), and the
    fixed input sat above it, so no finding. Chrome (`engine: "android-emulator"`) on the Android 15 AVD with `--boot`:
    dpr 2.62, keyboard measured, input above it, no finding; the emulator was shut down after.
- **Not exercised on a device:** mitmproxy, `.app` install from `targets.ios.app`, `steps` on iOS, landscape on an app
  that locks rotation, and hybrid on Android. The fake-server tests cover each one.
- **No eval case changed.** `audit`'s description is unchanged and `setup` is user-only. Only skill bodies changed, so
  the existing cases were not rerun.

### U8 (2026-12-17, #73)

- **§8 re-checked on 2026-12-17** with Playwright 1.65.2 (still the newest release past the 14-day cooldown; 1.66.0
  came out on 2026-12-10):
  - `forcedColors: "active"` (context option) and `page.emulateMedia({ forcedColors })`: Chromium 159 matches the media
    query and forces the palette. WebKit 27.2 matches the query but does not force colours (and has no
    `forced-color-adjust`). Firefox 159 forces colours, but `emulateMedia({ forcedColors: "none" })` did not turn off a
    context-level setting. Decision: `forced-colors` is measured on Chromium only.
    `emulateMedia({ contrast: "more" })` works on all three.
  - Performance entry types: Chromium has `longtask`, `long-animation-frame`, `largest-contentful-paint`, `paint`,
    `event` and `layout-shift`; WebKit and Firefox have `largest-contentful-paint`, `paint` and `event`, and no
    `longtask`. Decision: `long-task` uses Event Timing of the driver's own interactions on every engine, with long
    tasks on Chromium. `slow-first-content` reloads on Chromium under CDP throttling (`Network.emulateNetworkConditions`
    with Lighthouse's slow 4G, `Emulation.setCPUThrottlingRate` 4); WebKit and Firefox report the plain load's LCP.
  - SARIF for GitHub code scanning (GitHub's "SARIF support for code scanning", read on 2026-12-17): only 2.1.0;
    `driver.name` and `rules` required; a rule needs `id`, `shortDescription.text`, `fullDescription.text` and
    `help.text`; a result needs `message.text` and a `physicalLocation` with a `region`. Code scanning reads only
    `partialFingerprints.primaryLocationLineHash`; limits are 20 runs per file, 25,000 results per run and 10 MB
    gzipped. Each result is located at the screen's `key` line in `ui-audit/config.json`, since a UI finding has no
    source line.
- **The pixel diff is our own, in Node.** PNG is decoded and encoded with `node:zlib` (no `pngjs`, no `pixelmatch`):
  YIQ distance with pixelmatch's threshold (0.1) and its anti-aliasing test, then regions on a 16 px grid with a flood
  fill, at least 20 pixels each, at most 12 per screen. A screenshot of another size is one region over the whole page.
  Baseline images are written only by `baseline update --images`; diff images are evidence in `ui-audit/out/diff/`.
- **Tokens come from the page first.** Every CSS custom property in the page's stylesheets is resolved by the browser
  (a hidden probe element), so Tailwind, CSS-in-JS and plain CSS variables need no parser. Token files add the design
  plugin's formats (`rules.tokens`, then `design.tokenFiles`, then the design plugin's defaults). Without any token
  `off-token` stays silent.
- **Custom rules are trusted project code.** They load only from realpaths inside the project (`..`, an absolute path
  elsewhere and a symbolic link out are config errors) and run in the audit's own process with no sandbox; the README
  and `rules/ui-audit.md` say so. A rule cannot report under another rule's id (`hit.rule` must be `<id>` or
  `<id>/<sub>`), and the built-in namespaces (`ui-audit`, `axe`, `atf`, `xcui-audit`, `states`, `visual`, `document`,
  `off-token`) are reserved.
- **Browser fixtures:** `component-drift` compares a page with itself (`<meta name="ui-audit-run" content="alone">`),
  since fixture pages are unrelated screens; the determinism check now ignores timing values (LCP, Event Timing).
  The whole workflow took 9:17 locally (289 checks) and 11:25 in CI on #73, under the 20-minute timeout.
- **Acceptance (2026-12-17):**
  - A scratch shop project (a Node server with `/api/products` and Vite), scaffolded with `setup.mjs`, with a custom
    rule `shop/no-lorem` (gate `error`, bad and good fixtures) in `ui-audit/rules/` and `rules.custom` set.
    `cli.mjs rules test` passed and `record` wrote the fixture.
  - The steps of the shipped `ui-audit-gate.yml` (replay mode) run locally: the job failed on `shop/no-lorem` (C1,
    error) plus a `forced-colors` warning; after the copy was fixed and the fixture re-recorded, the job passed.
    `sarif`, `baseline update --images` and `compare` worked on the same project. Acceptance is met.
  - `browser-fixtures.mjs` repeats it in CI: a project's custom rule fails `cli.mjs run --replay` on Chromium.
- **No eval case changed.** No model-invocable description changed; only skill bodies did.

## 10. Status

- [x] U1 foundation and the web core (0.1.0) (#60)
- [x] U2 fixtures, privacy and the CI gate (0.2.0) (#62)
- [x] U3 mobile web and keyboard (0.3.0) (#63)
- [x] U4 AI pass, merging and the decision report (0.4.0) (#65)
- [x] U5 content rules, plans and work items (0.5.0) (#67)
- [x] U6 Android (0.6.0) (#69)
- [x] U7 iOS and hybrid (0.7.0) (#71)
- [x] U8 regression, tokens, custom rules (0.8.0) (#73)
- [x] U9 trial and maturity (1.0.0): replaced by audits of the sample and demo applications ([ADR-0028](../adr/0028-ui-audit-plugin.md), amendment). The owner's own application is still open.
