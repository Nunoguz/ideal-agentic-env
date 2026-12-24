# ADR-0028: A ui-audit plugin that finds UI and UX defects with evidence

- **Status:** Accepted (plan written; implementation starts with U1 of [the ui-audit plan](../plans/2026-12-ui-audit.md))
- **Date:** 2026-12-15
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0008](0008-managed-files-and-refresh.md),
  [ADR-0012](0012-v1-versioning-promise.md), [ADR-0014](0014-engines-and-dependencies.md),
  [ADR-0015](0015-plugin-evals.md), [ADR-0017](0017-stack-mobile-e2e-and-releases.md),
  [ADR-0025](0025-creative-plugin.md)

## Context

`design:ui-verify` checks the screens a change touched: screenshots at two widths and two schemes, an axe scan,
horizontal overflow and a Tab check, then a critique by `design-critic`. It answers "is this change fine?". Nothing in
the marketplace answers "what is wrong with this application?": walking every screen and state of a web, mobile web or
native app, measuring layout, touch, type, colour, content and accessibility defects, attaching evidence to each, giving
each a stable identity across runs, and letting a team decide per finding whether to do it, do it later or not at all.

The owner wrote a design document for such an auditor. Its principles: read-only; deterministic measurement first and
AI only for what cannot be measured; no finding without evidence; report only what changed since the baseline; two
independent eyes (rules and a visual AI pass, cross-checked afterwards); an app-independent core with app knowledge in
configuration; safe defaults (writes blocked, production hosts refused, images local, AI use opt-in).

## Decision

1. **A new `ui-audit` plugin that depends only on `core`.** It must work in apps that never adopted `design`. When
   `design` is installed it uses `DESIGN.md`, the token files (`design.tokenFiles`) and the `design:design-critic` agent
   for the design eye. `design:ui-verify` stays the quick per-change check; `ui-audit` is the whole-app audit. Evals
   prove the routing boundary in both directions. Experimental 0.x until the owner's trials (ADR-0012).
2. **The engine lives in the plugin, with zero dependencies.** Plain ES modules with JSDoc types, no build step, like
   every script in this repository. Playwright and `@axe-core/playwright` are the project's devDependencies, resolved
   from the project root and added only after the user agrees (14-day cooldown). There is no separate npm package and
   no publishing pipeline.
3. **The engine reaches CI as managed files.** An installed plugin lives outside the project, so `/ui-audit:setup`
   copies the engine into `.github/scripts/ui-audit/` with ADR-0008's mark, and `--refresh` updates it. The CI gate and
   the local CLI run the same copy.
4. **Rules are pure functions over a Snapshot.** Drivers turn a screen into one platform-neutral data structure; rules
   and the AI pass see only that. Rule tests run in `npm test` against recorded Snapshot JSON, without a browser. A
   path-filtered workflow runs the HTML fixtures in a real browser with a pinned Playwright installed into a scratch
   directory, so the repository itself keeps zero dependencies.
5. **Native apps are in scope, through Appium 2.** Android (UiAutomator2) and iOS (XCUITest) drivers talk to an Appium
   server over its W3C WebDriver HTTP API with Node's `fetch`, so no WebDriver client library is needed. The platform
   accessibility engines are in scope too: ATF on Android and `performAccessibilityAudit` on iOS, reached without
   changing the app's code. The plugin never installs Appium, its drivers, Java, Xcode or the Android SDK; setup checks
   for them and says what is missing. Native audits run on the developer's machine against an Android emulator and an
   iOS Simulator; the driver may boot a named one with the user's consent, restores every device setting it changed,
   and never creates or deletes emulators or runtimes. A physical device is optional and comes after 1.0. Native
   support stays experimental until a real app has been audited.
6. **The AI pass runs only inside a Claude Code session.** The CI gate is deterministic and makes no model calls, so it
   needs no API key and costs nothing. The bug eye and the design eye run as read-only subagents in the user's session;
   the cost cap is a limit on screens × combinations × eyes, asked for again when a run would exceed it.
7. **The decision report's form is the user's choice on first use.** `/ui-audit:report` asks once and records the
   answer in `ui-audit/config.json`: a Claude artifact (decisions kept in the artifact's data and read back by
   `/ui-audit:plan`) or a self-contained static HTML report whose decisions are written to `ui-audit/decisions.json` in
   the repository. Every user of this marketplace runs Claude, so artifacts are always available; the file form suits
   teams that want decisions reviewed in pull requests. Suppressions are always a repository file, because the CI gate
   reads them.
8. **Configuration is JSON.** `ui-audit/config.json` with `${ENV}` interpolation and a JSON Schema, because a YAML
   parser would be a dependency. Baseline, suppressions and decisions are JSON files next to it; `ui-audit/out/` is
   git-ignored.
9. **Work items go through `work-github`.** "Do" decisions become GitHub issues or local PBI files with
   `work-github`'s schema. Other trackers are out of scope until a project asks.
10. **Safety is enforced in code, not prose.** Non-GET requests are aborted by default, hosts outside `allowHosts` are
    refused, a `neverClick` list stops destructive controls, recorded fixtures are anonymized and secret-scanned before
    they are written, and the raw recording is deleted. Each of these has tests for the block and the allow path.

## Consequences

- A project gets a `ui-audit/` directory (config, fixtures, baseline, suppressions, optionally decisions) and a managed
  engine under `.github/scripts/ui-audit/`.
- The always-on cost is the descriptions of the model-invocable skill and the agents, within the ~900-token limit.
  `setup`, `report` and `plan` are user-only.
- Native audits need a local Appium setup the owner maintains; CI runs only web and mobile web.
- Rules that cannot measure exactly on native (no computed styles) report low confidence instead of guessing.

## Considered and not done

- **Adding the auditor to `design`.** Every product-UI project would pay its always-on cost, and `design` 1.x promises
  stability.
- **A separate npm package written in TypeScript.** It would need a build, a release process and its own dependency
  updates, and a project would install a large package for a CI step.
- **Maestro or simulator screenshots alone for native.** They give no element tree with bounds, so most layout rules
  could not run. Maestro may still be used as a navigation step.
- **Running the AI pass in CI.** It needs a billed API key and is not deterministic, so it cannot be a gate.
- **YAML configuration**, as in the owner's draft: it needs a parser dependency.

## Amendment (2026-12-24): ui-audit 1.0.0

The plan's last phase (U9) was the owner's trial on an application of their own. The owner postponed it and accepted full
audits of the sample and demo applications instead, the bar `creative` and `growth` met.

**What ran:** four web applications live (React, Vue, Next.js with Fastify, Vue with ASP.NET Core, two of them with a real
database, one signed in), ten screens, light and dark, in Chromium and WebKit; `steps` on a real dialog and form; one
application through the whole chain: record, replay, baseline, a defect put in on purpose that failed the gate, the HTML report,
decisions and the plan. An Expo app in release mode on an iOS 17.5 simulator and an Android 15 emulator, three screens behind sign-in.

**Decisions**

1. **Stable:** web and emulated phones, Android and iOS apps. **Experimental:** real Safari and Chrome, WebViews in apps and
   the AI review, which the trial did not cover.
2. **No warning became an error.** The quality plan raises a rule only when a trial shows no false positive.
   `input-zoom` was the candidate; the trial showed that it was wrong about selects. Five applications cannot show it for the others.
   Raising one later needs a major release.
3. **`pseudo-loc` fails the gate only in an application with more than one language.** With one language no longer text will ever
   arrive, so it is advice.

**Not proven:** an application of another team, a physical phone, an iOS newer than 17.5 with these rules, and Firefox on the
four applications (its rule corpus runs in CI).
