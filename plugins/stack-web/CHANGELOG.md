# Changelog — stack-web

## 1.7.1

- **Corrected: a Content-Security-Policy in Nuxt's `routeRules` broke the page.** Nuxt writes inline scripts into every page, and
  `default-src 'self'` blocks them: the page showed, but nothing reacted. The rule now asks for a nonce for each answer, and
  `fixtures/nuxt` has the code. Run `/stack-web:setup --refresh`, then check your Nuxt site's console in the production build.

## 1.7.0

- **Install protection** (expansion plan A1): `.github/scripts/install-guard.mjs` checks in `verify --fast` that the package
  manager refuses releases younger than 14 days, unreviewed install scripts, and git or tarball sources. Its `--init` writes
  the settings for npm, pnpm and Yarn 4, and an exception needs a reason and an end date. This repository's CI proves the
  settings with the real package managers.
- Run `/stack-web:setup --refresh` to get the step and the updated npm rule. The step only reports until you run `--init`.
  Developers need npm 11.17 or newer: older versions ignore the settings.
- `.npmrc`, `.yarnrc.yml` and `pnpm-workspace.yaml` are now protected paths: Claude asks before it edits them.

## 1.6.1

- The CI step for packages with `@playwright/test` installs WebKit besides Chromium, because design 1.6.0's `ui-verify` uses both. Run
  `/stack-web:setup --refresh` to get it. It adds about a minute to a CI run.

## 1.6.0

- **`feature` covers error tracking** (`references/errors.md`): a boundary that keeps the rest of the page, and reports to a server the
  project runs (GlitchTip or self-hosted Sentry), through a path of the own site, without personal data, sessions or recordings.
- **`feature` covers installable and offline apps** (`references/offline.md`): when a service worker is not needed, one that keeps an offline
  page and hashed files only, a new version that waits for the person, and how to take a worker away again.
- Two rule lines for what fails silently. Run `/stack-web:setup --refresh` to get them.
- The code is React and runs in CI in a real Chromium and WebKit, on the built app of `fixtures/node-next/apps/web`
  (`scripts/web-offline-check.mjs`). A real error server, a phone's home screen and push messages were not tried.

## 1.5.0

- **New skill `feature`** (coverage plan W2, W3): builds a page, list, form or flow end to end. It starts from the behaviour, then
  route, data, the four states, form, access, texts and tests, for React, Next.js, Vue and Nuxt.
- Four references with the decisions, the pitfalls that give no error and code: `data.md` (one place that calls `fetch`, query keys,
  retries, a list that keeps its rows when a refresh fails), `forms.md` (field errors, focus, kept input, two clicks, the same
  `Idempotency-Key` after a timeout), `session.md` (sign-out in every tab, expired sessions, Back after sign-out) and `i18n.md` (dates,
  money, typed numbers, a check of the message files).
- The code is React. It is compiled in strict mode and tested in `fixtures/node-next/apps/web`.
- Rules: new lines only for mistakes that fail silently (calendar days, Turkish `I`, cached data after sign-out, repeats after a timeout, React's form
  reset and queued submits, incomplete query keys, one query client for all users). Run `/stack-web:setup --refresh` to get them.

## 1.4.0

- **Core Web Vitals are measured.** Setup installs `.github/scripts/web-vitals.mjs`, a `verify --full` step in projects with `@playwright/test` and a build. It opens the pages named in `web.vitals` in the project's own Chromium as a phone on slow 4G and fails when the median LCP, CLS or click time is over budget, naming the element. Until now `perf-budget` said to check them by hand.
  - It measures only a site on this machine. Without configured pages it says `NOTHING MEASURED` and passes; a wrong configuration fails.
  - The click time is a lab stand-in for INP. Pages behind sign-in are not covered.
  - This repository's CI runs it in a real Chromium against good and bad pages (`scripts/web-vitals-check.mjs`).
