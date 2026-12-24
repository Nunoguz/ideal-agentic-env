# growth

> **Status:** Stable, 1.x, for websites and growth work (profiles `site` and `ux`): it follows the versioning promise of
> [ADR-0012](../../docs/adr/0012-v1-versioning-promise.md). **Experimental parts,** which may change in a minor release:
> store listings (`store-lint`, `store-listing`), `deeplink-check`, the Search Console API fetch (`gsc-fetch.mjs`) and the
> routines. They have not been tried with a real app or property ([ADR-0022](../../docs/adr/0022-growth-plugin.md)).

Good engineering does not make a product visible. This plugin makes being found part of the build, with the same
discipline as the rest of the marketplace: checked in CI, stored as code, based on the platforms' own documentation,
first-party data only, and honest. See [ADR-0022](../../docs/adr/0022-growth-plugin.md) and
[the growth plan](../../docs/plans/2026-12-growth.md).

It covers websites (search and AI search), app stores, deep links, launches, activation, retention and monetization
with experiments, and read-only routines that report on all of it.

## Installation

Tick `growth` in `/core:plugins`, or install it by hand after `/core:init`:

```bash
claude plugin install growth@ideal-agentic-env --scope project
```

Then run `/growth:setup` in Claude Code.

## What it does

- **`/growth:setup`** (user-only): installs the rules, scripts and settings below for what it detects. Websites (any web
  framework, including Astro) get the `site` profile; Expo and React Native apps, or projects with store metadata, get
  the `store` profile. It asks once whether AI vendors may use the site for **training**; search crawlers stay allowed
  either way.
- **Law layer: `seo-check`** (`.github/scripts/seo-check.mjs`, verify step `seo` in `verify.full` when the project
  defines a `seo:check` script). It reads the static export (`--dir`) or crawls a running preview (`--url`, optionally
  started with `--serve`) and fails on:
  - a production `noindex` on the home page or on a page listed in the sitemap;
  - a `robots.txt` that blocks the whole site;
  - a missing title, description or canonical; a canonical to another host; duplicate titles;
  - `hreflang` links to pages that do not exist or do not link back;
  - JSON-LD that is not valid JSON or has no `@type`;
  - sitemap URLs that are missing, redirected, not canonical, `noindex` or on another host;
  - orphan pages (in the sitemap, linked from nowhere) and near-duplicate pages;
  - broken internal links, with the pages they are on;
  - structured data without a property Google requires for its type (events, products, recipes, videos, job postings,
    breadcrumbs, reviews and others), or with a date that is not ISO 8601;
  - an `og:image` on this site that does not exist or is not an image;
  - with `--url`: a home page that does not answer with a page (a 4xx or 5xx, or a redirect off the site), a linked
    page that answers 5xx, and a redirect loop.

  It warns about missing share images, title and description lengths, a missing `lang` or a missing or extra `<h1>`,
  `hreflang` without `x-default`, articles without a visible date, `FAQPage` and `HowTo` markup (no rich result any
  more), images without `alt`, pages more than `growth.site.maxClickDepth` (4) clicks from the home page or cut off from
  it, redirect chains, missing or implausible sitemap `lastmod`, an undecided training-crawler policy, and an AI search crawler blocked together with its vendor's training
  crawler.
- **`search-opportunities`** (`.github/scripts/search-opportunities.mjs`): turns Search Console exports (CSV or JSON,
  downloaded by the user; English or Turkish headers) into `docs/growth/opportunities-<date>.md`: striking distance,
  low CTR for the position, cannibalization, decay and unmet intent. No search volume is estimated; every row names its
  export. With `--tracked docs/growth/tracked-queries.csv` (written by `keyword-map`) and `--history` (a folder of
  monthly exports in dated subfolders) it also writes `docs/growth/rankings-<date>.md`: each target query's average
  position, its change since the previous export, a trend and a status (up, down, steady, reached or dropped off page
  one, gone from the export, ranking with another page than intended). These are Search Console averages, not a live
  rank tracker; `--engine bing` does the same for Bing Webmaster Tools exports, in reports of their own, and `--citations` adds what
  Bing's AI answers cite; Google's UI export keeps 1,000 rows, so a long-tail query missing from it may still rank (`gsc-fetch.mjs`
  below has no such limit).
