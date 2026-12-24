# Changelog: growth

## 1.3.0

Both parts belong to the store listings, which stay experimental.

- **`store-reviews.mjs`** reads review exports (Google Play's CSV, the App Store Connect API's JSON) and writes
  `docs/growth/reviews-<date>.md`: ratings per version, language and month, the topics of low ratings, and how many have no answer. No texts and
  no names; `--texts` writes the low ratings masked, and only to a file that git ignores.
- **`store-frames.mjs`** draws store pictures from the app's own screenshots and a caption per language, with a local HTML page, in exactly the
  sizes the stores accept. It fails on a missing caption, one that does not fit or is too weak, and too many pictures.
- `aso.md` has the screenshot sizes and the export format from Apple's and Google's pages, among them the iPhone Duo pictures required from
  April 2027.

No real export and no real listing was used. `/growth:setup --refresh` installs `store-reviews.mjs`.

## 1.2.0

- **Bing exports:** `search-opportunities --engine bing` reads Bing Webmaster Tools' keyword and page exports into reports of their own
  (`opportunities-bing-<date>.md`). A folder that mixes the engines is refused, because their numbers must not be added up.
  `--citations <folder>` adds which phrases and pages Bing's AI answers cite.
- **Local, product, image, video and news search:** `seo-audit` has a reference (`references/other-searches.md`) with what each needs besides
  ordinary SEO, what only the owner can do, and how to measure it.
- An export with two position columns now uses the position of all appearances, not the one of the clicks.

Microsoft does not document its column names, and no real Bing export was read. `/growth:setup --refresh` updates the script.

## 1.1.0

Two scripts for websites. Run `/growth:setup --refresh` (or `/core:update`) to install them.

- **`crawl-log.mjs`:** reads the web server's access log (nginx, Apache, Caddy or Traefik) and writes `docs/growth/crawl-<date>.md`:
  which crawlers came and what they were answered, the requests search crawlers wasted on missing pages, redirects, errors and
  parameters, and with `--sitemap` the pages none of them asked for. IP addresses are never stored or printed, parameter values are
  dropped, and addresses and tokens in a path are masked. `--verify` checks through DNS whether Googlebot, Bingbot, Applebot and
  YandexBot are who they say.
- **`indexnow.mjs`:** tells Bing, Yandex and the other IndexNow engines which pages changed. It shows the list first and sends only with
  `--send`, after it saw that the site serves the key file; setup adds a guard, so core asks before such a command runs.
- `seo-audit` uses both (`references/crawl-logs.md`).

Tried on a log written by a local Apache server and with a real DNS lookup. No real site's log was read, and no page was announced to an
engine.

## 1.0.0

**Stable for websites and growth work.** From this release the web layer follows the versioning promise of ADR-0012. These
change only in a major release with a migration note:

- skill names (`setup`, `seo-audit`, `keyword-map`, `content-brief`, `site-migration`, `growth-loop`, `experiment`, `launch`) and
  the profiles `site` and `ux`;
- the `growth.site` and `growth.aiCrawlers` keys in `.claude/ideal-agentic-env.json`, and the `seo` and `experiments` verify steps;
- the options, exit codes and finding codes of `seo-check`, `search-opportunities`, `experiment`, `content-check` and
  `redirect-check`. A new check may come in a minor release, as in 0.8.0, and can turn a green project red;
- the files the skills keep in `docs/growth/`: keyword map, tracked queries, briefs, redirect map, loops, experiment records.

**Experimental parts, outside the promise:** `store-lint`, `store-listing` and the `store` profile, `deeplink-check`,
`gsc-fetch.mjs` and the routines. Each says so. They become stable after a trial with a real app and a real property.

**Evidence.** Seven skills ran in fresh Claude Code sessions with the plugin installed, on a Next.js sample with invented support
notes and search data (2026-12-23). `/growth:setup` was run as its script, `store-listing` was not tried. What the sessions showed
is fixed here:

- `content-check` reads `/guide (proposal)` in the brief as the page `/guide`; the remark was taken as part of the path.
- `content-check --serve "<start command>"` starts a server-rendered site, checks the page and stops the site, like `seo-check`.
- `redirect-check`: a third cell `noindex` marks a page that is out of search on purpose, such as a form. Before, its redirect was
  always an error. If such a target can be indexed, that is the new error `target-indexable`.
