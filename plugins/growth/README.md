# growth

> **Status:** Experimental, 0.1.0. Becomes stable after a real project has used it through one release (ADR-0012).

Good engineering does not make a product visible. This plugin makes being found part of the build, with the same
discipline as the rest of the marketplace: checked in CI, stored as code, based on the platforms' own documentation,
first-party data only, and honest. See [ADR-0022](../../docs/adr/0022-growth-plugin.md) and
[the growth plan](../../docs/plans/2026-12-growth.md).

This release covers websites: search and AI search. App stores, launches, activation, monetization and experiments
follow in later releases.

## What it does

- **`/growth:setup`** (user-only): installs the rule, the two scripts and the settings below for the website packages
  it detects (any web framework, including Astro; React Native and Expo apps are not sites). It asks once whether AI
  vendors may use the site for **training**; search crawlers stay allowed either way.
- **Law layer: `seo-check`** (`.github/scripts/seo-check.mjs`, verify step `seo` in `verify.full` when the project
  defines a `seo:check` script). It reads the static export (`--dir`) or crawls a running preview (`--url`, optionally
  started with `--serve`) and fails on:
  - a production `noindex` on the home page or on a page listed in the sitemap;
  - a `robots.txt` that blocks the whole site;
  - a missing title, description or canonical; a canonical to another host; duplicate titles;
  - `hreflang` links to pages that do not exist or do not link back;
  - JSON-LD that is not valid JSON or has no `@type`;
  - sitemap URLs that are missing, redirected, not canonical, `noindex` or on another host;
  - orphan pages (in the sitemap, linked from nowhere) and near-duplicate pages.

  It warns about missing share images, title and description lengths, a missing `lang` or a missing or extra `<h1>`,
  `hreflang` without `x-default`, articles without a visible date, `FAQPage` and `HowTo` markup (no rich result any
  more), an undecided training-crawler policy, and an AI search crawler blocked together with its vendor's training
  crawler.
- **`search-opportunities`** (`.github/scripts/search-opportunities.mjs`): turns Search Console exports (CSV or JSON,
  downloaded by the user; English or Turkish headers) into `docs/growth/opportunities-<date>.md`: striking distance,
  low CTR for the position, cannibalization, decay and unmet intent. No search volume is estimated; every row names its
  export.
- **`seo-audit`** skill: runs `seo-check` and fixes what it reports, works through the opportunities one pull request at
  a time, keeps a manual AI-answer prompt panel (`docs/growth/ai-panel.md`), and lists the console steps still missing.
- **`keyword-map`** skill: writes `docs/growth/keywords.md`, clusters by intent with the evidence for each and the one
  page or store field that targets it.
- **Rule (path-scoped): `seo.md`**, loaded for pages, layouts, routes, `robots.txt`, sitemap sources and framework
  configs: indexing, robots and sitemaps, facets, internal links, AI crawlers, entity consistency, structured data,
  share images, `hreflang`, Core Web Vitals, pages at scale, citable content, human review of AI-assisted content.

## Settings

`.claude/ideal-agentic-env.json`:

```json
{
  "growth": {
    "site": { "outDir": "out", "baseUrl": "https://example.com", "locales": ["en", "tr"], "duplicateThreshold": 0.9 },
    "aiCrawlers": { "search": "allow", "training": "decide" }
  }
}
```

`training` is `allow`, `block` or `decide` (not decided yet; `seo-check` warns).

Add the script that the verify step runs:

```json
{ "scripts": { "seo:check": "node .github/scripts/seo-check.mjs" } }
```

For a server-rendered site: `node .github/scripts/seo-check.mjs --url http://localhost:3000 --serve "npm run start"`.

## What it does not do or promise

- It cannot verify rankings, AI citations or traffic, and no skill promises them.
- It never estimates search volume, scrapes search results or autocomplete, or queries AI assistants automatically.
- It never handles Search Console credentials: you download the exports.
- It never publishes: generated pages and drafts end in a pull request.
- `llms.txt` and special "AI" markup are not ranking levers; the rule says so.

## Facts with dates

Crawler names, rich result status and other changing facts are in
[`skills/seo-audit/references/seo-facts.md`](skills/seo-audit/references/seo-facts.md), verified on 2026-12-02, and in
one `FACTS` table inside `seo-check.mjs`.
