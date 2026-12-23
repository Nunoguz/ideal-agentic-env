---
name: store-listing
description: Write, localize and test App Store and Google Play listings as code - metadata per locale in store.config.json or fastlane, checked by store-lint, Maestro screenshot flows, custom product pages and store tests planned from the keyword map, and review exports classified into reply drafts and backlog items. Use when the user asks to write or improve the store description or listing, prepare screenshots, localize the store page, or look at reviews.
---

# Store listing

Experimental: not tried with a real app yet; it may change in a minor release (ADR-0022).

The listing lives in the repository and is reviewed like code. Facts that change (limits, features, policies) are in
`references/aso.md` with their dates. Publishing is the user's action: the push commands ask first, and you never run
them on your own.

## 0. Preconditions

- `.github/scripts/store-lint.mjs` exists. If not, suggest `/growth:setup` and stop.
- Check the build first: if crash or ANR rates are rising (Play vitals, the release in progress), fixing the build comes
  before any listing work.
- Read `docs/growth/keywords.md`. If it does not exist, run the `keyword-map` skill first.

## 1. Metadata per locale

- **Where:** Expo projects keep App Store metadata in `store.config.json` (EAS Metadata, beta) and Play metadata in
  `fastlane/metadata/android/<locale>/` (`fastlane supply`). Other projects use `fastlane/metadata/<locale>/`
  (`fastlane deliver`) and `fastlane supply`. Never install Ruby or fastlane; if it is missing, say what to install.
- **Write:** name, subtitle and keyword field carry the clusters assigned to the default page; promotional text and the
  first lines of the description are for conversion. Follow `.claude/rules/growth/store-listing.md`.
- **Localize** from each market's own evidence (the keyword map's locale rows), never by translating the English list.
- Run `node .github/scripts/store-lint.mjs` until it reports no errors.

## 2. Screenshots

- Maestro flows in `.maestro/screenshots/<screen>.yaml` that seed localized demo data, open the screen and call
  `takeScreenshot`, per screen and locale. Follow `stack-mobile`'s `e2e-flow` conventions (`testID` selectors, no
  sleeps); tag them `screenshots` and keep them out of `smoke`.
- The first three screenshots state the value. No personal data. Framing and captions stay in the user's design tool.

## 3. Custom pages and tests

- Plan custom product pages (App Store) and custom store listings (Play) in `store.extras.json`, one keyword cluster,
  campaign, country or install state each, deep-linked to the matching screen. In-app events go there too.
- Plan the next store test with one variable (icon, screenshots or video): Apple's product page optimization runs up to
  90 days; Play's store listing experiments at least a week. Record the hypothesis, the metric and the stop rule.

## 4. Reviews

From a review export the user provides: classify low ratings as bug, support or wrong expectation; draft replies for the
user to post in the console; propose backlog items for recurring issues (ask before creating any issue). Never route
unhappy users away from the rating prompt and never reward reviews.

## 5. Publish

Show the diff. The user publishes with `npx eas metadata:push` or `fastlane deliver` / `fastlane supply`, which ask
first. Not verified until it is live: name what you could not check (a real push, the screenshots on a device).
