# stack-web

> **Status:** Stable, 1.x.

The stack plugin for TypeScript/JavaScript frontends: web (shared), React, Next.js, Vue and Nuxt.

## What it does

- **Rules (path-scoped):** `/stack-web:setup` writes rules for the frontend packages it detects under
  `.claude/rules/stack-web/`. Rules load only when that package's files are touched.
  - `web.md`: validation at the boundary, no secrets leaking into the bundle, XSS, WCAG 2.2 AA basics, performance and
    hydration traps.
  - `react.md`: pure components, effect discipline, all four data states, Testing Library.
  - `next.md`: the Server/Client boundary, `server-only`, validating Server Actions like a public endpoint, caching and
    security headers.
  - `vue.md`: `<script setup lang="ts">`, typed props/emits, reactivity traps that break silently (destructuring,
    `watch`), Pinia, `v-html`, `vue-tsc`.
  - `nuxt.md`: the server/client boundary, `useFetch`/`useAsyncData`, module-level state that leaks data between
    requests, validation and authorization in Nitro routes, `runtimeConfig.public`.
  - `npm-dependencies.md`: loads when `package.json` is edited. Cooldown, lockfile, npm 11 `allowScripts`, and keeping
    TypeScript on 6.0.x (the lint and Vue tools do not support TypeScript 7 yet).
- **Bundle budget:** `.github/scripts/bundle-budget.mjs` runs after the build in `verify --full`. It turns red when the
  gzipped JS exceeds the budget. Default budget: 200 KB for the largest chunk, 600 KB in total. The budget lives in
  `web.budget`; changing it is a reviewed decision. Chunks that load on demand (a 3D scene, an editor) can get a
  separate, explicit budget in `web.budget.lazyChunks` (`match`, `largestChunkKb`, `totalKb`); a matched chunk that a
  page loads at once still fails.
- **Install protection:** `.github/scripts/install-guard.mjs` runs in `verify --fast`. It checks that the package manager
  refuses releases younger than 14 days, unreviewed install scripts, and git or tarball sources (npm 11.17+, pnpm, Yarn 4).
  Setup offers `--init`, which writes the settings; until then the step only reports.
- **Core Web Vitals:** `.github/scripts/web-vitals.mjs` runs after the build in projects with Playwright. It measures LCP,
  CLS and the time after a click on the pages named in `web.vitals`, as a phone on slow 4G, and turns red over budget
  (2.5 s, 0.1, 200 ms). It measures only a site on this machine and nothing behind sign-in.
- **Formatter, verify steps, the `npm` Dependabot entry (14-day cooldown) and `typescript-language-server`:** the same
  contract as stack-node ([ADR-0006](../../docs/adr/0006-stack-contract.md)). When both plugins are installed they
  register the same LSP; Claude Code uses one of them.
- **LSP for `.vue`:** `typescript-language-server` loads the project's `@vue/typescript-plugin` and gives type
  information in `.vue` files too. `vue-language-server` alone does not work in Claude Code: it waits for the
  `tsserver/request` messages the VS Code client forwards, and every request times out after 60 s (tried in a real
  session, 2.1.326). The first request may return `any` while the project loads.
- **CI:** a browser installation step in `ci.yml` for a package with `@playwright/test`
  ([ADR-0010](../../docs/adr/0010-stack-contract-v2.md)).

## Skills

| Skill | How it is called | What it does |
| --- | --- | --- |
| `setup` | `/stack-web:setup` | Applies the contract to the project, add-only. |
| `scaffold` | `/stack-web:scaffold` | Creates and hardens a Next.js, Vite + React, Vue 3 + Vite or Nuxt app with the official tool (pinned version). |
| `upgrade-deps` | `/stack-web:upgrade-deps` | 14-day cooldown, majors one at a time, with the frameworks' upgrade guides. |
| `feature` | Automatically | Builds a page, list, form or flow end to end: route, data, form, the four states, access, tests. References for client data and cache, forms, the session in the browser, languages, dates and money, error tracking, and offline or installable apps. |
| `test` | Automatically | Component tests with Testing Library, end-to-end tests with Playwright. |
| `perf-budget` | Automatically | Finds the root cause of a bundle budget overrun and checks Core Web Vitals. |

## Installation

Run `/core:init` and `/governance:setup` first. Install the `design` plugin too in projects with a UI.

```bash
claude plugin install stack-web@ideal-agentic-env --scope project
```

Then `/stack-web:setup`. After the plugin is updated, `/stack-web:setup --refresh`.

## What it does not cover

- **Bun and Yarn 1:** `install-guard.mjs` does not know Bun's settings (untested), and Yarn 1 has none. A young version that is
  already in the lockfile installs too: `npm ci` does not check its age.
- **Astro, SvelteKit and Angular profiles:** they get the general web rules only.
- **An app that works offline with its own data,** and push messages: `feature` gives an offline page and says what the rest takes.
- **Running the error server:** `feature` covers the browser's side, for any server that speaks Sentry's protocol.
- **Tested code for Vue, Nuxt and Server Actions in `feature`:** the decisions, pitfalls and test lists apply to them, but the
  code in the references is React and was tested as a React app without a server.
- **Real-user performance:** `web-vitals.mjs` gives lab numbers for the pages you name, not for pages behind sign-in.
- **Search visibility:** see `growth`. **Visual quality:** see `design` and `ui-audit`.