- After the update, run `/stack-web:setup` once: it adds the script and the step.

## 1.3.0

- `setup` names the Vue and Nuxt profiles in its description and argument hint.
- Setup says when the project declares a Node.js version that no longer gets free security fixes, or stops getting them within 90 days (dates in `shared/support.mjs`, no network call). The note changes nothing and never fails CI. It reads `.nvmrc`, `.node-version` and Dockerfiles.
- The npm rule is right about TypeScript 7.1 again: it has a JS API now, but `typescript-eslint` and the language server do not support it, so the 6.0 pin stays.

## 1.2.0

- Setup notes a `typescript` declared as 7.x (create-vite scaffolds it): stack-web's rules target 6.0, because
  TypeScript 7 ships no `tsserver` or JS API and typescript-eslint, vue-tsc and typescript-language-server do not run
  on it yet. The note gives the command that moves to 6.0 past the cooldown,
  `npm install -D typescript@~6.0 --before=<date>`, with the date filled in (creative trial R15).
- The `@vue/typescript-plugin` note gives the same cooldown-safe install command (V13). Setup looks up no versions
  on the registry (owner decision D3): the notes name the rule and the command.
- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.

## 1.1.3

- **`bundle-budget.mjs` no longer turns governance's semgrep scan red.** Since 1.1.0 (`web.budget.lazyChunks`) the
  script builds two regular expressions at run time: one from the configured chunk globs, one from a build output file
  name. Both escape every metacharacter, but semgrep's `p/default` rule `detect-non-literal-regexp` blocks any
  non-literal `RegExp`, so a project with stack-web and governance failed its `secrets, SAST, dependencies, licenses`
  job on first setup. Both lines now carry a `nosemgrep` with the reason, as design's `token-lint` already did. Found
  when the creative React demo ran its first CI on GitHub. Run `/stack-web:setup --refresh` to update the script
  (it is a managed file; a hand-edited copy shows as `skip`, see ADR-0008).

## 1.1.2

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
- A note when `@playwright/test` is installed but the root `package.json` has no `test:e2e` script: until it does,
  `verify --full` and CI never run the Playwright specs (design ui-verify, creative experience-verify). The `test:e2e`
  step itself is unchanged (added whenever the script exists, whatever runs it).
- `perf-budget`: how to target a lazy chunk with `web.budget.lazyChunks` per bundler. Vite names it after its module,
  so a pattern matches without `manualChunks` (C7 React trial); Nuxt hashes every chunk name, so the chunk needs a
  name first, through the `vite:extendConfig` hook (checked with Nuxt 4.7 and Vite 8: `_nuxt/three-<hash>.js`).

## 1.1.1

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. For this plugin: a missing
  `web.budget.largestChunkKb` or `web.budget.totalJsKb` is now added next to an existing `web.budget`.

## 1.1.0

- `bundle-budget.mjs` can hold a **separate budget for lazy chunks**: `web.budget.lazyChunks` with `match` (file
  patterns), `largestChunkKb` and `totalKb`, all required. Matched files (a 3D scene, an editor, a map loaded on
  demand) are measured against it and left out of `largestChunkKb` and `totalJsKb`. A matched file that an HTML page
  of the build loads at once (a script or a preload) turns red, because it is not lazy; an incomplete `lazyChunks`
  turns red too. Without the key nothing changes, and no default lazy budget is set: adding one is a reviewed change
  to a protected file. Run `/stack-web:setup --refresh` (or `/core:update`) to get the new script.

## 1.0.2

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 1.0.1

- Needs Claude Code 2.1.323 or newer (`engines` in `plugin.json`). Older versions ignore the field and still load the plugin.
- Depends on `core` (`dependencies`): installing this plugin also installs core, and Claude Code refuses to disable core while this plugin is enabled ([ADR-0014](../../docs/adr/0014-engines-and-dependencies.md)). No behavior change.

## 1.0.0

