# Changelog — design

## 1.6.0

- **`ui-verify` looks at a tablet width (768) and in WebKit,** the engine of Safari and of every browser on an iPhone. The spec has a third
  viewport; `playwright.config.ts` has a second project. Screenshots of WebKit end in `-webkit.png`.
- In a project that has the files already: copy the new viewport into the spec and the `webkit` project into the config, run
  `npx playwright install webkit` once per machine, and `/stack-web:setup --refresh` (stack-web 1.6.1), so CI installs it too.
- This repository's CI runs the shipped spec and config on the examples of `ui-build`, and on pages that must fail.

WebKit in Playwright is not Safari: a page can still differ there. The deep audit (more devices, right-to-left, real apps) stays in `ui-audit`.

## 1.5.0

- **`ui-build` has references for forms, tables, charts, icons and e-mail templates,** each with a tested example built from the token
  template (`fixtures/design-patterns` in the marketplace repository).
- **`mail-check.mjs`** reads a rendered e-mail and fails on what mail programs remove, pictures without `alt` or width, unsafe addresses, a
  missing text version and more than 102 KB.
- **`contrast-check` compares chart colors with each other** (`--chart-1`, `--chart-2` …), as people with color blindness see them. Colors that
  look alike are a warning; they are an error once `DESIGN.md` lists a chart token in its contrast table.
- The token template has six chart colors per theme that pass this, and `DESIGN.template.md` lists them.

Existing projects keep their tokens. Run `/design:setup --refresh` (or `/core:update`) for the new check. The e-mail example was not sent to a real
mail program.

## 1.4.0

- **New skill `component-inventory`:** lists the components of a React, React Native, Vue or Svelte project with props, variants and uses in
  `docs/design/components.md`, and names candidates for a clean-up: several components for one job, nearly the same markup, native elements
  beside a component made for them, repeated class lists, unused components. A person decides; the table of decisions is kept.
- **A local gallery page** of every shared component in every variant and state (`references/gallery.md`), outside the production build.
  `inventory.mjs --gallery <file>` fails while a shared component is missing on it.
- `ui-build` looks into the inventory before it writes a new component.

Tried on two sample applications (Next.js; Expo with Vue) and the fixtures. The script reads text, not types, and can miss components.

## 1.3.0

- **`contrast-check`:** a new `verify.fast` step computes the contrast pairs in DESIGN.md from the token files, in every
  theme, and fails under 4.5:1 or the row's `Minimum` (3, 4.5 or 7). Until now the table was filled in by hand and
  nothing noticed a token that changed later. It reads CSS custom properties and TypeScript, JavaScript or JSON theme
  modules, follows `var()` and `light-dark()`, and warns about outdated ratios and colors in no pair.
- `DESIGN.template.md` lists more pairs and has a `Minimum` column.
- After the update, run `/design:setup` once: it adds the script and the step. A row for a control outline or a focus
  ring needs `3` in a fifth column, `Minimum`; without it 4.5 applies.

## 1.2.1

- `ui-build` no longer asks for the `design-critic` review twice (`ui-verify` already runs it), and `design-critic` knows the newer generic style too.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 1.2.0

- **Breakpoint, tracking and layout tokens.** The token template adds `--bp-sm` … `--bp-xl` (mobile first),
  `--tracking-tight`, `--tracking-normal`, `--tracking-wide`, `--content-narrow`, `--gutter` and `--header-height`.
  `DESIGN.template.md` lists them. Existing projects keep their token file; add the groups by hand if you want them.
- **token-lint checks media queries the same way everywhere.** A length in `@media`, `@container`, `matchMedia()`,
  `useMediaQuery()` or a `"(min-width: …)"` string must be a breakpoint from a token file: a `--bp-*` or `$bp-*`
  declaration, or a media query string in a TypeScript token module. A 1px margin allows `max-width: 47.99em`.
  Before, `@media` lines were never checked while the same length in `matchMedia()` was flagged as a plain length
  (creative trial R12). A project without breakpoints in its token files is not checked there.
