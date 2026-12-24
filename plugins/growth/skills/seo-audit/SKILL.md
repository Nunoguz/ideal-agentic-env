---
name: seo-audit
description: Check and improve how a website is found in search and AI answers - run seo-check on the built site and fix what it reports, turn Search Console exports into striking-distance, low-CTR, cannibalization and decay lists, track the target queries' positions month over month, read crawlers in the server log, keep an AI-answer prompt panel, and list the console steps still missing. Use when the user asks why the site is not found, for an SEO check or audit, about visibility in Google, ChatGPT, Perplexity or AI Overviews, which pages to improve, or how its keywords rank over time.
---

# SEO and AI-search audit

Being cited in AI answers is ordinary SEO: an indexed, snippet-eligible page with clear, sourced content. There is no
special file or markup for it. Never promise rankings or citations, and never quote an uncited growth percentage.
Facts that change (crawler names, rich result status, limits) are in `references/seo-facts.md` with their dates.

## 0. Preconditions

- `.github/scripts/seo-check.mjs` exists. If not, suggest `/growth:setup` and stop.
- Check whether activation is measured (governance's tracking plan, or the first value moment named somewhere). If not,
  say so first: more traffic into a product that does not keep people is wasted. Then continue if the user wants.

## 1. Check the built site

1. Build it the way production does (`npm run build`). For a static export run
   `node .github/scripts/seo-check.mjs --json`; for a server-rendered site add
   `--url http://localhost:<port> --serve "<start command>"`.
2. Fix every error at its source (layout metadata, the sitemap generator, `robots.txt`, links), not by editing build
   output. Follow `.claude/rules/growth/seo.md`. Re-run until there are no errors.
3. Judge each warning; fix the ones that apply and say why you left the others.
   - `broken-link` names the pages with the link: fix the link, or redirect the old address if others may use it. Only a
     path the host answers itself (an API, a proxy) belongs in `growth.site.ignoreLinks`, a protected file.
   - `jsonld-required`: add the property only with a true, visible value. If there is none, remove the markup; never
     invent a rating, a price or a date.
4. Near-duplicates and orphans are content decisions: propose merging, a canonical, real per-page data, or links from
   the hub page, and ask before deleting a page.

## 2. Work from the site's own search data

1. Get the site's Search Console data. If `growth.searchConsole.property` is set and a credential is in the
   environment, run `node .github/scripts/gsc-fetch.mjs` (last complete month, no 1,000-row limit; `--dry-run` shows
   what it would fetch). Otherwise ask for exports: Performance, last 3 months, Export, CSV, unzipped into a folder that
   git ignores; a "compare" export or an earlier period gives decay. Never ask the user to paste a key or token into
   the chat.
2. Run `node .github/scripts/search-opportunities.mjs --current <folder> [--previous <folder>]`. It writes
   `docs/growth/opportunities-<date>.md`.
3. For the top rows, propose concrete changes (title, description, an answer near the top of the page, internal links,
   merging cannibalizing pages), one pull request at a time. Name the row and the export each change comes from.
4. Unmet-intent rows are candidates only: say whether an existing page should answer the query or a new page is worth
   it. A new page goes through the `content-brief` skill; many pages from data through `references/data-driven-pages.md`.

5. **Bing** (also the base of many ChatGPT and Copilot answers): Search Performance, Download, for keywords and for pages, in a folder
   of its own; then the same command with `--engine bing`. The export of the AI Performance report goes into another folder and is read
   with `--citations <folder>`. Never mix the engines in one folder or add up their numbers.
6. For a shop, a place with customers, pictures, videos or news, also read the fitting part of `references/other-searches.md`.

## 2b. Track the target queries

When the user asks how their keywords rank or move over time:

1. The queries to track are in `docs/growth/tracked-queries.csv` (`query,cluster,page`), written by the `keyword-map`
   skill. If it is missing, offer to build the keyword map first, or write the file from the queries the user names.
2. Keep one export per month in a dated folder (`exports/search-console/2026-11-30/` with `Queries.csv`; a query and
   page export also checks that the intended page is the one ranking). `gsc-fetch.mjs` writes exactly that folder.
   Commit them if a cloud routine reads them.
3. Run `node .github/scripts/search-opportunities.mjs --history exports/search-console --tracked
   docs/growth/tracked-queries.csv`. It writes `docs/growth/rankings-<date>.md` next to the opportunities report:
   average position, change since the previous export, a trend and a status per query.
4. Start from "Needs attention". Say what the numbers are: Search Console's average position over a period, not a live
   rank. A query missing from a UI export may still rank (it keeps 1,000 rows); `gsc-fetch.mjs` closes that gap. Never
   fetch result pages or rank trackers to fill gaps.
5. For a monthly report, point to the search opportunities routine (`/growth:setup --optional routines`).

## 2c. What crawlers do on the server

When the user asks what Googlebot or an AI crawler does on the site, why new pages are not picked up, or about crawl budget, follow
`references/crawl-logs.md`: `node .github/scripts/crawl-log.mjs <access log> --sitemap <sitemap>` writes
`docs/growth/crawl-<date>.md`. The log is personal data: it stays where it is or in a git-ignored folder, never in the chat or the
repository. Changed pages are announced with `.github/scripts/indexnow.mjs` (same reference): show its list, and send only after the
user's yes.

## 3. AI-answer visibility

Keep `docs/growth/ai-panel.md` with the method in `references/ai-visibility.md`: a fixed set of the customers' real
questions, and one log row per run (date, engine, mentioned or not, how the product was framed, cited URLs). The user
runs the prompts in each engine; you never query other assistants automatically. Analyse the log: fix pages that are
cited with wrong facts, align `docs/growth/facts.md`, and compare runs over time. One run is never a ranking.

## 4. Human steps

List what is still missing, as a checklist for the owner:
- Google Search Console and Bing Webmaster Tools verified; sitemap submitted to both;
- the Search Console "Search generative AI" setting left at "include" (unless the owner chose to exclude);
- the generative AI performance report reviewed;
- `growth.aiCrawlers.training` decided;
- the facts page published from `docs/growth/facts.md`, with matching `Organization` JSON-LD and profiles.

## 5. Report

What was checked, what you fixed, what is left for the owner, and what you could not verify (rankings, citations,
anything that needs the live site or console access).
