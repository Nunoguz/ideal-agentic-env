# ui-audit

> **Status:** Experimental, 0.1.0. Web only in this release; mobile web, native apps, the AI review and the decision
> report follow in later releases. Becomes stable after a real web app and a real native app have been audited end
> to end (ADR-0012).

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

- **`/ui-audit:setup`** (user-only): installs the engine in `.github/scripts/ui-audit/` as managed files
  (`--refresh` updates them), a `ui-audit/config.json` draft and `ui-audit/.gitignore` (output and sign-in sessions
  stay out of git), and prints a readiness checklist.
- **`audit`** (also "audit the UI", "UI/UX denetimi yap"): runs `node .github/scripts/ui-audit/cli.mjs run`, reads
  `ui-audit/out/findings.md` and the evidence, and reports new, open and resolved findings.
- **The CLI:** `init` (schema and config draft), `run [--screens a,b]`, `diff`, `baseline update`, `readiness`. Exit
  codes: 0 pass, 1 a new finding whose rule is an error, 2 an audit or config error, 3 the shield refused a host or a
  control.

## Safety

The auditor is read-only, enforced in code and tested on both paths:

- every request other than GET and HEAD is aborted and listed as "blocked by the auditor"; WebSockets are closed and
  service workers blocked. `safety.blockWrites` cannot be set to `false`;
- only hosts in `safety.allowHosts` are opened, and a host that looks like production (no `localhost`, private IP,
  `.test`/`.localhost` name or staging, dev, qa, preview label) is refused even when listed. A server redirect to
  another host is refused after the fact;
- a control whose label matches `safety.neverClick` or the built-in list (`Delete`, `Submit`, `Pay`, `Sil`, `Gönder`,
  `Onayla`, `Öde` and more) is never clicked, and neither is one whose label cannot be read;
- screenshots stay in `ui-audit/out/`, which is git-ignored; `safety.mask` selectors are masked in them.

A screen that needs a write to render (a search that POSTs, a GraphQL query) may look broken; the report lists the
blocked requests. Recorded fixtures that replay such requests come with the next release.

## Rules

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
| `small-target` | web < 24×24 CSS px (WCAG 2.5.8; inline links exempt) | error |
| `small-text` | web < 11 px | error |
| `sr-text` | a control without a role, a name or its state | error |
| `axe/<id>` | axe-core, WCAG 2.0, 2.1 and 2.2 A and AA (contrast included) | error |
| `raw-key` | a translation key, `undefined`, `null`, `NaN`, `[object Object]` or `{{…}}` on screen | error |
| `console-error` | an error in the console while the screen opens | warning |

With a dialog open only the dialog is measured. Thresholds are overridden in `rules.override` (a number, a per-platform
object, or `"off"`). Each screen also gets an inventory of the font sizes, weights, colours, radii and paddings it uses.

## Files in a project

- `ui-audit/config.json`: targets, matrix, screens, safety, rules, output (`${ENV}` is interpolated).
- `ui-audit/baseline.json`: the accepted findings (written by `baseline update`, never by hand).
- `ui-audit/out/`: `results.json`, `findings.md`, screenshots and snapshots (git-ignored).
- `.github/scripts/ui-audit/`: the engine (managed by setup).

## Development

Every rule has a bad and a good Snapshot fixture in `skills/setup/fixtures/rules/<rule>/` that `npm test` runs without
a browser, and a bad and a good HTML fixture that the `ui-audit-fixtures` workflow runs in a real Chromium with a pinned
Playwright installed in a scratch directory (`skills/setup/scripts/browser-fixtures.mjs`), together with the mutation
shield's end-to-end checks and a determinism check.
