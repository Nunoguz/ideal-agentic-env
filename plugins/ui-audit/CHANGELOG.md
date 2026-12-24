# Changelog: ui-audit

## 1.0.1

- **`audit` also summarises a finished audit,** so the report rules of the skill apply to it. Found by reading the results of the first run of the output evals.

## 1.0.0

**Stable** for web applications and for Android and iOS apps, after the first full audits (X6 of
[the coverage plan](../../docs/plans/2026-12-coverage.md)): four web applications and an Expo app on both platforms. From
this release these change only in a major release with a migration note:

- the skill names, the commands, options and exit codes of `cli.mjs`;
- the keys of `ui-audit/config.json`, and the files a project commits (fixture, baseline, suppressions, decisions);
- the ids and fingerprints of findings, and which rules fail the gate.

**Experimental parts, outside the promise:** real Safari and Chrome (`ios-simulator`, `android-emulator`), WebViews inside
apps (`hybrid`) and the AI review (`/ui-audit:review`). The trial did not cover them.

**New**

- **`rtl` for native apps.** The app starts again in a right-to-left language and is put back. Only the app changes, never
  the device: Android 13 and newer keep a language per app, and iOS takes it as a launch argument. An app that mirrors
  nothing is one finding per screen.

**Fewer false alarms** (30 of the first 100 findings were wrong; the README has the table)

- `component-drift` no longer compares the current, pressed or selected control with the others of its kind.
- `off-token` ignores the 5 px corners Safari gives every `select`.
- `input-zoom` skips selects and date fields. They open a picker, and Safari does not zoom (measured on an iOS 17.5 simulator).
- `console-error`: the auditor's own style no longer breaks a page's Content-Security-Policy, and Android's `FrameTracker`
  lines are left out.
- iOS: React Native's text, which XCUITest gives twice, is read once.
- `pseudo-loc` is a warning when the app has one language. It stays an error with two or more, or with `app.rtl`.

**Fixed**

- `record` replaced an id that a screen's `route` names, so `run --replay` could never open that screen. Such ids are kept
  now; the configuration already holds them. **Record again** if a screen has an id in its address.
- A run with audit errors printed "gate pass" while it exited with 2. It says "not decided" now, and `baseline update`
  warns when the last audit had errors.
- `record` says why a server-rendered application has nothing to record.

**Migration note.** Run `/ui-audit:setup --refresh`, audit once and run `baseline update`: findings listed above disappear.
Nothing fails the gate that passed before.

## 0.16.0

Web screens that have no address of their own (X5 of [the coverage plan](../../docs/plans/2026-12-coverage.md)). Run
`/ui-audit:setup --refresh`.

- **`steps` for web screens:** `click`, `fill`, `select`, `check`, `waitFor` and `waitMs` lead from a route to the later
  steps of a wizard, under the same shield. A list must end with a `waitFor` that only the target screen satisfies, so a
  form that refused to go on is an audit error and never measured as the next step.
- **`answers`:** the auditor's own answer to a write that a wizard waits for. The write is still blocked and reported; it
  never reaches the network.
- A screen with steps, and the one after it, start in a fresh browser session. `record` takes the steps too.
- In a replay with edge cases, a screen the edge case closed off is listed as "not reached" (`results.json`
  `notReached`).
- **Changed:** `state.click` on a web control without any text, accessible name, title or image description is now
  refused (exit 3), as the README always said. Before, a nameless control was clicked. Give it an accessible name.
- **Changed:** a screen with a `route` and only `tap` or `back` steps is a config error when the configuration has no
  Android or iOS target; those steps never did anything there.

## 0.15.2

- The managed engine passes governance's Semgrep gate again: the two calls that run `targets.web.build` and
  `targets.web.start` through the shell now carry a justified `nosemgrep` note. No change in behaviour; run
  `/ui-audit:setup --refresh`.

## 0.15.1

- `setup` no longer says iOS apps come later: they are supported since 0.7.0.
- `doctor android` and `doctor ios` say when the installed driver needs Appium 4 (UiAutomator2 9 and XCUITest 13 on) and
  an older Appium is installed; before, both passed and the first session failed. The docs name the tested versions
  (Appium 4.0.2, UiAutomator2 10.4.1, XCUITest 13.8.5) instead of "Appium 2 or newer".
- The managed CI workflows set up Node 24 (npm 11) instead of Node 22.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 0.15.0

Measured on real pages (F1 and F2 of [the ui-audit field plan](../../docs/plans/2026-12-ui-audit-field.md)). No
breaking change; run `/ui-audit:setup --refresh`. Some findings in an existing baseline disappear or are grouped, so
refresh the baseline after the first run.

