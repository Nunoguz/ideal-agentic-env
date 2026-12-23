# Store listing rules (growth, experimental)

Store listings are written, localized, reviewed and tested like code. `store-lint` (verify step) fails on field
limits and keyword mistakes; `deeplink-check` on association files that do not match the app. Dated limits and
features live in the `store-listing` skill's `references/aso.md`. Publishing is the user's action: `fastlane deliver`,
`fastlane supply` and `eas metadata:push` ask first.

- **Metadata as code:** listings live in the repository per locale. Expo projects use EAS Metadata
  (`store.config.json`) for the App Store and `fastlane supply` (`fastlane/metadata/android/`) for Google Play; other
  projects use `fastlane deliver` and `supply`. Custom product pages, custom store listings and in-app events are
  planned in `store.extras.json`.
- **Fields:** keywords go in the name, subtitle and keyword field only; promotional text is for conversion and does not
  rank. No word repeated across name, subtitle and keywords; commas without spaces; no competitor trademarks, no "app",
  no category name. On Play, the title and short description carry the main terms and the full description reads
  naturally. Choose the primary category deliberately: Apple indexes it and it decides which charts the app competes in.
- **Quality is visibility:** crash and ANR rates are Play ranking inputs. A release with a rising crash or ANR rate is
  halted (staged rollout, `stack-mobile`'s `release` skill) before any listing work; listing changes never make up for
  a broken build. After fixing a bad version, consider resetting the iOS summary rating.
- **Screenshots:** the first three state the value. Captions are short and benefit-led, written for conversion (Apple
  does not say they are indexed). Current UI, localized, with localized demo data and no personal data.
- **Custom pages:** custom product pages and custom store listings come from `docs/growth/keywords.md` (one cluster
  each), a campaign, a country, or on Play an install state (a win-back listing). The page's promise matches the first
  screen the user lands on (deep link).
- **Events:** In-App Events and Play promotional content only for real, time-limited things, deep-linked to the right
  screen. Each release maps user-visible changes to release notes, and major ones to an event.
- **Rating prompts:** `expo-store-review`'s `requestReview()` after a success moment, never on launch, after an error,
  mid-flow or from a button (the stores may silently skip it). No questions before or around the prompt, no routing of
  unhappy users away from it, no rewards for reviews.
- **Reviews:** reply in the consoles. Classify low ratings as bug, support or wrong expectation; recurring issues become
  backlog items.
- **Deep links:** Universal Links and App Links (Expo Router supports both), with `apple-app-site-association` and
  `assetlinks.json` at `/.well-known/`, served as JSON over HTTPS without redirects; `deeplink-check` verifies them. No
  Firebase Dynamic Links (shut down in 2025). Deferred deep linking only through a vendor recorded in the data
  inventory; measure whether a campaign user found what they came for in the first session.
- **Accessibility Nutrition Labels:** declare a feature only when `design`'s verification shows that every common task
  works with it.
- **Funnel:** judge listing changes on the whole funnel by country and source (impression, page view, install, first
  value moment, D1 and D7), not on installs alone.
- **Brand defence:** check whether competitors bid on the app's name in Apple Ads; whether to bid is the owner's call.
- **Never:** review gating or "sentiment gates", keywords stuffed into promotional text or descriptions, invented
  ranking claims, scraped rank tracking, or publishing without the user's yes.
