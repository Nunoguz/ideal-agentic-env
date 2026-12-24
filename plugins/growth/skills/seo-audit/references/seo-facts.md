# Search facts with dates

Facts that change. Re-check any row older than 90 days before relying on it, and update `FACTS` in
`.github/scripts/seo-check.mjs` (the growth plugin's setup template) in the same change.

"Official" means the vendor's own documentation. Rows are short paraphrases; read the source for the exact wording.

## Google Search and AI features

| Fact | Verified on | Source |
| --- | --- | --- |
| AI Overviews and AI Mode use core Search ranking. No new machine-readable files, AI text files, markup or Markdown are needed; `llms.txt` neither helps nor harms. A page must be indexed and eligible for a snippet. | 2026-12-02 | developers.google.com/search/docs/fundamentals/ai-optimization-guide |
| Eligibility also needs the site to be included in "Search generative AI" in Search Console: a per-property setting (include is the default, exclude, or inherit from the parent property), rolled out to all sites by 2026-08-31. Excluding removes the site from AI Overviews, AI Mode and Discover's generative features and from grounding. It does not control training and is not a ranking signal. | 2026-12-02 | support.google.com/webmasters/answer/16908024 |
| Generating many query-variant pages to manipulate AI answers is scaled content abuse, whoever or whatever writes them. | 2026-12-02 | the AI optimization guide; Google spam policies |
| Search Console's generative AI performance reports show clicks, CTR, AI query groups with impression share, and platform properties. Individual queries are not shown. | 2026-12-02 | developers.google.com/search/blog/2026/12/search-generative-ai-insights |
| FAQ rich results are no longer shown (since 2026-05-07; documentation removed 2026-06-15). HowTo rich results were removed in September 2023. Practice problem was removed (documentation gone 2026-01-06); Dataset is being phased out of Search results. | 2026-12-02 | developers.google.com/search/updates; Search Central blog, Aug and Sep 2023 |
| Required properties per structured data type (`FACTS.required` in `seo-check`): BreadcrumbList, Event, LocalBusiness, Product, SoftwareApplication, AggregateRating, Review, JobPosting, Recipe, VideoObject, Course, Dataset, QAPage, ProfilePage and DiscussionForumPosting have some; Article and Organization have none. | 2026-12-23 | developers.google.com/search/docs/appearance/structured-data (the page of each type) |
| A Performance report export from the Search Console UI keeps at most 1,000 rows (totals are not truncated). Anonymized queries are left out of query rows. The Search Analytics API and the BigQuery bulk export return more rows. | 2026-12-03 | support.google.com/webmasters/answer/12919797; developers.google.com/search/blog/2022/10/performance-data-deep-dive |
| The Search Analytics API returns up to 25,000 rows per request (`rowLimit`, paged with `startRow`) and at most about 50,000 rows per day per site and search type. Quotas: 1,200 queries per minute per site and per user, 40,000 per minute and 30,000,000 per day per project, plus short-term (10 minutes) and daily load limits; grouping by page and query and long date ranges cost the most. No charge. | 2026-12-03 | developers.google.com/webmaster-tools/limits; developers.google.com/webmaster-tools/v1/searchanalytics/query; developers.google.com/webmaster-tools/v1/how-tos/all-your-data |
| Core Web Vitals "good" at the 75th percentile: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. | 2026-12-02 | web.dev/articles/vitals |

## Crawlers

Search crawlers decide whether the site appears in a search engine or an AI answer engine. Training crawlers and
tokens decide whether content may train models. Give each its own `User-agent` group so blocking training never
blocks search.

| Vendor | Search crawler | Training crawler or token | Notes | Verified on | Source |
| --- | --- | --- | --- | --- | --- |
| Google | Googlebot | `Google-Extended` (a token, not a crawler) | `Google-Extended` does not affect Search inclusion or ranking. Google plans an AI-training preference token (AIPREF) for early 2027. | 2026-12-02 | developers.google.com/search/docs/crawling-indexing/google-common-crawlers |
| Microsoft | Bingbot | not covered here | Vendor studies find ChatGPT search citations largely overlap Bing's top results (`ai-visibility.md`). | not re-checked | bing.com/webmasters |
| OpenAI | OAI-SearchBot | GPTBot | Sites that block OAI-SearchBot are not shown in ChatGPT search answers (they can still appear as navigational links). ChatGPT-User fetches on a user's request; robots.txt may not apply to it. | 2026-12-02 | developers.openai.com/api/docs/bots |
| Anthropic | Claude-SearchBot | ClaudeBot | Claude-User fetches on a user's request. Anthropic honours an AI-training preference signal since 2026-10-30; a rule naming ClaudeBot takes priority. | 2026-12-02 | support.claude.com/en/articles/8896518 |
| Perplexity | PerplexityBot | none (not used for foundation model training) | Perplexity-User fetches on a user's request and generally ignores robots.txt. | 2026-12-02 | docs.perplexity.ai/guides/bots |
| Apple | Applebot | `Applebot-Extended` (a token, not a crawler) | `Applebot-Extended` is not a Search ranking input. | 2026-12-02 | support.apple.com/en-us/119829 |
| Common Crawl | none | CCBot | An open web corpus that many model builders train on. | 2026-12-02 | commoncrawl.org/ccbot |

**Is it really that crawler?** A user agent can be copied. Google, Microsoft, Apple and Yandex document the same check: a reverse DNS lookup
of the address gives a name under the vendor's domain (`googlebot.com`, `google.com`, `googleusercontent.com`; `search.msn.com`;
`applebot.apple.com`; `yandex.ru`, `yandex.net`, `yandex.com`), and that name resolves back to the address. Google's and Apple's pages
were read on 2026-12-24 (developers.google.com/crawling/docs/crawlers-fetchers/verify-google-requests,
support.apple.com/en-us/119829); the Bing and Yandex domains are long documented and were not re-read. OpenAI, Anthropic and
Perplexity publish address lists instead, which `crawl-log --verify` does not read.