- **Fewer false alarms:**
  - Focus, hover and zoom are measured after short transitions end. A ring that fades in counts as a ring, and a
    drawer sliding out is not off-screen content.
  - `covered`, `small-target`, `text-overlap` and `text-over-image` skip what a container cuts away, such as the
    entries of a collapsed menu.
  - `text-spill` and `text-overlap` measure letters, not the font's line box. Avatar stacks do not overlap.
  - `offscreen-x` leaves out closed drawers and skip links.
  - `duplicate-content` compares whole list items on the web, so table rows may share a city, a job or a date.
  - `off-token` accepts tints of a token colour and steps of Tailwind's `--spacing` unit. It judges paddings only on
    pages that name spacing tokens.
  - `pseudo-loc` leaves initials and two-letter codes as they are; no language makes them longer.
  - `text-over-image` skips text painted by its background, `color-only` a colour picker, `caps-length` codes such as
    an IBAN, `mixed-language` lorem ipsum, and `input-purpose` a site's name or a backup address.
- **One defect, one finding:** axe's target-size and name checks are dropped where `small-target` or `sr-text` reported
  the same element. `format` and `offscreen-x` report repeats of one component once, with a count.
- **To confirm:** a truncated preview inside a link or button (`text-clipped`) no longer fails the gate.
- **New rules (warnings):** `placeholder-label`, `dead-link` and `page-title`.
- **A new clean page,** `fixtures/clean/patterns.html`, holds these patterns; every rule must stay silent on it.

## 0.14.0

Native parity, as far as the native trees allow (Q6 of [the ui-audit quality
plan](../../docs/plans/2026-12-ui-audit-quality.md)). No breaking change; run `/ui-audit:setup --refresh`.

- **`generic-link-text` runs on Android and iOS:** a button or link named "Click here", or several named "Learn more".
  The repeated-name case stays "to confirm", because a native cell often gives screen readers the context.
- **The native clean corpus:** a real recorded Android Settings screen runs through every Android rule and must give
  no finding. A rule is opened to native only after it stays silent there.
- **The README says which rules stay web-only, and why.** Native trees have no colours, CSS or network log. Their
  headings have no level. Their text comes before `textAllCaps` and without a line count. `rtl` on native needs a
  device-wide setting and a restart, so it waits for a device trial.

## 0.13.0

Findings that explain themselves, and a cheaper AI review (Q5 of [the ui-audit quality
plan](../../docs/plans/2026-12-ui-audit-quality.md)). No breaking change; run `/ui-audit:setup --refresh`.

- **Likely cause:** layout findings name why, from the computed style the Snapshot already has, in the observation
  and as `measured.cause`. Examples: `white-space: nowrap` in a fixed box, a fixed height shorter than the text, the
  element that reaches past the viewport, the fixed bar drawn over a control, the clipping container, the absolutely
  positioned text that does not move. A cause is added only when the style shows it. Fingerprints do not change.
- **`review prepare --changed`:** screens that look the same as their baseline image are left out of the AI review.
  A screen with no baseline image is still reviewed. `/ui-audit:review` offers it.
- **`cli.mjs rules catalog`** lists every built-in rule. **`cli.mjs rules explain <id>`** shows one rule's thresholds
  with the project's overrides, its fix, its references and its decisions. It also works for a sub-rule such as
  `axe/image-alt`, and for custom rules.
- **The README's rule table is tested against the registry:** every rule has one row, and the row's gate matches.
- The wrapper rules (`axe`, `atf`, `xcui-audit`) say where their per-check fix comes from.

## 0.12.0

Interaction and accessibility depth (Q4 of [the ui-audit quality
plan](../../docs/plans/2026-12-ui-audit-quality.md)). No breaking change; run `/ui-audit:setup --refresh`.

- **New rules:**
  - `reduced-motion` (warning): with `prefers-reduced-motion: reduce` emulated, an endless animation still moves an
    element over 48 px. Spinners and fades stay. Finite animations and transitions are left out because a probe
    catches them or not depending on timing.
  - `text-over-image` (error, to confirm): text axe could not judge (a background image, a gradient, an overlapping
    element) is measured on its own background. The text is made transparent for a moment, its line boxes are
    captured, and each pixel's contrast against the text colour is computed. The darkest tenth decides.
  - `nested-scroll` (warning, mobile web): a scroll container inside another on the same axis.
- **`rules.axeBestPractice: true`:** axe's best-practice rules (heading order, landmarks, region,
  `page-has-heading-one`) run too, as warnings. The clean corpus meets them.
- **Rule hits may carry their own gate,** which is how one rule (`axe`) reports WCAG errors and best-practice warnings.
- **The browser fixture workflow runs in three parallel jobs** (`browser-fixtures.mjs --part clean|rules|rest`). As
  one job it took about 18 minutes and was cancelled at its 20-minute limit. A failed determinism check now names
  the findings that differ.