- **`crawl-log`** (`.github/scripts/crawl-log.mjs`): reads the web server's access log (nginx or Apache combined, JSON of Caddy, Traefik
  or nginx; `.gz` too) and writes `docs/growth/crawl-<date>.md`: the crawlers and what they were answered, the requests that search
  crawlers wasted on missing pages, redirects, errors and URL parameters, and the sitemap pages none of them asked for. It never
  stores an IP address or a parameter value. `--verify` finds impostors through DNS.
- **`indexnow`** (`.github/scripts/indexnow.mjs`): tells the IndexNow engines (Bing, Yandex and others; not Google) which pages
  changed since a date. It shows the list; only `--send` sends it, core asks before that, and a missing key file on the site stops it.
- **`site-migration`** skill: a move to another domain, URL structure or framework. A redirect map, a check of every
  redirect before and after the switch (`redirect-check.mjs`), and a watch plan.
- **`seo-audit`** skill: runs `seo-check` and fixes what it reports, knows what local, product, image, video and news search need, works through the opportunities one pull request at
  a time, keeps a manual AI-answer prompt panel (`docs/growth/ai-panel.md`), and lists the console steps still missing.
- **`keyword-map`** skill: writes `docs/growth/keywords.md`, clusters by intent with the evidence for each and the one
  page or store field that targets it.
- **`content-brief`** skill: takes one page from a query to a finished text. A brief with intent, evidence (source and date for
  each claim), links and structured data comes first, then the page, then `content-check.mjs`, which compares the built page
  with the brief and fails on unsourced percentages and prices, open gaps and missing links.
- **Law layer: `store-lint`** (experimental; `.github/scripts/store-lint.mjs`, verify step `store-lint` in `verify.fast` when
  `store.config.json` or `fastlane/metadata` exists). It reads EAS Metadata and fastlane deliver and supply and fails
  on fields over the store limits (Apple's keyword field counts bytes), words repeated across name, subtitle and
  keywords, spaces after keyword commas, keywords under three characters, empty required fields in a configured
  locale, and Firebase Dynamic Links (`*.page.link`) in the source. It warns about locales without screenshots,
  promotional text that only repeats keywords, and custom pages or events in `store.extras.json` over their limits.
- **`store-reviews`** (experimental; `.github/scripts/store-reviews.mjs`): turns review exports into `docs/growth/reviews-<date>.md`: ratings per
  version, language and month, topics of low ratings, unanswered ones. It keeps no text and no names.
- **Law layer: `deeplink-check`** (experimental; `.github/scripts/deeplink-check.mjs`, verify step `deeplinks` when the project
  defines `deeplinks:check`). It compares the app config (`npx expo config --type public --json`) with
  `apple-app-site-association` and `assetlinks.json` from the site folder (`--dir`) or the live hosts (`--live`) and
  fails on missing, redirected or invalid files, a missing `TEAMID.bundleId`, package name or certificate fingerprint
  (`--sha256`, from Play Console; it never reads signing keys), and linkable paths (`growth.deepLinks.paths`) that are
  not covered.
- **Guards:** `fastlane deliver`, `supply`, `upload_to_app_store`, `upload_to_play_store` and `eas metadata:push` ask
  before they run: they publish a public listing. A custom fastlane lane that calls them internally is not caught.
- **`store-listing`** skill (experimental): metadata per locale, Maestro screenshot flows, store pictures with captions drawn from a local HTML page (`store-frames.mjs`), custom pages and store tests from the keyword
  map, review exports turned into reply drafts and backlog proposals.
- **`launch`** skill: checks that activation is measured, clears the pre-launch blockers (name search, Play closed test,
  beta, pre-registration, store checklist), writes `docs/growth/launch-<version>.md`, a `/press` page and featuring
  drafts, and picks channels by fit with their rules. Drafts only.
- **Law layer: `experiment`** (`.github/scripts/experiment.mjs`, verify step `experiments` in `verify.fast` when
  `docs/growth/experiments/` exists). `lint` fails on incomplete experiment records, more than one primary metric, and
  experiments marked decided before their sample or duration was reached without a recorded reason. `size` gives the
  sample per arm and the days needed; `result` runs a two-proportion z-test with a confidence interval.
- **`growth-loop`** skill: defines the first value moment and its events, audits the first run with a Maestro or
  Playwright flow (screens, taps, fields, prompts), diagnoses retention, writes `docs/growth/loops.md` with guardrail
  metrics, and implements referral (server-side, idempotent rewards), paywall and messaging changes by the rules.
- **`experiment`** skill: the experiment record, sizing before starting, a stable assignment through the project's flag
  tool, and a decision only when the stop rule is met.
- **Rule (path-scoped): `growth-ux.md`**, loaded for UI files: honest onboarding, progress, streaks, notifications,
  paywalls, cancellation, sharing and invites. These are rules, not CI checks: no static check finds a dark pattern
  reliably. `stack-node`'s `billing.md` covers the server side of subscriptions.
- **Rule (path-scoped): `store-listing.md`**, loaded for store metadata, fastlane, app config and screenshot flows.
- **Rule (path-scoped): `seo.md`**, loaded for pages, layouts, routes, `robots.txt`, sitemap sources and framework
  configs: indexing, robots and sitemaps, facets, internal links, AI crawlers, entity consistency, structured data,
  share images, `hreflang`, Core Web Vitals, pages at scale, citable content, human review of AI-assisted content.

## Search Console API (optional, experimental)

The UI export keeps 1,000 rows, so long-tail queries fall off it. `.github/scripts/gsc-fetch.mjs` (installed for
websites) reads the same report through the Search Analytics API, read-only, and writes the query, page and query +
page tables of one period to `exports/search-console/<end date>/`, the folder layout `search-opportunities.mjs
--history` reads. It is free; Google's quotas (1,200 queries a minute per site, about 50,000 rows a day per site and
search type) are far above a monthly fetch. See [ADR-0023](../../docs/adr/0023-search-console-api-read-only.md).

