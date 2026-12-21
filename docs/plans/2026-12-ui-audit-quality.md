# Plan: ui-audit quality, more measured rules and near-zero false alarms

- **Status:** Proposed. Nothing started.
- **Date:** 2026-12-21
- **Audience:** a Claude Code session that implements one phase of this plan in this repository
- **Scope:** six phases (Q1–Q6) on the experimental `ui-audit` plugin after U8 (0.8.0), each in its own pull request,
  before the owner's trial (U9 of [the ui-audit plan](2026-12-ui-audit.md)), so that the trial measures the final rule set
- **Decision record:** [ADR-0028](../adr/0028-ui-audit-plugin.md) (unchanged: deterministic rules first, AI second)

## 0. How to use this plan

1. Read `CLAUDE.md`, ADR-0028, [the ui-audit plan](2026-12-ui-audit.md) §3 (Snapshot, Finding), §4 (rule catalogue)
   and §9 (what each phase found), and the rule registry `rules/index.mjs` in the engine templates.
2. Work one phase per PR, in order. Branch from an up-to-date `main` (`feat/ui-audit-<area>`), Conventional Commits,
   `npm run check` green and `browser-fixtures.mjs` green on Chromium, WebKit and Firefox before every push.
3. Every new rule follows §2. A rule that cannot meet §2 is not shipped; record why in §8.
4. After a PR merges, tick it in §9 and record what the phase found in §8.

## 1. Why

ui-audit has 47 built-in rules plus the axe, ATF and XCUI engines. Two things limit it:

- **Measurable things are left to the AI.** The Snapshot already collects failed requests, images, fonts and loading
  markers that no rule reads, and the design eye judges heading structure, alignment, spacing rhythm, type scale,
  label consistency and empty states, which are measurable. Every measured rule is free, repeatable and can gate CI;
  an AI finding costs tokens on every run and needs a verifier.
- **A false alarm costs more than a missed one.** A gate that fails on a non-defect is turned off. Today a finding of
  any confidence fails the gate when its rule is an `error` (a `keyboard-cover` estimate at 0.2 included), and no
  corpus of correct real-world pages proves the rules stay silent where they should.

The owner's goal (2026-12-21): more and better deterministic rules, with false alarms as close to zero as possible.

## 2. Precision policy (every rule, new and old)

1. **A clean corpus proves silence.** `fixtures/clean/` holds correct pages built from common real-world patterns
   (§4 Q1). Every rule, on every engine and combination it runs on, reports nothing there. A new rule ships with the
   legitimate patterns it could confuse added to the corpus, not only its own good fixture.
2. **Measure, do not guess.** A rule reports a defect only from a measurement that has no common legitimate
   explanation. Where one exists, the rule detects and exempts it (and the exemption is a clean or good fixture).
3. **Confidence is honest and the gate respects it.** A heuristic sets `confidence` below 1. The gate fails only on
   findings at or above `gate.minConfidence` (default 0.8); lower ones are reported as "to confirm" and never fail CI.
4. **New rules start as `warning`** unless they test a normative WCAG criterion with an unambiguous measurement.
   A rule is promoted to `error` only after the trial (U9) shows no false positive.
5. **Thresholds are config.** Every number a rule compares against is in its `defaults`, overridable per platform.
6. **Measured precision.** `cli.mjs rules stats` counts "won't: false positive" decisions per rule from
   `ui-audit/decisions.json`; the report shows it, and U9 uses it to demote a noisy rule.

## 3. What exists and what is unused (2026-12-21, main at f692287)

- Unused Snapshot data: `network` (4xx, 5xx and failed requests are recorded; only `console-error` reads it, to
  ignore shield-caused errors), `loadingSample` (busy markers before settling), the inventory (font sizes, weights,
  colours, radii and spacings per screen, reported but never compared with a limit), and `states` on nodes
  (`invalid`, `described`).
- Dropped engine output: axe's `incomplete` results (contrast it could not decide, mostly text over images or
  gradients) are not requested; only `violations` are.
- The AI design eye's checklist (agents/visual-reviewer.md): hierarchy, repetition, meaning and language, empty states,
  placement of actions, consistency. Q3 measures the measurable parts.