**Crawl budget** is a topic for sites with a million pages, or 10,000 that change daily (Google's own thresholds, 2026-12-24,
developers.google.com/search/docs/crawling-indexing/large-site-managing-crawl-budget). `robots.txt` saves requests; `noindex` does not,
because the page must be fetched to see it.

Example `robots.txt` for a site whose owner blocks training and keeps search:

```text
User-agent: GPTBot
User-agent: ClaudeBot
User-agent: Google-Extended
User-agent: Applebot-Extended
User-agent: CCBot
Disallow: /

User-agent: *
Allow: /

Sitemap: https://example.com/sitemap.xml
```

## Bing Webmaster Tools exports

| Fact | Verified on | Source |
| --- | --- | --- |
| Search Performance offers a CSV download of keywords and of pages. Microsoft does not document the column names; `search-opportunities` accepts "Keyword" or "Query", "Page" or "URL", clicks, impressions and an average position, and names the headers it could not read. Not checked against a real export. | 2026-12-24 | third-party descriptions only |
| The AI Performance report (public preview since 2026-02-10; intents, topics, citation share and comparison since June 2026) counts citations in Copilot and Bing's AI answers per grounding query and per page. The counts are sampled, there are no clicks, and queries and pages cannot be joined. No API is documented. | 2026-12-24 | blogs.bing.com/webmaster, February 2026; blogs.bing.com/search, June 2026 |

## IndexNow

| Fact | Verified on | Source |
| --- | --- | --- |
| Participating engines: Bing, Yandex, Seznam, Naver, Yep, Internet Archive and Amazonbot. Google does not participate. | 2026-12-02 | indexnow.org/searchengines.json |
| The key is 8-128 characters (letters, digits, dashes), served as `/<key>.txt` at the host root or at a `keyLocation` on the same host. Submitting does not guarantee crawling or indexing. | 2026-12-24 | indexnow.org/documentation; bing.com/indexnow/getstarted |
| At most 10,000 URLs per request, all on the key's host. Submit pages that were added, changed, redirected or removed, not the whole site again; wait at least 5 minutes before the same URL. 200 means received, 429 too many requests. | 2026-12-24 | indexnow.org/documentation; indexnow.org/faq |

## Heuristics used by seo-check (not vendor rules)

- Title 10-60 characters and description 50-160 characters: common display ranges. Search engines may rewrite either.
- Click depth 4: more clicks from the home page than that usually means weak internal linking. Set
  `growth.site.maxClickDepth` for a large site.
- Near-duplicate threshold 0.9: Jaccard similarity of five-word shingles of the main text. Tune it per site with
  `growth.site.duplicateThreshold`.
