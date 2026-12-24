# App store facts with dates

Re-check any row older than 90 days before relying on it, and update `LIMITS` in `.github/scripts/store-lint.mjs` (the
growth plugin's setup template) in the same change. "Official" means Apple's or Google's own documentation.

## Field limits

| Store | Field | Limit | Ranks? | Verified on | Source |
| --- | --- | --- | --- | --- | --- |
| App Store | Name | 2-30 characters | yes | 2026-12-02 | developer.apple.com/app-store/product-page; App Store Connect Help, app information |
| App Store | Subtitle | 30 characters | yes | 2026-12-02 | same |
| App Store | Keywords | 100 **bytes** in total, comma-separated, each keyword more than two characters | yes | 2026-12-02 | App Store Connect Help, platform version information |
| App Store | Promotional text | 170 characters; can change without a new version | no | 2026-12-02 | same |
| App Store | Description | 4000 characters | no | 2026-12-02 | same |
| App Store | What's New | 4000 characters | no | 2026-12-02 | same |
| App Store | In-App Event | name 30, short description 50, long description 120 characters | not stated | 2026-12-02 | developer.apple.com/app-store/in-app-events |
| Google Play | Title | 30 characters | yes | 2026-12-02 | support.google.com/googleplay/android-developer/answer/9859152 |
| Google Play | Short description | 80 characters | yes | 2026-12-02 | same |
| Google Play | Full description | 4000 characters | yes | 2026-12-02 | same |
| Google Play | Release notes | 500 characters per language; not for promotion | no | 2026-12-02 | answer/9859348 |

Apple's keyword limit counts bytes: a Turkish keyword field of 90 characters can exceed 100 bytes. Apple search uses the
name, subtitle, keywords and the primary category, plus downloads, ratings and reviews; Apple does not say screenshot
captions are indexed.

## Features

| Feature | Facts | Verified on | Source |
| --- | --- | --- | --- |
| Custom product pages (Apple) | up to 70 besides the default page; each can be assigned keywords and appear in search for them; one keyword combination per page | 2026-12-02 | developer.apple.com/app-store/custom-product-pages |
| Product page optimization (Apple) | up to 3 treatments of icon, screenshots and previews; one test at a time; up to 90 days | 2026-12-02 | developer.apple.com/app-store/product-page-optimization |
| In-App Events (Apple) | up to 31 days, promoted up to 14 days before; 15 approved and 10 published at a time | 2026-12-02 | developer.apple.com/app-store/in-app-events |
| App Store tags | generated from en_US metadata, shown in the US, can be deselected | 2026-12-02 | App Store Connect Help |
| Custom store listings (Play) | up to 50, targeted by country, user state (for example a win-back listing for users who uninstalled) or search keyword | 2026-12-02 | answer/9867158 |
| Store listing experiments (Play) | Google suggests running at least a week and testing one asset at a time | 2026-12-02 | Play Console Help |
| Rating prompts | Apple: at most 3 times in 365 days, not again for the same version, after a completed task. Play: no questions before or around the card, no overlay; a quota may skip it silently, so never call it from a button | 2026-12-02 | HIG ratings and reviews; developer.android.com/guide/playcore/in-app-review |
| Summary rating reset (Apple) | when releasing a new version; all territories; cannot be undone; written reviews stay | 2026-12-02 | App Store Connect Help |
| Android vitals | user-perceived crash rate 1.09%, ANR rate 0.47% overall, 8% on one device model (usually 28 days): less discoverable, may get a listing warning | 2026-12-02 | answer/9844486 |
| Accessibility Nutrition Labels (Apple) | on product pages from iOS 26; declare a feature only if all common tasks work with it | 2026-12-02 | App Store Connect Help |
| Offer codes (Apple) | cover all in-app purchase types; promo codes for in-app purchases cannot be created since 2026-03-26 | 2026-12-02 | developer.apple.com news |
| Apple Ads | more search result slots since March 2026; competitors can bid on a brand's name | 2026-12-02 | Apple announcement, 2025-12 |
| EAS Metadata | `store.config.json` (or `store.config.js`), App Store only, beta | 2026-12-02 | docs.expo.dev/eas/metadata |
| Firebase Dynamic Links | shut down on 2025-08-25 | 2026-12-02 | firebase.google.com/support/dynamic-links-faq |
| Google Play Instant | shut down: no Instant App publishing since December 2025 | 2026-12-02 | developer.android.com/topic/google-play-instant |

## Screenshots and exports

| Fact | Verified on | Source |
| --- | --- | --- |
| App Store: 1 to 10 per size, PNG or JPEG, no alpha channel. Required: iPhone with Dynamic Island, medium display (1206 x 2622 or 1179 x 2556), and iPad 13 inch (2064 x 2752 or 2048 x 2732) when the app runs on iPad. Other sizes are scaled from the next one | 2026-12-24 | App Store Connect Help, screenshot specifications |
| App Store: iPhone Duo pictures (outer 1398 x 2034, inner 2007 x 2853) are required from April 2027 on for apps built with the iOS 27.1 SDK or later | 2026-12-24 | same |
| Google Play: 2 to 8 phone pictures, PNG or JPEG up to 8 MB, each side 320 to 3,840 pixels, 9:16 or 16:9; tablets at least 4, from 1,080 pixels; foldables 3 to 8. A feature graphic is required for every listing | 2026-12-24 | support.google.com/googleplay/android-developer/answer/9866151 |
| Google Play review export: `reviews_<package>_YYYYMM.csv`, UTF-16, with App Version Name, Reviewer Language, Review Submit Date and Time, Star Rating, Review Title, Review Text, Developer Reply Text. Only reviews with a text, 3 to 7 days late | 2026-12-24 | answer/6135870 |

The feature graphic's size (1024 x 500) is long documented and was not re-read on that page.

## Keyword inputs from the consoles

- **Apple Ads search term reports:** the terms people typed before tapping an ad; exact-match terms with installs are
  strong evidence for the keyword field. Running ads is the owner's decision.
- **App Store Connect:** source type and "App Store search" traffic per page.
- **Play Console:** acquisition reports by search term.
- A commercial store-intelligence export may be read if the user has one; its numbers are the vendor's estimates.

## Localization

Localize every listing into each language the app supports; a vendor study (2026-11) found 24% of listings miss at least
one. Research keywords per market. Use localized demo data in screenshots.
