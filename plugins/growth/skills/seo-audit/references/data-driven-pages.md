# Data-driven pages at scale, done right

Pages generated from data (one page per city, integration, template, comparison) can serve real long-tail needs. They
become scaled content abuse or doorway pages when the data does not change the answer. Verified on 2026-12-02 against
Google's spam policies and the AI optimization guide.

## The test for one page

Remove every variable field from the page. If what is left is almost the whole page, it is a doorway page: do not
publish it. A good page answers its query with data no other page on the site has (prices, availability, measured
results, local rules, compatibility details), plus a short explanation of how to use it.

`seo-check` flags pages whose main text is near-identical (`near-duplicate`). Passing it is necessary, not enough.

## Pipeline with a quality gate

1. **Source:** each row has a source and an update date (`source`, `updatedAt`). Rows without them are not published.
2. **Required unique fields:** decide per page type which fields must be present and differ from the template
   default. A row that fails is not published; log it for a person to review.
3. **Generation ends in a pull request or a draft.** A person checks facts, sources and originality before anything is
   published. No pipeline publishes generated pages or posts automatically.
4. **Build:** static generation, or incremental static regeneration for large sets, so the content is in the server
   HTML. Each page gets its own title, description, canonical and share image.

## Canonical and facet rules

- One indexable URL per intent. Sort, filter and tracking parameters canonicalize to the base page or are `noindex`.
- Only curated combinations with their own demand and their own data are indexable (for example "habit tracker for
  runners", backed by evidence in `docs/growth/keywords.md`); arbitrary filter combinations are not.
- The sitemap lists only the indexable set.

## Hub and spoke linking

- A hub page per family (all integrations, all cities) links to every spoke; each spoke links back to its hub and to a
  few genuinely related spokes.
- Every indexable page has at least one internal link (`seo-check` reports orphans). Plain taxonomy and hub links come
  first; a vector database for "related pages" is rarely needed.

## Start small, then grow

1. Publish a small set (for example 20-50 pages) with the best data.
2. Watch Search Console for a few weeks: indexed or "crawled, currently not indexed", impressions, clicks, and whether
   visitors engage.
3. Grow only the page types that get indexed and used. Improve or remove the rest.

## Pruning and consolidation

- Every quarter, list pages with no impressions and no visits in the last 90 days.
- For each: improve it, merge it into a stronger page with a redirect, or remove it (410 or 404) and drop it from the
  sitemap. Keep pages that serve users from other channels even without search traffic.
- Record the decision in the pull request.