- **Fixed: `stuck-loading` was not deterministic (since 0.10.0).** A rotating spinner's box was measured at the
  angle of the moment, so two runs gave two boxes. Animating elements now report their layout box.
- **`browser-fixtures.mjs --rules a,b`** runs the clean corpus and only those rules' fixtures, for working on a few
  rules.
- **Snapshot (optional fields, schema 1):** `motion`, `textOverImage`, `nested`; an axe violation's `bestPractice`.
- **Not added:** `form-error` from the plan. `color-only` already reports an `aria-invalid` field without a message.

## 0.11.0

The design eye (Q3 of [the ui-audit quality plan](../../docs/plans/2026-12-ui-audit-quality.md)): eight rules for slips
a designer would mark in any product. All are warnings with confidence at most 0.8, so none fails the gate. Each
measures a slip, not a style choice. No breaking change; run `/ui-audit:setup --refresh` to update the engine.

- **New rules:**
  - `heading-structure`: no `h1`, or a skipped heading level.
  - `near-alignment` and `spacing-rhythm`: an item 1 to 2 px off its column's edge, or a gap 1 to 2 px off its stack's
    rhythm.
  - `type-scale`: more text sizes, weights or colours than a type scale has (10, 4 and 10, configurable).
  - `primary-action-count`: two buttons filled alike, side by side.
  - `case-consistency`: one kind of button mixing letter cases.
  - `generic-link-text`: "click here", or repeated "Read more" links with nothing to tell them apart.
  - `caps-length`: long running text in capitals.
- **Snapshot (optional fields, schema 1):** `headings`, a node's `pid` (its DOM parent) and `style.textTransform`.
- **Not added:** `empty-state` from the plan. An empty list cannot be told apart from one that is empty on purpose
  without the edge cases, and there `states` already reports a missing empty state.

## 0.10.0

Ten measured rules from data the collector already had (Q2 of [the ui-audit quality
plan](../../docs/plans/2026-12-ui-audit-quality.md)), each with bad and good fixtures in three browsers and silent on
the clean corpus, which gains a shop page with the patterns these rules must not confuse. No breaking change: a 0.9
configuration, baseline, Snapshot and decisions file stay valid. Run `/ui-audit:setup --refresh` to update the engine.

- **New rules:**
  - `failed-request` (error): a fetch, XHR, script or stylesheet answered 4xx or 5xx or failed. Left out: 401 (a
    signed-out session probe), requests the page cancels, analytics and error-reporting hosts, requests the auditor
    stopped and `ignore` globs. A 4xx fetch is "to confirm".
  - `broken-image` (error): a visible `<img>` whose request failed or that finished with no pixels.
  - `image-distortion` and `image-blurry` (warnings): an image drawn off its aspect ratio with `object-fit: fill`, or
    upscaled past 1.33 screen pixels per image pixel (density counted up to 2×).
  - `missing-font` (warning): a web font download failed and visible text falls back. Faces with only `local()`
    sources are left out.
  - `stuck-loading` (error): a spinner, skeleton, indeterminate progress bar or `aria-busy` region in the first screen,
    still there after the screen settled and again seconds later.
  - `placeholder-text` (error): lorem ipsum, `TODO:` and stand-in copy.
  - `input-zoom` (mobile web) and `input-purpose` (WCAG 1.3.5) (warnings): text fields that iOS Safari zooms into, and
    email, phone, URL, postal code and one-time code fields without their type, keyboard or autocomplete token.
  - `button-wrap` (warning): a short control label that breaks over lines.
- **Snapshot (optional fields, schema 1):**
  - `images`, `fonts`, `busy` and `busyLater`;
  - a network entry's resource `type` and `auditor` mark;
  - a node's `field` and `textLines`;
  - `page.maximumScale`.
- **Fewer false positives:**
  - `raw-key` no longer reports "undefined" or "null" in prose or code, app ids or file names. A lone `null` is "to
    confirm".
  - `duplicate-content` leaves out the same action under different items ("Add to cart" on each card).
  - `off-token` leaves out the browser's own progress and meter tracks.
  - `console-error` leaves out the browser's "Failed to load resource" line, which the new rules report with the
    request.
- **Fixed:** an object in `rules.override` that names thresholds (`{ "line-length": { "max": 90 } }`) was ignored.
  Named thresholds now apply, for every platform or under a platform key.

## 0.9.0