- Stable: no breaking changes within 1.x; every breaking change comes with a major version and a migration note ([ADR-0012](../../docs/adr/0012-v1-versioning-promise.md)). On top of 0.2.0 it brings only the items in this section.
- The shared setup library (`stack-lib.mjs`) was updated: Maven/Gradle manifests, a `dependencyPrefixes` condition, verify commands per platform, conditional Dependabot entries. The LSP check no longer runs the binary; it looks it up on PATH. This plugin's behaviour did not change.

## 0.2.0

- `npm-dependencies.md`: a same-line security patch that fixes a red finding does not wait for the cooldown (ADR-0009 addendum).
- `npm-dependencies.md`: TypeScript 6 no longer loads `@types/*` packages by itself; `compilerOptions.types` is needed (found in the sample repository).
- **Vue and Nuxt profiles.** The `vue.md` (a Vue or Nuxt package) and `nuxt.md` (a Nuxt package) rules; `web.md` now loads for `.vue` files too. Prettier formats `.vue` files too. `scaffold` creates Vue 3 + Vite and Nuxt; `test` covers Vue Testing Library and `@nuxt/test-utils` patterns.
- **Code intelligence for `.vue`:** `.lsp.json` hands `.vue` files to `typescript-language-server`, which loads the project's `@vue/typescript-plugin` package. `vue-language-server` alone is not used, because in Claude Code it times out on every request. In a Vue project without the plugin package, setup says so in a note (a new `hints` field in the contract).
- **TypeScript 6.0.x:** `npm-dependencies.md` and `scaffold` say to keep `typescript` on 6.0.x. TypeScript 7 is the native compiler, with no `tsserver` and no JS API; `typescript-eslint` supports `<6.1.0`.
- A new `npm-dependencies.md` rule (`shared/rules/`): loads when `package.json` or `.npmrc` is edited. It covers the 14-day cooldown, the lockfile and npm 11's `allowScripts` behaviour. In npm 11.17 the field only warns; unreviewed install scripts still run. Packages are reviewed with `npm approve-scripts`/`deny-scripts`. If another npm plugin already installed the same rule, it is not installed twice.
- `setup`: the CI scripts it installs are now managed files ([ADR-0008](../../docs/adr/0008-managed-files-and-refresh.md)). `--refresh` updates them unless they were changed by hand; `--print <path>` shows the content to be written; `--adopt <path>` replaces an unmarked or hand-changed copy with the user's approval.
- `setup`: a rule file whose only change is the version in its mark is not counted as "outdated"; `--refresh` makes no needless change.
- The shared setup code moved to stack contract v2 ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)): `.csproj` manifests, `sdk`/`fileContains` conditions, the `{solution}` placeholder and `ci.yml` blocks.
- `setup`: in a package with `@playwright/test` it adds a step to `ci.yml`, before `verify --full`, that installs the browser (the version comes from the lockfile).

## 0.1.1

- Setup no longer adds the same formatter again for files another plugin already formats; it adds only the extensions not yet covered. Before, with stack-node and stack-web installed together, prettier ran twice on `.ts` files (shared `stack-lib.mjs`).

## 0.1.0

- The stack contract ([ADR-0006](../../docs/adr/0006-stack-contract.md)): the `web`, `react` and `next` profiles are detected per package. React Native packages are excluded.
- Rules: `web.md`, `react.md`, `next.md`.
- `bundle-budget.mjs` (installed under the project's `.github/scripts/`, runs after the build in `verify.full`) and the `web.budget` default (largest chunk 200 KB, total 600 KB, gzipped).
- Formatter registration, verify steps (`typecheck`, `lint`, `test:unit`, `test`, `build`, `test:e2e`), the `npm` Dependabot entry with a 14-day cooldown, `typescript-language-server`.
- Skills: `setup`, `scaffold`, `upgrade-deps`, `test`, `perf-budget`.

## 0.0.1

- Skeleton created (phase 0).