One-time setup, done by the property owner:

1. In a Google Cloud project, enable the **Google Search Console API**.
2. Create a **service account** (no roles needed) and a JSON key for it. Keep the key outside the repository.
3. In Search Console, **Settings, Users and permissions, Add user**: the service account's email, permission
   **Restricted**.
4. Set `growth.searchConsole.property` to the property exactly as Search Console names it: `sc-domain:example.com`
   for a domain property, `https://example.com/` for a URL-prefix property.

Then:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=~/keys/gsc-reader.json
node .github/scripts/gsc-fetch.mjs --dry-run
node .github/scripts/gsc-fetch.mjs              # last complete month; or --month 2026-11, --start/--end
node .github/scripts/search-opportunities.mjs --history exports/search-console --tracked docs/growth/tracked-queries.csv
```

Credentials are read from the environment only, in this order: `GSC_ACCESS_TOKEN` (a short-lived OAuth token with
the `webmasters.readonly` scope), `GSC_SERVICE_ACCOUNT_JSON` (the key's JSON itself, for a CI secret),
`GOOGLE_APPLICATION_CREDENTIALS` (a key file, or an `authorized_user` file from
`gcloud auth application-default login --client-id-file=<your OAuth client> --scopes=https://www.googleapis.com/auth/webmasters.readonly`;
gcloud's default client may be blocked for this scope). The script never writes or prints them. Options:
`--max-rows` (default 50,000 per table), `--no-pairs` (skip the query + page table, the most expensive query),
`--type` (`web`, `image`, `video`, `news`, `discover`, `googleNews`), `--force` (replace an existing folder).
Anonymized queries are not returned by the API either.

## Routines (optional, experimental)

`/growth:setup --optional routines` writes self-contained prompts to `docs/routines/` (index: `docs/routines/growth.md`).
You create each schedule with `/schedule` (cloud) or a desktop scheduled task.

