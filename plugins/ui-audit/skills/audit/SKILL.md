---
name: audit
description: Audit a whole web app's UI and UX with evidence - every configured screen and theme measured by deterministic rules (overflow, overlap, clipped or squeezed text, covered or small targets, small text, axe WCAG 2.2, raw translation keys, mixed languages, formats, duplicates, colour-only cues, pseudo-localized overflow, console errors), with stable finding ids diffed against a baseline. Use when the user asks what is wrong with the app's UI, for a full UI, UX or accessibility audit, what changed since the last audit, or a summary of a finished audit (`ui-audit/out`). Not for checking a page just changed (design:ui-verify).
---

# Audit the UI

The auditor is read-only: it blocks every write the app tries, opens only local, preview and staging hosts, and never
clicks a control on the `neverClick` list. It finds; the user decides.

**The audit has already run and the user wants its result?** Go to section 4.

## 1. Check that it is set up

`.github/scripts/ui-audit/cli.mjs` and `ui-audit/config.json` must exist. If not, tell the user to run
`/ui-audit:setup` and stop. If the user only wants one page checked after a change, that is `design:ui-verify`, not this.

## 2. Make sure the app runs

The audit needs the app running at `targets.web.baseUrl` (or `UI_AUDIT_BASE_URL`). If it is not running, ask the user
whether to start the project's dev or preview server (in the background), or to point `UI_AUDIT_BASE_URL` at a running
local or staging build. Never point it at production; the engine refuses production-looking hosts anyway.

If `ui-audit/fixtures/app.har` exists, prefer `--replay`: the API answers come from the anonymized recording, so the
run is repeatable and matches the CI gate. If screens need a signed-in user and there is no session in
`ui-audit/auth/`, ask the user to run `node .github/scripts/ui-audit/cli.mjs login` themselves (a person signs in;
never type credentials for them).

## 3. Run

```bash
node .github/scripts/ui-audit/cli.mjs run            # all screens, live data
node .github/scripts/ui-audit/cli.mjs run --screens home,cart
node .github/scripts/ui-audit/cli.mjs run --replay   # API answers from the recorded fixture
node .github/scripts/ui-audit/cli.mjs run --replay --edge long-text,empty-list,api-error
node .github/scripts/ui-audit/cli.mjs run --platform android   # Android app on an emulator or device (live only)
node .github/scripts/ui-audit/cli.mjs run --platform ios       # iOS app on a simulator (live only, macOS)
```

An Android or iOS run needs `targets.android` or `targets.ios`, a running Appium and a device or simulator (`--boot`
starts it); so does a web run whose `matrix["mobile-web"]` uses `ios-simulator` or `android-emulator`. If
`cli.mjs doctor android` or `doctor ios` reports something missing, tell the user what and ask before installing it. Exit 2 with
"write protection" means the project's WireMock or mitmproxy is not reachable: ask the user to start it; never
remove `writeProtection` to get past it.

Exit codes: 0 pass, 1 a new finding whose rule is an error, 2 an audit or config error, 3 the shield refused a host
or a control. Exit 1 is a result, not a failure of the tool. On exit 2 or 3 read the message, fix the configuration
(a missing variable, a screen that does not load, a `state.click` on a `neverClick` control, a step whose `waitFor` did
not appear) and run again. When the message names a blocked write that a wizard waits for, propose an `answers` entry
for that endpoint, shaped like the API's real answer. "Refresh
the fixture" means the app asks for data the recording lacks: offer to run `cli.mjs record` against a running local or
staging build, then show the user the fixture diff before it is committed.

## 4. Read the results

Read `ui-audit/out/findings.md`, then `ui-audit/out/results.json` for detail. For every high-severity new finding,
look at its evidence: open the screenshot named in `evidence.image` (the Read tool shows images) and check the box in
`evidence.box`. Say so when a finding looks like a false positive; do not hide it.

## 5. Report

Report, briefly:
- the gate (pass or fail) and the counts: new, open, resolved;
- the new findings, most severe first, with their short id (B1, A2), screen, element and the measured values;
- clusters: one component that causes several findings, so one fix closes them;
- requests blocked by the auditor (a screen that needs a write to render may look broken for that reason; a search or
  GraphQL query endpoint belongs in `safety.readOnlyPosts`) and audit errors;
- suppressed findings and expired suppressions (an expired one is new again);
- content findings: `mixed-language` is a low-confidence heuristic (script and frequent words), so read the text
  before calling it a bug; `pseudo-loc` is an overflow that appears once every text is 35% longer, which translations
  will cause even if today's text fits;
- findings marked "to confirm" (`summary.toConfirm`): error findings measured below `gate.minConfidence`, which do not
  fail the gate; check them before calling them bugs;
- the engines and devices that ran (`results.json` `engines.browsers`, the combination ids), and confidence below 1:
  `safe-area` and `keyboard-cover` are estimates under emulation (no on-screen keyboard; safe-area insets only on
  Chromium), so say they need a check on a simulator or device;
- Android findings with low confidence: `jank` on an emulator (its renderer drops frames that a phone would not),
  `text-truncated` (an estimate from the text size) and `atf/*` (Accessibility Test Framework checks redone on the
  element tree); say they need a look at the screenshot or a real device;
- design and quality findings (all warnings): `off-token` names a value outside the design tokens (the page's CSS
  variables and the token files), `component-drift` a control that differs from its kind on other screens,
  `visual-diff` a change against the baseline image (look at the diff image in `evidence.image` before calling it a
  regression), `states/*` hover, focus, disabled, empty, error and loading states, `long-task` and
  `slow-first-content` timings (a throttled Chromium reload for LCP);
- custom rules: findings of the project's own rules (`<namespace>/<name>`, from `rules.custom`) count like built-in
  ones; an audit error of kind `rule` or `custom-rule` is a team rule that threw or whose fixtures failed: say so, and
  suggest `cli.mjs rules test`;
- what was not covered: the run's engines and platforms (desktop web in Chromium, WebKit and Firefox, mobile web
  emulated or in a real Safari or Chrome, Android and iOS apps through Appium); the visual AI review runs only on
  request (below).

If `results.json` has an `ai` section, an AI review was merged: `rule+ai` findings were seen by both a rule and the
AI; `ai` findings are unverified suggestions and never fail the gate.

## 6. The AI review and the decision report, on request

When the user asks for the AI review as well (a design review, "look at the screens too"), read `SKILL.md` in the
`review` skill directory next to this skill's directory and follow it; it runs read-only subagents and asks before
going over the cap. For do / later / won't decisions, tell the user to run `/ui-audit:report`; to turn the "do"
decisions into a phased plan and work items, `/ui-audit:plan`.

## 7. The baseline

`node .github/scripts/ui-audit/cli.mjs baseline update` accepts the last run's findings, so later runs report only what
changed. Run it only when the user says the current findings are accepted. Never edit `ui-audit/baseline.json` by hand.
`baseline update --images` also keeps the run's screenshots as the baseline images of visual regression; only with the
user's word, as for the findings. The first baseline is kept as the first audit: `cli.mjs compare` sets the last run
against it (finding counts, page height, the primary element, the inventory), and `cli.mjs sarif` writes the findings as
SARIF 2.1.0 for code scanning when the user asks for it.
`node .github/scripts/ui-audit/cli.mjs diff` prints new and resolved findings of the last run. To silence one finding
on purpose, add it to `ui-audit/suppressions.json` with a reason, an owner and an expiry date the user gives; never
suppress without them.
