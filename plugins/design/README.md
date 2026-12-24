# design

> **Status:** Stable, 1.x.

A design language and UI quality per project, so that no app looks generically "AI-made".

## What it does

- **`/design:design-direction`:**
  - Interviews you about the audience, the feel you want, references and clichés to avoid.
  - Proposes two directions first.
  - Writes `DESIGN.md` and a token file for the chosen direction: colour (light and dark), type scale, spacing,
    radius, elevation, motion. Contrast ratios are computed and written into a table.
- **The Law layer: `token-lint`.**
  - `/design:setup` installs `.github/scripts/token-lint.mjs` and adds it to `verify.fast`.
  - It turns red when lines added to UI files contain a hard-coded colour (hex, `rgb()`, `oklch()`…) or size (px, rem,
    em) outside the token files.
  - Existing code is not flagged until it is touched.
  - A justified exception: `token-lint: allow <reason>`.
- **`contrast-check`:** computes every pair in DESIGN.md's contrast table from the token files (CSS, or a React Native
  theme module), in light and dark, and turns red under WCAG 2.2 AA. It checks the pairs you list, not where the
  components use them; `ui-verify`'s axe scan looks at the real pages. Chart colors (`--chart-1` …) are also compared with each other, as
  people with color blindness see them.
- **Rules (path-scoped):** `ui.md`.
  - All four data states (loading, empty, error, filled) are required.
  - Keyboard use and focus.
  - WCAG 2.2 AA contrast.
  - Responsive layout from 320 px up.
  - `prefers-reduced-motion`.
  - A designed dark mode.
- **`ui-verify`:**
  - Takes light and dark screenshots at 375, 768 and 1280 px with Playwright, in Chromium and WebKit.
  - Runs an axe WCAG 2.2 AA scan; a single violation turns the test red.
  - Checks horizontal overflow and focus.
  - No MCP server needed.
- **The `design-critic` agent:** critiques screenshots against `DESIGN.md`. Read-only.

## Skills and agent

| Component | How it is called | What it does |
| --- | --- | --- |
| `setup` | `/design:setup` | Installs the rules, token-lint, contrast-check and the design settings. |
| `design-direction` | `/design:design-direction` | Produces `DESIGN.md` and the token file. |
| `component-inventory` | Automatically | Lists components, variants and possible duplicates in `docs/design/components.md`; a local gallery page of all of them. |
| `ui-build` | Automatically | Ties UI work to DESIGN.md and the tokens. References with tested examples for forms, tables, charts, icons and e-mail templates, and `mail-check`. |
| `ui-verify` | Automatically | Screenshots, the axe scan and a critique. |
| `design-critic` | Agent | Critiques screenshots, read-only. |

## Installation

Run `/core:init` first.

```bash
claude plugin install design@ideal-agentic-env --scope project
```

Then `/design:setup` and `/design:design-direction`.

## What it does not cover

- **Where tokens are used:** `contrast-check` computes the pairs you list. Only `ui-verify`'s axe scan sees real pages,
  and only the pages you open.
- **How mail programs draw an e-mail:** `mail-check` reads the HTML; Outlook and Gmail must be looked at.
- **Data grids** with editing, grouping or frozen columns, and maps.
- **Storybook:** the gallery is a page of the app. `component-inventory` reads text, not types, and can miss a component.
- **Firefox, the real Safari and more widths:** `ui-verify` uses Chromium and WebKit at three widths. `ui-audit` does the deep audit.
- **Images, illustrations, logos and motion:** see `creative` for motion and 3D.