## 4. Phases

### Q1: precision first (ui-audit 0.9.0)

- **Clean corpus** `fixtures/clean/*.html`, run by `browser-fixtures.mjs` on desktop (Chromium, WebKit, Firefox),
  dark, and an emulated iPhone (Chromium, WebKit), asserting zero findings from every rule. Patterns, at least: a
  carousel inside `overflow:hidden` with off-screen slides, a marquee, a sticky header and footer, a closed off-canvas
  drawer, a closed and an open `<dialog>`, `details`/`summary`, skip links and other sr-only text, icon buttons with
  `aria-label`, an icon font, a truncated table cell with `title`, a line-clamped card text, a horizontally scrolling
  chip row, a CSS grid of cards, a long hyphenated compound word, emoji, a cookie banner, a form with labels and help
  text, a dark-theme page, a right-to-left page, a responsive image with `srcset`, a lazy image below the fold.
- Every false positive the corpus finds is fixed in its rule, with the pattern kept.
- `gate.minConfidence` (default 0.8, schema and config) and "to confirm" in the report and SARIF level `note`.
- `cli.mjs rules stats` from decisions (§2.6); the decision report shows per-rule false-positive counts.

### Q2: measure what is already collected (0.10.0)

| Rule | Measures | Exemptions (each a good or clean fixture) | Gate |
| --- | --- | --- | --- |
| `failed-request` | a read request of the screen answered 4xx/5xx or failed, so the screen shows partial data | shield-blocked writes, aborted navigations, analytics/beacon hosts (`rules.failedRequest.ignore`), 401 before login | error |
| `broken-image` | a visible `<img>` that completed with no pixels (`naturalWidth` 0), or a CSS background image that failed | `loading=lazy` not yet in view, `alt=""` spacer of 1 px, images inside a closed element | error |
| `image-distortion` | the rendered aspect ratio differs from the natural one by over 5% with `object-fit: fill` | `object-fit` cover/contain/scale-down, SVG without intrinsic ratio, images under 16 px | warning |
| `image-blurry` | the natural size is under 75% of rendered size × dpr | SVG, `srcset` still resolving, decorative blur (`filter: blur`), images under 48 px | warning |
| `missing-font` | a `@font-face` family the page uses has `status: "error"` in `document.fonts`, so text falls back | `font-display: optional`, system font stacks, icon fonts already caught by `sr-text` | warning |
| `stuck-loading` | a busy marker (spinner, skeleton, `aria-busy`, `role=progressbar` without a value) is still visible after the screen settled | determinate progress bars, `prefers-reduced-motion` static indicators that have text | error |
| `placeholder-text` | lorem ipsum, `TODO`, `FIXME`, `TBD`, `asdf`, `xxx`, `Placeholder`, `Sample text` as visible text | `code`/`pre`, `<input placeholder>` (an attribute, not text), the `rules.placeholderText.allow` list | error |
| `input-zoom` | mobile-web: an input, select or textarea with a computed font size under 16 px, which iOS Safari zooms on focus | `user-scalable=no` is axe's finding, not this one; readonly and hidden inputs | warning |
| `input-purpose` | a field whose name, id, label or autocomplete says email, phone, one-time code, postal code or URL has the wrong `type`/`inputmode`, or no `autocomplete` for personal data (WCAG 1.3.5) | search fields, fields with `autocomplete="off"` on purpose (`rules.inputPurpose.allow`) | warning |
| `button-wrap` | a button or tab label that wraps to more than one line | multi-line buttons by design (`white-space: normal` with an explicit `min-height` over two lines), cards that are links | warning |

### Q3: measure the design eye (0.11.0)

All `warning`, confidence at most 0.8, so none fails the gate by default.