Precision first (Q1 of [the ui-audit quality plan](../../docs/plans/2026-12-ui-audit-quality.md)): a corpus of correct
real-world pages on which every rule must stay silent, the false positives it found fixed, and a confidence floor for
the gate. No breaking change: a 0.8 configuration, baseline, Snapshot and decisions file stay valid. Run
`/ui-audit:setup --refresh` to update the engine. Some findings an earlier version reported are no longer reported
(below); after the refresh they show as resolved once.

- **Clean corpus:** `fixtures/clean/` (a marketing page, a dashboard, a checkout form, a long article, an open dialog
  and a right-to-left page) runs on Chromium, WebKit and Firefox, in the dark theme and in an emulated iPhone, and must
  give no finding at all. It found 15 rules reporting correct patterns; each pattern is now a kept fixture.
- **Fixed false positives:**
  - `offscreen-x` measures what a container leaves visible: a carousel's hidden slides are not off screen.
  - `ancestor-clip` leaves a strip alone (a carousel, a marquee: a container that hides whole items).
  - `text-overlap` and `covered` leave content under a fixed or sticky bar (a cookie banner) that the page scrolls out
    from under it; content a bar covers at every scroll position (the end of the page) is still reported.
    `text-overlap` also ignores two inline links in one paragraph whose wrapped boxes meet.
  - `small-target` follows WCAG 2.5.8 as written: a checkbox or radio counts with its labels, and an undersized target
    with no other target within a 24 px circle passes (the spacing exception). Native minimums stay sizes.
  - `target-spacing` reports only controls small in both directions (stacked menu links and full-width rows are fine);
    with a mouse "small" is WCAG's 24 px.
  - `hover-only` leaves a tooltip that repeats the control's own name; `duplicate-content` leaves aria-hidden and inert
    content (a marquee's loop copy); `forced-colors` leaves a decorative mark beside its text and links (forced colours
    keep the link colour); `states/no-hover` counts the pointer cursor as a reaction.
  - `component-drift` compares a control with others of the same class names (another class is another variant),
    tells toggles and glyph buttons from action buttons, counts a background equal to what is behind it as plain, and
    leaves plain text links out.
  - `rtl` is not re-measured on a page that is already right to left; `focus-visible` takes resting looks with nothing
    focused (an autofocused dialog button looked ringless); the content of a closed `<details>` counts as hidden
    (Firefox kept its old geometry after a resize).
  - `page-length` defaults to 10 screens on mobile and native (was 4); a landing page of five screens is normal.
- **`gate.minConfidence`** (default 0.8): an error finding below it is reported as "to confirm" (findings.md, the job
  summary, SARIF level `note`) and does not fail the gate. This covers estimates such as `keyboard-cover` on WebKit,
  `safe-area` without real insets, native contrast sampled from a screenshot and iOS text sizes estimated from height;
  set `gate.minConfidence: 0` for the old behaviour. A finding's confidence is now its surest instance.