- **React Native.** A new `native` profile (react-native or expo) gives the app the UI rules and token-lint. In a
  React Native package token-lint also flags bare numbers in style properties (`padding: 16`, `fontSize: 14`,
  `borderTopLeftRadius: 8`); 0 and 1 are allowed, and `theme.{ts,js}` joins the default token files (S2).
- Tried read-only on the creative React, Vue and Expo demos: no findings on their code; in scratch clones a planted
  `@media (min-width: 900px)` and `padding: 16` were flagged while `max-width: 47.99em`, `flex: 1` and
  `endTime: 300` were not.
- Run `/design:setup --refresh` to update the managed `token-lint.mjs` and the rule.

## 1.1.1

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 1.1.0

- `ui-verify` ships `references/playwright.config.ts`: a `webServer` that builds and serves the production build for
  Vite, Next.js or Nuxt, and the HTML report in `playwright-report/`, which design's CI step uploads. The skill now
  says how to run the specs in `verify --full` and CI: a `test:e2e` script, then `/stack-web:setup`, `/design:setup`
  (and `/creative:setup`) again, because the CI steps are added only once `@playwright/test` exists.
- `setup` explains "no matching profile detected" in a React Native app: React Native UI belongs to stack-mobile, so
  design gives `DESIGN.md` and the critic there but no token-lint. `design-direction` says the React Native token file
  is a TypeScript module read by stack-mobile's theme module.
- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  design's own CI evidence block is unchanged.

## 1.0.5

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 1.0.4

- `design-direction`'s list of generic-AI clichés names the newer editorial default too: a cream page, an italic accent word in the headline, numbered "01 / 02 / 03" section labels, monospace captions and pill buttons, all at once. New `DESIGN.md` files start their "Avoid" list from it. Found by `/doctor prompt-audit`.

## 1.0.3

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.0.2

- `ui.md` gains a "Motion and touch feedback" section for every app: motion tokens, reduced motion on the web and in React Native, visible feedback within 100 ms of every touch, haptics and sound as options that can be turned off ([ADR-0018](../../docs/adr/0018-turn-based-games.md)). It replaces the one-line motion rule. Run `/design:setup --refresh` to update the copy in your project.

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.1.2 it brings only the items in this section.
- The shared setup library (`stack-lib.mjs`) was updated: Maven/Gradle manifests, a `dependencyPrefixes` condition, verify commands per platform, conditional Dependabot entries. The LSP check no longer runs the binary; it looks it up on PATH. This plugin's behaviour did not change.

## 0.1.2

- `setup`: the CI scripts it installs are now managed files ([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)). `--refresh` updates them unless they were changed by hand; `--print <path>` shows the content to be written; `--adopt <path>` replaces an unmarked or hand-changed copy with the user's approval.
- `setup`: a rule file whose only change is the version in its mark is not counted as "outdated"; `--refresh` makes no needless change.
- The shared setup code moved to stack contract v2 ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)): `.csproj` manifests, `sdk`/`fileContains` conditions, the `{solution}` placeholder and `ci.yml` blocks.
- `setup`: in a UI package with `@playwright/test` it adds a step to `ci.yml`, after `verify --full`, that uploads the ui-verify screenshots and the Playwright report as artifacts.

## 0.1.1

- Setup no longer adds the same formatter again for files another plugin already formats; it adds only the extensions not yet covered. Before, with stack-node and stack-web installed together, prettier ran twice on `.ts` files (shared `stack-lib.mjs`).

## 0.1.0

- `token-lint.mjs` (installed under the project's `.github/scripts/`, a `verify.fast` step): catches hard-coded colours and sizes outside the token files in lines added to UI files. Accepts a justified `allow` note.
- Rule: `ui.md` (four states, keyboard, contrast, responsive layout, motion, dark mode, text).
- Skills:
  - `setup`
  - `design-direction`: with a `DESIGN.md` template, a token template and a list of clichés.
  - `ui-build`
  - `ui-verify`: with a Playwright + axe spec.
- Agent: `design-critic` (read-only).

## 0.0.1

- Skeleton created (phase 0).