| Rule | Measures | Exemptions |
| --- | --- | --- |
| `heading-structure` | no `h1` (or `role=heading level 1`), more than one visible `h1`, a skipped level, or a lower-level heading rendered larger than a higher one in the same region | headings inside `article` cards in a feed, `dialog` headings, sr-only headings |
| `near-alignment` | siblings in one column or row whose start edges differ by 1–3 px (an intended offset is larger) | inline content, centred items, icons optically adjusted (under 2 px with an SVG child) |
| `spacing-rhythm` | gaps between siblings in a stack that are near-equal but different (15 and 16 px), or off the configured grid (`rules.spacingRhythm.grid`, default off) | wrapped flex rows, text baselines |
| `type-scale` | more distinct font sizes, weights, text colours or radii on one screen than the limit (defaults 8, 4, 8, 5), from the inventory | code blocks, user content regions (`rules.typeScale.ignore` selectors) |
| `primary-action-count` | more than one visually primary action (filled, accent background, the largest button) in the first screen | a dialog's own primary action, tabs, segmented controls |
| `case-consistency` | button and tab labels on one screen mixing Title Case, sentence case and ALL CAPS (two or more of each style) | single words, brand names (`rules.caseConsistency.allow`), CSS `text-transform` applied uniformly |
| `generic-link-text` | a link or button named only "click here", "more", "read more", "here", "buraya tıklayın", "daha fazla", "devamı" (per-locale list) with no accessible description | links with `aria-label` or `aria-describedby` that add the target |
| `empty-state` | a list, table or grid region that renders no items and no text, while the screen's API answered | screens marked `empty: true` in config, loading states (`stuck-loading` owns them) |
| `caps-length` | an ALL-CAPS run of over 30 characters in body text | headings under 4 words, abbreviations, `text-transform` on labels under 20 characters |

### Q4: interaction and accessibility depth (0.12.0)

- `reduced-motion`: with `prefers-reduced-motion: reduce` emulated, animations or transitions longer than 200 ms still
  run (`document.getAnimations()`), on every engine. This closes the wrap-up plan's W5 motion part.
- **Contrast over images:** axe `incomplete` `color-contrast` results are requested; the driver samples the
  screenshot pixels under each text box (as native contrast does) and reports the worst-case ratio. Confidence 0.7.
- **axe best practices** as an opt-in tag set (`rules.axe.bestPractice: true`), reported as `warning` under `axe/…`:
  `heading-order`, `landmark-*`, `region`, `page-has-heading-one`, `empty-heading`, `identical-links-same-purpose`.
- `form-error`: a field with `aria-invalid="true"` and no linked message (`aria-describedby`/`aria-errormessage`)
  or no visible text near it (WCAG 3.3.1).
- `nested-scroll`: on mobile, a scroll container inside a scroll container on the same axis.

### Q5: findings that explain themselves, and cheaper AI (0.13.0)

- **Likely cause** on every layout finding, from computed styles the Snapshot already has: `text-spill` with
  `white-space: nowrap` and a fixed width; `offscreen-x` with a width over the viewport or a negative margin;
  `covered` with the covering element's position and z-index; `ancestor-clip` with the clipping container's
  `overflow` and height. The plan step (`/ui-audit:plan`) uses it, so fewer findings need the AI to explain them.
- **Review only what changed:** `review prepare --changed` skips screens and combinations with no `visual-diff`
  region and no new finding since the last reviewed run.
- `cli.mjs rules list` and `cli.mjs rules explain <id>` from rule metadata; the README's rule table is generated and
  `npm run validate` fails on drift.

### Q6: native parity (0.14.0)

- `rtl`, `component-drift` and `off-token` on Android and iOS (React Native tokens from the design plugin).
- Q2 and Q3 rules that read only the Snapshot run on native where the tree has the data (`placeholder-text`,
  `button-wrap`, `case-consistency`, `generic-link-text`, `type-scale`, `heading-structure` from accessibility
  traits); the rest stay web-only, said in the README.

## 5. Not in scope

- Spelling and grammar (needs a dictionary per locale; the AI design eye keeps it).
- Clicking every control to find dead buttons (the mutation shield and `neverClick` make it unsafe by default).
- Promoting any new rule to `error` before the trial.

## 6. Versions

One minor version per phase: 0.9.0 … 0.14.0. No breaking change: a 0.8 configuration and Snapshot stay valid; new
Snapshot fields are optional and the rules that need them stay silent without them.

## 7. Risks

