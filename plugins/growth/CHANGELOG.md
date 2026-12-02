# Changelog: growth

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