- **`cli.mjs rules stats`:** decisions and the false-positive rate (won't: false positive) per rule, from
  `ui-audit/decisions.json`, to find a rule to override or demote.
- **Snapshot:** optional `ariaHidden`, `hitBounds` and `classes` on nodes and `cursor` in the states probe
  (`schemaVersion` stays "1").

## 0.8.0

Visual regression, design-token, state and performance rules, the project's own rules, a closing comparison and a
SARIF export (U8 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No breaking change: a 0.7 configuration,
baseline, Snapshot and decisions file stay valid, and existing findings keep their ids and fingerprints. Run
`/ui-audit:setup --refresh` to update the engine. Every new rule is a warning, so the gate fails on nothing new by
itself.

- **Visual regression:** `baseline update --images` keeps the run's screenshots in `ui-audit/baseline-images/`; later
  runs compare against them in Node (perceptual YIQ distance, anti-aliasing ignored, regions on a grid) and report
  `visual-diff` with the elements in each region and a diff image.
- **Rules:** `off-token` (the page's CSS custom properties and `rules.tokens`, `design.tokenFiles` or the design
  plugin's default token files), `component-drift` (across the screens of a combination), `states/*` (hover and focus
  shifts and contrast, no hover look, disabled, empty, error and loading states), `line-length`, `forced-colors`
  (Chromium), `rtl` (when `app.rtl` or a right-to-left locale), `slow-first-content` (LCP on a throttled Chromium
  reload) and `long-task` (Event Timing of the driver's own interactions, long tasks on Chromium).
- **Custom rules:** `defineRule({ id, platforms, gate, check, fixtures })` from
  `.github/scripts/ui-audit/rules/api.mjs`, loaded from `rules.custom` inside the project only. Ids are
  `<namespace>/<name>` and may not take a built-in namespace; the fixtures run before every audit; a rule that throws or
  whose fixtures fail is an audit error. `cli.mjs rules test | list`.
- **The closing comparison:** the first `baseline update` keeps `ui-audit/first-audit.json`; `cli.mjs compare` writes
  `compare.md` (finding counts, page height, the primary element in the first screen, the inventory). The plan's
  closing check names it.
- **SARIF:** `cli.mjs sarif` writes SARIF 2.1.0 with fingerprints as `partialFingerprints`, each result located at the
  screen's line in `ui-audit/config.json`.
- **Snapshot:** optional `tokens`, `interaction`, `forcedColors`, `rtl`, `edge`, `visual`, `perf.lcp`,
  `perf.interactions`, `perf.longTasks`, `style.opacity`, `style.borderWidth`, `states.disabled` and a cue's
  `backdrop` (`schemaVersion` stays "1"). Config: `app.rtl`, `rules.tokens`, `output.baselineImages`,
  `output.firstAudit`.

## 0.7.0

iOS apps, hybrid apps and real mobile browsers (U7 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No
breaking change: a 0.6 configuration, baseline, Snapshot and decisions file stay valid, and existing findings keep their
ids and fingerprints. Run `/ui-audit:setup --refresh` to update the engine.

- **The iOS driver:** `cli.mjs run --platform ios [--boot]` (macOS) drives the app on a simulator through the project's
  Appium and the XCUITest driver. The element tree becomes a Snapshot in points (44 pt targets, 11 pt text estimated
  from the height); screens open by `deepLink` or `steps`; `os_log` errors and faults of the app feed `console-error`;
  the safe area comes from the status bar and the home indicator.
- **The simulator:** found by name or UDID with `xcrun simctl` (`--boot` boots it; none is created); appearance, Dynamic
  Type and Reduce Motion are set for the run and always restored, also after a failure; `cli.mjs restore ios` restores
  what a killed run left.
- **Rules:** `font-scale` at Dynamic Type AX5, `orientation` and a measured `keyboard-cover` on iOS, `safe-area` on
  native iOS, and `xcui-audit/*` from Xcode's accessibility audit (`mobile: performAccessibilityAudit`). Lower
  confidence for the emulated estimates: `safe-area` on Chromium 0.7 → 0.5, `keyboard-cover` on WebKit's fixed bars
  0.3 → 0.2. Android `small-text` observations now say sp.
- **Hybrid apps:** `targets.android.hybrid` and `targets.ios.hybrid` measure each WebView as a web page in its own
  context with the web rules and injected axe-core (combination `…+webview`).
- **Real mobile browsers:** `matrix["mobile-web"][].engine` accepts `ios-simulator` (Safari) and `android-emulator`
  (Chrome), with `targets.web.devices`, the required `targets.web.writeProtection` and
  `targets.web.appium.chromedriverAutodownload`; the keyboard really opens and the browser's own insets are read.
- **Write protection:** `targets.ios.writeProtection` and `targets.web.writeProtection` are fail-closed like Android's.
- **Setup:** an `ios` profile (an Xcode project, React Native or Expo) and `cli.mjs doctor ios`.

## 0.6.0

Android apps (U6 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No breaking change: a 0.5
configuration, baseline, Snapshot and decisions file stay valid, and existing findings keep their ids and fingerprints.
Run `/ui-audit:setup --refresh` to update the engine.

- **The Android driver:** `cli.mjs run --platform android [--boot]` drives the app through the project's Appium (2 or
  newer) and the UiAutomator2 driver with a zero-dependency W3C WebDriver client. The element tree becomes a Snapshot
  in dp and sp; screens open by `deepLink`, `intent` or `steps`; a WebView is measured in its own context; logcat of
  the app's process feeds `console-error`; text colours are sampled from the screenshot; `safety.mask` and
  `neverClick` apply as on the web.
- **The device:** finds the attached device or AVD (`--boot` starts it), installs `targets.android.app`, sets theme,
  font scale and rotation through adb, turns animations off and locks the accelerometer. Only the changed settings are
  saved and they are always restored, also after a failure; `cli.mjs restore android` restores what a killed run left.
- **Write protection (fail-closed):** `targets.android.writeProtection` names the project's WireMock or mitmproxy. A run
  checks that it answers (WireMock: a stub for writes) before it touches the device and refuses otherwise. ui-audit
  never installs it.
- **Rules:** `font-scale` at system font scale 2.0 on Android (including text that stays on one line but is cut off,
  found by comparing the screen at both scales), `orientation` (landscape), `contrast` (sampled native contrast),
  `jank` (`dumpsys gfxinfo` during a scroll), `text-truncated` (an estimate from the rendered text size) and `atf/*`
  (ATF checks redone on the element tree; the app is not changed). Rows cut by a scrolling list's edge are no longer
  reported as small targets.
- **Setup:** an `android` profile (an `AndroidManifest.xml`, React Native or Expo) and `cli.mjs doctor android`, which
  checks Appium, the UiAutomator2 driver, a JDK, the SDK, adb, the emulator and an AVD and prints each fix.
- **Config and results:** `targets.android`, `matrix.android` (device, theme, `fontScale`, `orientation`), screens
  with `deepLink`, `intent` or `steps`; `results.json` gains `platform` and `app`, and the Snapshot an optional
  `native` block and `jank`.

## 0.5.0

Content rules, plans and work items (U5 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No breaking
change: a 0.4 configuration, baseline, Snapshot and decisions file stay valid, and existing findings keep their ids and
fingerprints. Run `/ui-audit:setup --refresh` to update the engine.

- **Rules:**
  - `mixed-language` (warning, low confidence): a sentence of four or more words in another script, or with another
    language's function words, than `app.locale`. It uses no dictionary. Text marked with its own `lang`, code, and
    words without function words (proper names) are left out.
  - `pseudo-loc` (error): the driver lengthens every text node by 35% and accents it in the browser, measures again
    and puts the text back. Overflow, clipping or overlap that appears only with the longer text is reported. It runs
    once per layout (not again on the dark twin); `rules.override["pseudo-loc"]: "off"` skips the measurement.
  - `format` (warning): numbers with group and decimal separators, currency amounts (symbol side, cents), numeric
    dates (order and separator; ISO 8601 is fine everywhere) and 12-hour times, checked against the locale's
    conventions from Node's `Intl`.
  - `duplicate-content` (warning): an item repeated in a list of otherwise distinct items, or a long passage shown
    twice. Repeated labels such as "Add to cart" are not reported.
  - `color-only` (warning): marks of one component (status dots, SVG circles, symbol glyphs) that differ only by
    colour, with no word or shape that tells the states apart, and a field marked `aria-invalid` with no message
    linked or shown below it.
- **Snapshot** (schemaVersion stays "1", all optional): `cues` (small marks without text), `pseudoLoc` (the
  lengthened page, its elements keeping the real page's paths), `node.lang`, `node.code`, `node.described` and
  `states.invalid`.
- **`/ui-audit:plan`** (user-only): turns the "do" decisions into `docs/plans/ui-audit-<date>.md` with four phases
  (bug fixes, design foundation, screen by screen, closing check) and an evidence crop per finding. Each "do" finding
  becomes one work item in work-github's schema (type, context, acceptance criteria, out of scope, risks, test plan,
  compliance impact) with its evidence image and fingerprint. Items are GitHub issues (`gh issue create`, the
  `type:` and `status:needs-triage` labels) or local PBIs (work-github's `pbi.mjs new`, then `plan fill-pbi`). The
  skill shows the list and creates nothing before the user's yes. A finding whose fingerprint is already in an issue or
  a PBI gets no second item. Without work-github set up, the plan stops and says what is missing.
- **CLI:** `plan [--source github|pbi] [--existing <file>] [--evidence-url <url>] [--date YYYY-MM-DD]` and `plan
  fill-pbi <file> <fingerprint>`. They build the requests and never call GitHub. Screens in `safety.aiExcludeScreens`
  get no image in a work item.

## 0.4.0

The AI review, merging and the decision report (U4 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No
breaking change: a 0.3 configuration, baseline and Snapshot stay valid, and rule findings keep their ids and
fingerprints. Run `/ui-audit:setup --refresh` to update the engine.

- **`/ui-audit:review`** (user-only; `audit` follows it when the user asks for the AI review too): the bug eye
  (overflow, overlap, clipping, mobile breakage, contrast; no design advice; the only eye with `--gate-like`) and the
  design eye (hierarchy, language, liveliness, actions, consistency) run as read-only subagents. With `design`
  installed the design eye is `design:design-critic`, given ui-audit's output contract in its prompt. The model sees
  each screen's first screen and full page (as viewport-high sections) and a short summary from the Snapshot (screen,
  primary element, visible text), never the rule results. Screens in `safety.aiExcludeScreens` are never sent and
  masked elements stay painted over.
- **Agents:** `visual-reviewer` (the eyes) and `finding-verifier` (re-checks high-severity AI findings against the
  crop, the image and the measured elements there), both `Read, Glob, Grep`.
- **Engine (`cli.mjs review prepare | collect | merge`):** the cap on screens × combinations × eyes
  (`ai.maxScreenCombos`) stops with exit code 4 until the user agrees (`--allow`); answers are checked against the
  output contract and a finding without an evidence box is dropped; at most `ai.maxFindingsPerScreen` (default 8)
  per screen and eye, balanced across categories; findings are asked for in `output.report.locale`; the model, the
  agents and the verifier's tally are recorded in `results.json` `ai`. Every crop is cut in the browser with a canvas
  and checked against its screenshot pixel by pixel (a zero-dependency PNG reader in `core/png.mjs`).
- **Merge:** an AI finding whose box meets a rule finding's merges into it as `rule+ai` with higher confidence; the
  rule finding keeps its id and fingerprint. Other AI findings are marked unverified, have a warning gate and stay out
  of the baseline, so the CI gate and the diff are those of the rules alone.
- **`/ui-audit:report`** (user-only): asks once for a private Claude artifact or a static HTML file and records it in
  `output.report.type` (`report --type … --remember`). The report has filters (class, severity, screen, decision),
  evidence crops, do / later / won't with a reason and a note, screen scores and a gallery of first screens. HTML: one
  self-contained file; `decisions import` writes `ui-audit/decisions.json`. Artifact: decisions are documents in the
  artifact's `db` data, read back with the artifact tools and imported the same way (into a git-ignored copy); screens
  kept from the AI get no images there. Sharing stays the user's step.
- **Config:** `ai.maxFindingsPerScreen`, `output.report.artifact`, `output.decisions`.

## 0.3.0

Mobile web and keyboard (U3 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No breaking change: a 0.2
configuration, baseline and Snapshot stay valid (Chromium combinations keep their ids; schemaVersion stays "1"). Run
`/ui-audit:setup --refresh` to update the engine and the gate workflow.

- **Engines:** `matrix.web[].engine` audits desktop web in Chromium, WebKit and Firefox. Each resolves from the
  project's Playwright as Chromium does; a missing browser stops the run with `npx playwright install <browser>`.
  `cli.mjs browsers` prints what the matrix needs, and the gate workflow installs exactly that.
- **Mobile web:** `matrix["mobile-web"]` entries (`device`, `engine`, `theme`, optional `safeArea` and `keyboard`) open
  `targets.web` in an emulated phone with Playwright's device descriptors (viewport, device pixel ratio, `isMobile`,
  `hasTouch`, user agent) on WebKit or Chromium. One defect in several engines is one finding (the combination class
  leaves the engine out). The mutation shield, replay, masking and the safety rules hold on every engine: the browser
  fixtures check that no write reaches the server, and they check recording, replay and masking on Chromium, WebKit
  and Firefox.
- **Snapshot (backward compatible):** `pinned` (fixed and sticky bars), `page` (`viewport-fit`, `interactive-widget`),
  `viewport.safeArea`, `keyboard` (the on-screen keyboard model), `perf.cls`, node `pinned`, `hoverOnly` and
  `style.backdrop`. A driver's new optional `probe()` adds what changes the page after the screenshot and the a11y
  engine: `counterpart` (a dark combination's light twin), `fontScale` (the page at 200% zoom) and `focus` (a Tab walk
  of up to 40 steps, plus Escape when a dialog is open). Rules stay pure functions over the Snapshot.
- **Rules:** `safe-area`, `keyboard-cover`, `sticky-stack`, `page-length`, `target-spacing`, `focus-visible`,
  `focus-order`, `focus-trap`, `hover-only`, `font-scale` (web, 200% zoom), `dark-parity` and `layout-shift`
  (CLS > 0.1). Each has bad and good Snapshot and HTML fixtures.
- **What emulation shows (Playwright 1.65.2):** only Chromium accepts `env(safe-area-inset-*)` values (DevTools
  protocol `Emulation.setSafeAreaInsetsOverride`), so `safe-area` is judged there with the device's insets
  (confidence 0.7). No engine opens an on-screen keyboard, so `keyboard-cover` is geometry: 0.7 when the page asks the
  keyboard to overlay it, 0.3 for an iOS Safari fixed bar. WebKit moves Tab only between form fields, as Safari does by
  default, so the focus rules run on Chromium and Firefox. Only Chromium reports layout shifts.
- **Acceptance:** an iOS-Safari-only bug is found on WebKit and not on Chromium. Its fixture renders the primary action
  from `requestIdleCallback`, which Safari lacks. On WebKit the page throws, which gives a `console-error` finding, and
  the action never appears, which gives a `first-screen` finding.

## 0.2.0

Fixtures, privacy and the CI gate (U2 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md)). No breaking
change: a 0.1 configuration stays valid; run `/ui-audit:setup --refresh` to update the engine and add the gate
workflow.

- `cli.mjs record` opens every screen of the live app with Playwright's HAR capture, keeps the requests that match
  `data.replayUrls`, anonymizes them and writes `ui-audit/fixtures/app.har`. Anonymization keeps only an allow-list of
  headers (`Authorization`, `Cookie`, `Set-Cookie` and the rest are dropped), empties cookies, and replaces names,
  emails, ids and other personal fields with fixed fakes of the same length, the same in bodies and URLs
  (`data.anonymize.fakeKeys` and `dropKeys` add fields). A secret scan (JWT, Bearer and Basic credentials, connection
  strings, private keys, AWS, GitHub, GitLab, Slack, Stripe, Google, Anthropic, OpenAI, npm and SendGrid tokens) stops
  the recording. The raw capture lives in a temporary directory outside the project and is deleted after success and
  after every failure. Each guard fails closed.
- `run --replay` answers `data.replayUrls` from the fixture. Nothing matching them reaches the network: a request the
  fixture lacks is an audit error that says "refresh the fixture", and a write is blocked as it is live. A fixture that
  `record` did not write, or that holds a secret, is refused.
- Read-only POSTs: `safety.readOnlyPosts` lists search and GraphQL endpoints that only read. Their POSTs pass the
  shield unless the body is a GraphQL mutation or subscription or cannot be checked (a persisted query); a catch-all
  glob is refused. In replay they are answered from the fixture.
- Edge cases in replay (`--edge` or `matrix.edgeCases`): `long-text`, `long-id`, `empty-list`, `long-list`,
  `big-numbers`, `api-error` and `slow`, or scoped cases from `data.edgeCases`. Each adds one combination per size, so
  its findings keep their own identity; a detail request built from a mutated id still finds its recorded answer.
- Sign-in: `cli.mjs login` opens a visible browser for a person to sign in once and keeps the session as a storage
  state (`targets.web.auth.mode: "storage-state"`) or a persistent profile (`"profile"`). A session path that git would
  commit is refused.
- `safety.mask` now also hides a masked element's text (and a parent's copy of it) in the Snapshot, with bullets of the
  same length; a browser check confirms the pixels are painted over. `safety.aiExcludeScreens` marks screens the AI
  pass must not see (in each Snapshot and in `results.json`); an unknown screen key is a config error.
- Suppressions in `ui-audit/suppressions.json`, each with a reason, an owner and an expiry date, by fingerprint or by
  rule (with a screen and an element path). An active one keeps the finding out of the gate and the baseline; an
  expired one is a new finding again. An invalid entry is a config error.
- The CI gate: setup installs `.github/workflows/ui-audit-gate.yml` as a managed workflow (pinned actions). It runs
  `run --replay --start` (`targets.web.build` and `targets.web.start` build and serve the app), fails on a new error
  finding or an audit error, writes the diff to the job summary with `--summary`, and uploads `ui-audit/out/`. It skips
  itself until the project has a fixture and a start command.

## 0.1.0

First release, experimental (U1 of [the ui-audit plan](../../docs/plans/2026-12-ui-audit.md),
[ADR-0028](../../docs/adr/0028-ui-audit-plugin.md)).

- `/ui-audit:setup` (user-only) applies `stack.json` with the shared setup code: the engine as managed files in
  `.github/scripts/ui-audit/` (ADR-0008, `--refresh`), a `ui-audit/config.json` draft, `ui-audit/.gitignore` for the
  output and sign-in sessions, the path-scoped `ui-audit.md` rule, and notes that ask before adding Playwright and
  `@axe-core/playwright`.
- The engine, zero dependencies of its own: a configuration loader with `${ENV}` interpolation and a JSON Schema; the
  Snapshot and Finding contracts; the `web` driver on Chromium (the project's Playwright, resolved from the project
  root; settling on network idle, fonts, skeletons and a stable scroll position at the top; reduced motion; frozen
  time with `page.clock`); stable element paths (test id, then role and name, then structure).
- The mutation shield, fail closed: every request other than GET and HEAD is aborted and reported as blocked by the
  auditor, WebSockets are closed, service workers are blocked, only `safety.allowHosts` may be opened and a
  production-looking host is refused even when listed, and a control matching `neverClick` (or a built-in list) is
  never clicked, nor one whose label cannot be read.
- Rules: `offscreen-x`, `page-overflow-x`, `text-spill`, `text-overlap`, `covered`, `ancestor-clip`, `text-clipped`,
  `squeezed`, `first-screen`, `small-target`, `small-text`, `sr-text`, axe-core (WCAG 2.0, 2.1 and 2.2 A and AA),
  `raw-key` and `console-error`, plus a design-system inventory per screen. With a dialog open only the dialog is
  measured, and an intentional line clamp is not clipped text.
- Findings with fingerprints (rule, screen, stable path, combination class), short ids, clusters per component, a
  baseline and a diff (new, open, resolved), `results.json` and `findings.md`. The CLI (`init`, `run`, `diff`,
  `baseline update`, `readiness`) exits 1 when a new error finding fails the gate.
- Skill `audit` (model-invocable) runs the engine and reports with evidence.