- `growth-loop` writes its plan to `docs/growth/loops.md` also when no code may change. `experiment` looks for the project's flag tool
  first and says that a test without an assignment has not started.

Nothing to migrate from 0.10.0: `/core:update` picks the release up.

## 0.10.0

- **New skill `content-brief`:** one page or article from a search query to a finished text. The brief
  (`docs/growth/briefs/<slug>.md`) holds intent, answer, evidence with source and date, links and structured data, and the
  user agrees to it before anything is written. Its `content-check.mjs` compares the built page with the brief: open gaps,
  evidence without source or date, percentages, prices and multiples that no evidence row or facts file holds, planned links in both
  directions, and planned structured data. Whether a source really says what the page claims stays a person's check.

## 0.9.0

- **New skill `site-migration`:** a move to another domain, URL structure or framework, from the list of old URLs to the watch plan after the switch. Its `redirect-check.mjs` compares a redirect map with the running site: one permanent step to the right target, no loop, a target that answers 200, is indexable and names itself as canonical, pages that are really gone, and old URLs that nobody mapped. It can ask a test server before the DNS changes. Tested against local servers; no real site was moved with it yet.

## 0.8.0

`seo-check` looks deeper. Run `/growth:setup --refresh` (or `/core:update`) to update the managed script. A check that was
green can turn red; the existing codes mean what they meant before.

- **New errors:**
  - `broken-link`: an internal link to a page or file that does not exist, with the pages it is on. For paths that only
    the host answers (an API, a proxy), set `growth.site.ignoreLinks`, a list of path prefixes. A `_redirects` file in
    the export is read.
  - `jsonld-required`: structured data without a property Google requires for its type, or with a date that is not ISO
    8601. The list was read from Google's documentation on 2026-12-23.
  - `og-image-broken`: an `og:image` on this site that does not exist or is not an image. Other hosts are not requested.
  - `redirect-loop` (with `--url`).
- **New warnings:** `img-alt`, `click-depth` (more than `growth.site.maxClickDepth` clicks from the home page, 4 by
  default, or not reachable from it), `redirect-chain`, `sitemap-lastmod`, `og-image-relative` and `rich-result-none`
  (a product or app without offers or ratings: valid, but no rich result).

## 0.7.0

Findings of the web layer's trial in a demo project (Next.js in a monorepo). Run `/growth:setup --refresh` (or
`/core:update`) to update the managed `seo-check.mjs`. A check that was green can turn red: it now reports what it
skipped before.

- **`seo-check --url` no longer passes with nothing checked.** A home page that answered 404 or 500, or redirected,
  gave "0 pages, 0 errors". Now a redirect to another page of the site is followed and that page is checked as the home
  page; anything else is the error `home-unreachable`.
- A linked page that answers 5xx or does not answer is the error `server-error`.
- A site that redirects to trailing slashes is crawled in full: before, the redirected pages were skipped, and sitemap
  URLs written with the slash were reported as redirects.
- `--serve` fails when something already answers at the address, instead of checking that other server.
- The `--serve` line carries a `nosemgrep` note: governance's security workflow failed on it in any project with both
  plugins.
- Setup and README say how to serve a monorepo's site and that the check sees only what renders.

## 0.6.4

- `keyword-map` hands store listings to the `store-listing` skill.
- The shared setup library gained end-of-support notes; nothing changes for this plugin.

## 0.6.3

- The shared setup library (`stack-lib.mjs`) was updated (wrap-up W3):
  - A condition can test a dependency's declared major version: `dependencyMajor: { "<name>": "N" | ">=N" | "<N" }`.
    The major is read from the spec in `package.json` (`^7.0.0`, `~7.1`); a spec without one (`latest`, `*`,
    `workspace:*`) never matches.
  - A hint's note can name `{{COOLDOWN_DATE}}`, the last publish date the 14-day release cooldown allows
    (YYYY-MM-DD, UTC), for `npm install --before`. Setup makes no network call for it.
  This plugin's setup output does not change.

## 0.6.2