- A new rule adds noise in real apps: §2 (clean corpus, `warning`, confidence, `gate.minConfidence`) and `rules stats`.
- Browser time: the fixture workflow took 11:25 of its 20 minutes on #73. Q1 adds pages to one shared browser per
  engine; if the job passes 16 minutes, split it per engine.

## 8. Findings

### Q1 (2026-12-21)

- **The corpus paid off at once.** Six correct pages (a marketing page, a dashboard, a checkout form, a long article,
  an open dialog, a right-to-left page) gave findings from 15 rules on the first run; every one traced to a pattern a
  real app uses. Two findings were real bugs in the corpus itself and stayed: a `1fr` grid track that a long `<pre>`
  widened (`minmax(0, 1fr)` fixes it; `offscreen-x`, `page-overflow-x` and `font-scale` were right) and a scrolling
  `<pre>` with no keyboard access (`axe/scrollable-region-focusable`, and `sr-text` once it was focusable without a
  role).
- **The false positives fell into five kinds:**
  - geometry without the clip: rules read an element's box where a container hides it (carousel slides, marquees);
  - geometry without scrolling: a fixed bar over content at scroll 0 that the page scrolls out from under;
  - WCAG not applied as written: 2.5.8's label and spacing exceptions;
  - identity too coarse: `component-drift` grouping every `<button>` together, `duplicate-content` counting aria-hidden
    loop copies;
  - probe artefacts: an autofocused control's "resting" look taken while focused, a natively right-to-left page turned
    right to left again, Firefox keeping a closed `<details>`'s old geometry after a resize.
- **`page-length` is a judgement rule.** Four screens on mobile flagged an ordinary landing page; the default is now 10.
  Q3 keeps design-judgement rules at `warning` and confidence at most 0.8 for this reason.
- **Kept bugs:** each exemption has a good fixture, and the exemptions that could hide a real defect have a bad one
  next to them (a bar over the end of a page that cannot scroll further, for `covered` and `text-overlap`; a component
  with the same class names drawn differently, for `component-drift`).
- **The gate's confidence floor** affects estimates only, for example `keyboard-cover` on WebKit (0.2) and under an
  overlay (0.7), `safe-area` without real insets (0.5), iOS `small-text` estimated from height (0.5), native contrast
  sampled from a screenshot (0.3 to 0.6) and a minor `orientation` break (0.5): they no longer fail CI and are listed as
  "to confirm". Measurements (confidence 1, or 0.8 and up) gate as before.

### Q2 (2026-12-21)

- **The ten rules stayed silent on the corpus on the first run.** Precision came from writing each exemption next to
  the rule, before the browser run: a 401 is a session probe, a cancelled request is the page's choice, a request the
  auditor stopped is the audit's doing, a `local()`-only face fails by design on a machine without the font, a 2× file
  on a 3× phone is sharp enough, a loader below the first screen waits to be scrolled to.
- **A new clean page found two old false positives.** The shop page (`fixtures/clean/media.html`) made
  `duplicate-content` report "Add to cart" under each card and `off-token` report Firefox's own progress-bar grey. Both
  are common in real apps and are now left out.
- **Overlap with an old rule.** `raw-key` already reported `undefined`, `null` and `NaN`, but anywhere in the text and
  in code too, so "the behaviour is undefined" failed the gate. Its value patterns are now the narrow ones written for
  `placeholder-text`, which keeps only filler copy.
- **A config bug:** `rules.override` objects naming thresholds were ignored (only numbers and per-platform numbers
  worked). Found while writing `failed-request`'s `ignore`; fixed and tested.
- **Not done:** CSS background images are judged only by their request (`broken-image`, to confirm), not by what is
  drawn; `missing-font` cannot see a font that downloads but fails to decode. Both are left out for precision.

### Q3 (2026-12-21)

- **Narrower than the plan's table, for precision.** Each rule measures a slip, not a style choice:
  - `heading-structure` reports a missing `h1` and skipped levels, not "more than one h1" (HTML allows it) or a
    lower heading drawn larger (footer headings are small on purpose).
  - `primary-action-count` reports two buttons filled alike in one row, not two primary actions on one screen (a
    header's "Sign up" and a hero's "Get started" are a common, correct pair).
  - `case-consistency` compares labels of one component kind only, and a single capitalised word after the first
    ("Sign in with Google") does not make a label Title Case.
  - `type-scale` counts sizes, weights and colours (limits 10, 4 and 10) but not radii.
  - `empty-state` was dropped (see the changelog).
