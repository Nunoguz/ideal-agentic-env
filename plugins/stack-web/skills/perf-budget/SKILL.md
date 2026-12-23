---
name: perf-budget
description: Keep a web frontend fast - read the bundle budget result, find what grew (new dependency, eager import, client component boundary), split or lazy-load it, and check Core Web Vitals (LCP, INP, CLS) on key pages. Use when bundle-budget fails, when a page feels slow, when adding a heavy dependency, or when the user asks about performance, bundle size or Web Vitals.
---

# Performance budget

## 1. Bundle budget

`verify --full` runs `.github/scripts/bundle-budget.mjs` after the build. It reports the gzipped JavaScript per build output: the total and the largest chunk, against `web.budget` in `.claude/ideal-agentic-env.json`.

When it fails:
1. **Find what grew.**
   - Build with the framework's analyzer: `@next/bundle-analyzer` for Next.js, `rollup-plugin-visualizer` for Vite.
   - Or compare chunk sizes against the base branch.
2. **Typical causes and fixes:**
   - A whole library imported for one function: import the specific module, or use a lighter alternative.
   - A large `"use client"` boundary pulling server-only or heavy code into the client: move the boundary down to the leaf.
   - A heavy widget (editor, chart, map) on first load: load it with `next/dynamic` / `React.lazy` when it is needed.
   - Duplicated dependency versions: deduplicate in the lockfile.
3. **A heavy part that is truly on demand** (a 3D scene, an editor, a map) can get a separate budget instead of a higher one: `web.budget.lazyChunks` with `match` (file patterns for its chunks, for example `"Scene-*.js"`; Vite names a dynamic chunk after its module), `largestChunkKb` and `totalKb`. Matched files leave the main budget and are measured against this one; a matched file that an HTML page of the build loads at once fails. Check the build output for the chunk's name:
   - **Vite (React, Vue):** a `React.lazy` or `defineAsyncComponent` chunk is named after its module (`Scene-<hash>.js`), so `"match": ["Scene-*.js"]` works without `manualChunks`.
   - **Nuxt:** every client chunk is `_nuxt/<hash>.js`. Give the lazy chunk a name in `nuxt.config.ts` with the `vite:extendConfig` hook: for the client build, wrap `build.rollupOptions.output.chunkFileNames` so a chunk whose `moduleIds` include `/node_modules/three/` becomes `_nuxt/three-[hash].js` and every other chunk keeps Nuxt's name; then `"match": ["three-*.js"]` (the code is in `creative`'s webgl reference `vue-three.md`). Checked with Nuxt 4.7 and Vite 8 (2026-12-13).
   - **Next.js:** async chunks have hashed names only; it needs a stable chunk name before a pattern can match.

   Proposing a lazy budget is the same decision as below.
4. **Raising the budget is a decision, not a fix.** Propose it to the user with the numbers and the reason. It is a protected file.

## 2. Core Web Vitals

`verify --full` runs `.github/scripts/web-vitals.mjs` when the project has Playwright. It starts the production build, opens the pages named in `web.vitals` of `.claude/ideal-agentic-env.json` as a phone on slow 4G with a 4 times slower CPU, and fails when the median is over budget. It names the LCP element and the element that moved.

- **`NOTHING MEASURED`:** no pages are configured. Propose the settings to the user: the `start` command, the `url`, two to five key pages (the landing page, the main list, the main detail page), and for each page a `click` that stays on it (open a menu, a filter, a dialog). It is a protected file.
- **LCP over 2.5 s:** the named element comes late. Optimize that image (size, format, `fetchpriority="high"`, no lazy loading), preload its font, render it on the server instead of in the client.
- **CLS over 0.1:** give images, ads and embeds explicit sizes, reserve space for late content, use a fallback font with matching metrics.
- **Interaction over 200 ms:** cut the work in the event handler, show feedback first, defer the rest (`startTransition`, `scheduler.yield`, a worker).

These are lab numbers from one machine. The click time stands in for INP, which only real visitors give: Google's targets are for the 75th percentile of real page loads. If the site has field data (Search Console, the Chrome UX Report), trust it over the lab. Pages behind sign-in are not covered; check those with `ui-audit` or by hand and say so.

## 3. Report

Report the numbers before and after, what you changed, and what you could not measure, for example without production-like data or a real device.
