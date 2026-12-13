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

The automation does not measure these yet, so check key pages by hand after significant UI changes:
- Run a production build locally (`npm run build && npm start`).
- Use Chrome DevTools' Performance and Lighthouse panels with mobile throttling, or the `web-vitals` library in a test page.
- Targets at the 75th percentile:
  - **LCP** under 2.5 s: optimize the hero image or text, preload the font, avoid client-side-only rendering.
  - **INP** under 200 ms: cut long tasks in event handlers, defer non-urgent work.
  - **CLS** under 0.1: give images and media explicit sizes, reserve space for late content.

## 3. Report

Report the numbers before and after, what you changed, and what you could not measure, for example without production-like data or a real device.
