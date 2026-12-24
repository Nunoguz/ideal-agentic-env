# Search and AI search rules (growth)

A page that should be found must be crawlable, indexable and worth citing. `seo-check` (the `seo` verify step) fails
the build on the mechanical mistakes. Dated limits, crawler names and rich result status live in the `seo-audit`
skill's `references/seo-facts.md`, not here. Appearing in AI Overviews and AI Mode is ordinary SEO: no special files or markup.

- **Indexing:** pages that should rank render their main content in the server HTML (SSR or SSG), readable without
  JavaScript. Each has a unique `<title>`, a meta description, a self-referencing canonical on the production host, one
  `<h1>` and a `lang` attribute. Staging and preview builds send `noindex` and sit behind auth; production never does.
- **robots.txt and sitemaps:** never `Disallow: /` in production. Sitemaps list only canonical, indexable, useful URLs
  with a real `lastmod`. Verify the site in Google Search Console **and** Bing Webmaster Tools. Content sites
  announce changed pages through IndexNow (`.github/scripts/indexnow.mjs`), after the owner's yes.
- **Facets and parameters:** sort, filter and tracking parameters canonicalize to the base page or are `noindex`. Only
  curated combinations with their own value are indexable.
- **Internal links:** every indexable page has at least one internal link to it (no orphans). Hub pages link to their
  spokes, and spokes link back. A moved page gets one redirect to its new address, and links point there directly.
- **AI crawlers:** search crawlers stay allowed. Training crawlers follow `growth.aiCrawlers.training` in
  `.claude/ideal-agentic-env.json`, the owner's decision. Blocking a training crawler must never block the same
  vendor's search crawler: give each its own `User-agent` group.
- **Entity consistency:** one canonical facts source, `docs/growth/facts.md` (name, category, what it does, platforms,
  pricing, integrations, limits), rendered as an about or facts page. The same facts appear in `Organization` JSON-LD
  (with `sameAs` to the official profiles), the store listings and directory profiles.
- **Structured data:** JSON-LD that matches the visible content only (`Organization`, `WebSite`, `BreadcrumbList`,
  `SoftwareApplication` or `MobileApplication`, `VideoGame`, `Article` with an honest `dateModified`). Ratings and prices
  only when they are real. No `FAQPage` or `HowTo` for rich results: Google no longer shows them. Structured data is
  for rich results, not for AI.
- **Sharing:** Open Graph and Twitter tags on every shareable page, with a 1200x630 image generated per page (`next/og`,
  `@vercel/og`, Satori or a build step). No personal data in share images by default.
- **International:** `hreflang` with reciprocal links and `x-default`. Translations are written per locale, not
  machine-translated and left.
- **Performance:** Core Web Vitals at p75: LCP ≤ 2.5 s, INP ≤ 200 ms, CLS ≤ 0.1. `stack-web`'s `perf-budget` skill
  covers how.
- **Pages at scale:** a generated page carries data that changes the answer for that page, from a pipeline with a
  quality gate (required unique fields, a source and an update date per row; a row that fails is not published). If
  removing the variable fields leaves almost the whole page, it is a doorway page. Start small, watch indexing and
  use, then grow (the `seo-audit` skill's `references/data-driven-pages.md`).
- **Content that gets cited:** answer first, then method, limits, examples and sources. First-hand data and numbers
  with their sample and date. A visible author and date. Comparison and "alternative to" pages are honest, dated and say
  when **not** to choose the product. Update important pages; prune or merge pages that serve no one. A public changelog
  with dated entries is a freshness and citation asset.
- **AI-assisted content:** a person checks facts, sources and originality before anything is published. No pipeline
  publishes generated pages or posts automatically; generation ends in a pull request or a draft.
- **App landing pages:** a Smart App Banner meta tag, store badges, and `/.well-known/apple-app-site-association` and
  `/.well-known/assetlinks.json` served as JSON without redirects.
- **`llms.txt`:** optional, only for developer documentation that coding agents read. It is not a ranking or citation
  lever.
- **Never:** promise rankings or AI citations, invent search volumes, scrape search results or autocomplete, or repeat
  uncited growth percentages.