- The shared setup library (`stack-lib.mjs`) was updated (creative C7 fixes):
  - A CI step that uploads an artifact is now told apart by its artifact name. Before, a second plugin's
    `actions/upload-artifact` step (creative's `experience-verify` evidence) was skipped as a duplicate of the first
    (design's `ui-verify`), although the dry run said it would be written. The same action with the same artifact
    name, or none, is still skipped.
  - A settings object that the contract and several profiles each add part of is merged at every depth, the first value
    winning, so no part is lost. An existing value in the project is still never changed.
  This plugin's setup output does not change.

## 0.6.1

- The shared setup library (`stack-lib.mjs`) was updated: plugin-owned settings objects in
  `.claude/ideal-agentic-env.json` are now merged add-only at every depth, so setup and `--refresh` add a missing
  nested setting. An existing value is never changed, but a nested key that was deliberately deleted comes back on the
  next setup or refresh; set it to a value instead of deleting it. This plugin's own settings have no nested defaults,
  so its setup output does not change today.

## 0.6.0

- **Search Console API fetch** ([ADR-0023](../../docs/adr/0023-search-console-api-read-only.md)). New managed script
  `.github/scripts/gsc-fetch.mjs` for websites: reads the query, page and query + page tables of one period through
  the Search Analytics API, read-only (`webmasters.readonly`), paging past the UI export's 1,000 rows (up to
  `--max-rows`, default 50,000 per table), and writes `exports/search-console/<end date>/` for
  `search-opportunities.mjs --history`. Credentials only from `GSC_ACCESS_TOKEN`, `GSC_SERVICE_ACCOUNT_JSON` or
  `GOOGLE_APPLICATION_CREDENTIALS`; never written or printed. Retries quota and server errors; a refused query says
  the likely cause.
- New setting `growth.searchConsole.property`. Run `/growth:setup --refresh` (or `/core:update`) to install the script
  and the setting; nothing calls Google until you set a credential.
- `seo-audit` fetches through the API when a credential is set; `setup` explains the one-time Google Cloud steps; the
  monthly search opportunities routine fetches first when its environment has the script and a credential.
- `seo-facts.md` records the API's row and quota limits.

## 0.5.0

- **Tracked queries.** `search-opportunities.mjs` takes `--tracked docs/growth/tracked-queries.csv` (`query,cluster,page`)
  and writes `docs/growth/rankings-<date>.md`: each target query's Search Console average position, its change since
  the previous export, a trend over the last periods (`--periods`, default 6) and a status (up, down, steady, reached
  or dropped off page one, gone from the export, not in the export, ranking with another page than intended). A
  "Needs attention" table comes first. `--history <folder>` reads monthly exports in dated subfolders: the newest is
  current, the one before is previous. Compare exports now keep the previous period's position too.
- `keyword-map` also writes `docs/growth/tracked-queries.csv`; `seo-audit` has a tracking step and triggers on "how do
  my keywords rank over time"; a new trigger eval covers it.
- The monthly search opportunities routine uses `--history`, and its issue starts with the tracked queries that need
  attention. Setup never overwrites an existing routine file: delete `docs/routines/growth-search-opportunities.md`
  and re-run `/growth:setup --optional routines`, or copy steps 2 and 3 from the plugin's template.
- `seo-facts.md` records the Search Console UI export limit (1,000 rows; anonymized queries left out).
- No rank tracker, result page scraping or search volume: positions come only from your own exports.

## 0.4.2

- References name the tools and sources from the plan's research inputs that were covered only in general terms:
  `tools.md` adds hosted analytics and messaging (Amplitude, Mixpanel, Customer.io, Braze, OneSignal), Flagsmith,
  Superwall, Branch and AppsFlyer, OpenTelemetry, Segment, RudderStack and dbt, social listening tools, search and store
  intelligence tools (estimates), workflow automation with its human gate, and B2B sales as out of scope; the SDK
  checklist adds open CVEs. `sources.md` names the practitioners and libraries. `keyword-map` accepts Google Trends as
  relative-interest evidence. No behaviour change.

## 0.4.1

- Requires Claude Code 2.1.332 or newer (`engines`). Update Claude Code (`claude update`), then run `/core:update` in your projects. On an older Claude Code this plugin stays at its current version and gets no further updates ([ADR-0021](../../docs/adr/0021-claude-code-floor-2-1-332.md)).

## 0.4.0

- **`/growth:setup --optional routines`** writes routine prompts to `docs/routines/` (the routine pattern of
  [ADR-0020](../../docs/adr/0020-product-skills-spec-tracking-plan-routines.md)): monthly search opportunities from the
  newest Search Console export, a weekly mentions digest (Hacker News Algolia API, GitHub search, Reddit only through
  its official API with the user's own credentials), a monthly store review digest from exports, a monthly App Store
  watch through the iTunes Lookup API (competitors and the app's own rating; Play is not watched), and a quarterly
  facts refresh listing "verified on" dates older than 90 days. Each only reads and opens or comments on one issue,
  through `gh api`; the user creates the schedule.
- `search-opportunities.mjs` accepts absolute paths for `--current`, `--previous` and `--out`.
- Shared setup: opt-in template sets (`optional` in `stack.json`, `--optional <name>`).

## 0.3.0

- New profile `ux` (React, React Native, Vue, Svelte, Angular and Solid UI packages) with the path-scoped rule
  `growth-ux.md`: onboarding to the first value moment, honest progress, optional streaks with recovery, notifications
  with a preference centre, value-moment paywalls with full price and renewal terms, cancellation never harder than
  subscribing, share cards without personal data, invites at real moments, guardrail metrics.
- `experiment.mjs`: `size` (two-proportion sample size per arm and days at a given traffic), `lint` (the experiment
  registry in `docs/growth/experiments/`; verify step `experiments` in `verify.fast` when the registry exists; fails on
  missing fields, more than one primary metric, and experiments decided before their stop rule was met without a
  recorded reason) and `result` (z-test with a confidence interval, warning before the planned sample).
- Skills `growth-loop` (first value moment, activation audit with Maestro or Playwright, retention diagnosis,
  `docs/growth/loops.md`) and `experiment`, with trigger evals; references `retention.md`, `referral.md`,
  `monetization.md`, `messaging.md`, `sources.md` and `tools.md`.
- `stack-node` 1.2.0 adds the server-side `billing.md` rule.

## 0.2.0

- New profile `store` (Expo or React Native apps, or `store.config.json` and fastlane metadata) with the path-scoped rule
  `store-listing.md`: metadata as code, keyword fields, quality before listing work, screenshots, custom pages, events,
  rating prompts (no gating, no buttons), reviews, deep links, funnel judgement.
- `store-lint.mjs` (verify step `store-lint` in `verify.fast` when store metadata exists): reads EAS Metadata and fastlane
  deliver and supply; fails on fields over the store limits (Apple keywords in bytes, Play release notes at 500),
  words repeated across name, subtitle and keywords, spaces after keyword commas, keywords under three characters,
  empty required fields in a configured locale, and Firebase Dynamic Links in the source.
- `deeplink-check.mjs` (verify step `deeplinks` when the project defines `deeplinks:check`): compares the app config with
  `apple-app-site-association` and `assetlinks.json` from the site folder or the live hosts; fails on missing,
  redirected or invalid files, a missing app id, package or certificate fingerprint, and declared linkable paths
  (`growth.deepLinks.paths`) that are not covered.
- Publishing asks first: `fastlane deliver`, `supply`, `upload_to_app_store`, `upload_to_play_store` and
  `eas metadata:push` are guarded commands.
- Skills `store-listing` and `launch`, with trigger evals; references `aso.md`, `external-purchases.md`, `press-kit.md`,
  `channels.md` and `game-marketing.md`.
- Setup installs the site scripts only for websites and the store scripts only for apps (shared setup:
  `templateProfiles`). Expo projects without fastlane get a hint: Play metadata needs `fastlane supply`.

## 0.1.0

- First release, experimental ([ADR-0022](../../docs/adr/0022-growth-plugin.md)): websites, search and AI search.
- `setup` (user-only): profile `site` for web framework packages (Astro included, React Native and Expo excluded), the
  path-scoped rule `seo.md`, the `growth` settings, and the AI training crawler decision (`allow`, `block` or
  `decide`).
- `seo-check.mjs` (installed under `.github/scripts/`, verify step `seo` in `verify.full` when the project has a
  `seo:check` script): fails on a production `noindex`, a `robots.txt` that blocks everything, missing titles,
  descriptions or canonicals, canonicals to another host, duplicate titles, broken `hreflang`, invalid JSON-LD, bad
  sitemap URLs, orphan pages and near-duplicate pages. Reads a static export or crawls a running preview.
- `search-opportunities.mjs`: Search Console exports to striking distance, low CTR, cannibalization, decay and unmet
  intent lists. No search volume estimates.
- Skills `seo-audit` and `keyword-map`, with trigger evals.
