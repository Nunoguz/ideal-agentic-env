# Changelog: growth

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