| Routine | Schedule | Output |
| --- | --- | --- |
| Search opportunities | monthly | one issue from the newest Search Console export (none if no new export), led by the tracked queries that dropped |
| Mentions digest | weekly | one issue: questions, complaints, praise, comparisons from Hacker News, GitHub and, with your own credentials, Reddit |
| Review digest | monthly | one issue from store review exports, with proposed backlog items and reply drafts |
| App Store watch | monthly | one issue with changes in competitors' and your own listings, through the iTunes Lookup API |
| Facts refresh | quarterly | one issue listing "verified on" dates older than 90 days |

Every routine only reads and opens or comments on one issue; none edits code, replies, posts or publishes. Apple
documents the iTunes Search and Lookup API for promoting store content; whether internal monitoring is covered is for
you to judge before scheduling the store watch. Google Play has no official public listing API, so Play is not
watched. A cloud run sees only committed files, so commit the exports a routine reads or run it as a desktop task.

## Settings

`.claude/ideal-agentic-env.json`:

```json
{
  "growth": {
    "site": { "outDir": "out", "baseUrl": "https://example.com", "locales": ["en", "tr"], "duplicateThreshold": 0.9, "maxClickDepth": 4, "ignoreLinks": [] },
    "aiCrawlers": { "search": "allow", "training": "decide" },
    "searchConsole": { "property": "sc-domain:example.com" },
    "store": { "metadata": ["store.config.json", "fastlane/metadata"], "extras": "store.extras.json", "locales": ["en-US", "tr"] },
    "deepLinks": { "hosts": ["example.com"], "paths": ["/invite/abc", "/games/42"] }
  }
}
```

`training` is `allow`, `block` or `decide` (not decided yet; `seo-check` warns).

Add the script that the verify step runs:

```json
{ "scripts": { "seo:check": "node .github/scripts/seo-check.mjs" } }
```

For a server-rendered site: `node .github/scripts/seo-check.mjs --url http://localhost:3000 --serve "npm run start"`.
In a monorepo, start the site's workspace: `--serve "npm run start --workspace <site>"`. The check sees what the server
renders at that moment: if pages need a backend or a database, start them in the same environment, or it reads the
error state. `--serve` fails when something already answers at the address.

For an app with a website in the same repository, a `deeplinks:check` script such as
`npx expo config --type public --json > app-config.json && node .github/scripts/deeplink-check.mjs --app-config app-config.json --dir apps/site/public`.

Expo projects keep App Store metadata in `store.config.json` (EAS Metadata, beta). Google Play metadata as code needs
`fastlane supply` (Ruby); setup prints a hint when fastlane is missing and never installs it.

## What it does not cover or promise

- **Accounts:** a Google Business Profile, Merchant Center and Bing Webmaster Tools belong to the owner; `seo-audit` says what to do there. Bing's
  export format is not documented, and no real export was tried.
- **Crawl logs of a CDN.** `crawl-log` reads web server logs; a page the CDN answers never reaches that log.
- **Paid advertising and backlink buying or outreach.**
- It cannot verify rankings, AI citations or traffic, and no skill promises them.
- It never estimates search volume, scrapes search results or autocomplete, or queries AI assistants automatically.
- It never asks for, stores or prints Search Console credentials. You download the exports, or put a read-only
  credential in the environment for `gsc-fetch.mjs`.
- It never publishes, posts or sends: generated pages, listings, pitches and posts end in a pull request or a draft
  file, and the publish commands ask first.
- **Experience on a live site.** The skills were tried on a sample without a public address: nobody has published a page,
  moved a domain or run an A/B test with traffic through this plugin yet.
- **Illustrated store pictures and videos:** `store-frames` puts a caption above a screenshot; the rest is a design tool's work.
- It cannot verify a real metadata push, a live association file, featuring or store rankings.
- `llms.txt` and special "AI" markup are not ranking levers; the rule says so.

## Facts with dates

Crawler names, rich result status and other changing facts are in
[`skills/seo-audit/references/seo-facts.md`](skills/seo-audit/references/seo-facts.md); store limits and features in
[`skills/store-listing/references/aso.md`](skills/store-listing/references/aso.md). Both were verified on 2026-12-02,
and each script keeps its own facts in one table (`FACTS` or `LIMITS`).