- **The browser run found one real bug the unit fixtures hid.** A node's `backdrop` starts with its own background, so
  `primary-action-count` compared each button with itself and never fired in a browser. The JSON fixtures had been
  written with the value the rule expected, not the one the collector records; they now match the collector. Lesson,
  kept for Q4 on: every new rule's bad HTML fixture runs in a browser before its PR, not only in CI.
- **The clean corpus stayed silent** on all eight rules in every engine and theme.

### Q4 (2026-12-21)

- **Running every new bad fixture in a browser before the PR (the Q3 lesson) caught two bugs** that unit fixtures
  could not see:
  - `text-over-image` read the text colour after hiding the text: computed style is live, so it read "transparent"
    and measured nothing.
  - `reduced-motion` sized a spinner by its drawn box, which grows from 38 to 52 px as it rotates, past the size
    exemption. It now uses the layout size.
- **The best-practice option found real gaps in the corpus, not false positives.** With `rules.axeBestPractice`, two
  clean pages lacked landmarks: an article page had no `<main>`, and an admin bar was a `<div>`. The pages were fixed;
  the corpus now runs with the option on as well.
- **Measuring without guessing:** `text-over-image` takes its background from pixels with the text hidden, so glyph
  edges and anti-aliasing never count. It stays "to confirm" because a background can move (a slideshow, a video).
- **`form-error` was dropped** as a duplicate of `color-only`.
- **CI found what two local runs did not: `reduced-motion` was not deterministic.** A sliding element was measured
  where it was drawn at that moment. A finite animation was caught only if it was still running. The probe now keeps
  endless animations only and takes their layout box without the transform. The browser job also passed its
  20-minute limit, so it now runs as three parallel jobs. The determinism check then named a second, older case: `stuck-loading`
  (Q2) measured a rotating spinner at the angle of the moment. Both probes now share a steady layout box.

### Q5 (2026-12-21)

- **Causes come from the Snapshot alone.** No new collection was needed; computed style, metrics, `centerHit`,
  `pinned` and `clippedBy` were enough for ten layout rules. In browsers the bad fixtures read, for example, "white-space:
  nowrap keeps the text on one line in a 140 px wide box". When the clipping container is not in the Snapshot (a
  generic box without text), the cause says only that it clips.
- **`--changed` is narrower than planned:** it uses the visual comparison only, not "no new finding". A new finding
  on an unchanged screen is already a rule result, and the AI review never sees rule results.
- **The README table is tested, not generated.** It already matched the registry. Generating it would have lost the
  hand-written "Measures" column, so a test now fails when a rule has no row, a row has no rule, or a gate differs.

### Q6 (2026-12-21)

- **Most of the planned parity would have broken the precision goal, so it was not added.** The native trees give
  role, name, text, bounds and, on Android, a font size. They give no colours, CSS, network log, heading level or
  line count. On Android the text comes before `textAllCaps` is applied.
  - `case-consistency` and `caps-length` would judge text the user never sees.
  - `button-wrap` has no line count.
  - `type-scale` has sizes only, on one platform.
  - `heading-structure` has no levels.
  - `off-token` and `component-drift` would need colours sampled from the screenshot per element. That is a new
    collector, and only a device trial can prove it.
- **`generic-link-text` was opened to native.** It needs only role and name.
- **A native clean corpus now guards every native rule:** the real Android Settings tree gives zero findings.
  `placeholder-text` was already native.
- **`rtl` on native was deferred to after the device trial (U9).** It needs a device-wide RTL setting and an app
  restart, which cannot be verified without a device.

## 9. Status

- [x] Q1 precision first (0.9.0, #76)
- [x] Q2 measure what is already collected (0.10.0, #77)
- [x] Q3 measure the design eye (0.11.0, #78)
- [x] Q4 interaction and accessibility depth (0.12.0, #80)
- [x] Q5 findings that explain themselves, and cheaper AI (0.13.0)
- [x] Q6 native parity (0.14.0)
