---
name: launch
description: Plan a product or feature launch - check that activation is measured, clear the pre-launch blockers (name and trademark search, Play closed test, beta, pre-registration, store checklist), write docs/growth/launch-<version>.md, build a press kit page and featuring nomination drafts, and choose channels by fit with each community's rules. Drafts only; Claude never posts or sends. Use when the user asks to plan a launch, make a press kit, get featured, or launch on Product Hunt or Hacker News.
---

# Launch

A launch is a plan with a measurable goal, not a single day. Claude drafts; the user posts, sends, submits and bids.
Channel rules and honest expectations are in `references/channels.md`; the press kit shape in
`references/press-kit.md`; games in `references/game-marketing.md`.

## 1. Growth order first

Check that the first value moment is defined and measured (governance's tracking plan or equivalent events). If not,
say so before anything else: traffic into a product that does not keep people is wasted. Continue only if the user wants.

## 2. Pre-launch blockers (before any date is set)

- **Name:** list what to search: trademarks in the target markets, the store name, the domain and the main social
  handles. The user does the legal check.
- **Google Play closed test:** a personal developer account created after 2023-11-13 needs 12 testers opted in for 14
  days, then a review of up to 7 days. Put it in the timeline.
- **Beta:** TestFlight and a Play testing track with one target segment. Quotes and case studies only with the testers'
  explicit consent.
- **Pre-registration and pre-orders:** Play pre-registration lasts at most 90 days; App Store pre-orders open 2-180 days
  before a first release. Open them early enough to collect sign-ups, especially for games.
- **Store checklist:** support URL, privacy policy, account deletion, data safety and the rest of `stack-mobile`'s
  `release` checklist; for websites, `seo-audit` passes.

## 3. The plan: `docs/growth/launch-<version>.md`

Goal and how it is measured; audience; channels (below) with an owner each; timeline from blockers to day 30; the
reply plan for launch day (who answers where, for how long); the metrics reviewed on day 30.

## 4. Press kit

A public `/press` route on the project's domain at a stable URL: fact sheet from `docs/growth/facts.md`, short and long
description, screenshots, trailer, logo pack, key art, one zip, contact. Sources live in `docs/growth/press/`. No
personal data.

## 5. Featuring

Draft the App Store featuring nomination for the user to submit in App Store Connect at least two weeks ahead (up to
three months for wider consideration). No Google Play nomination form was found; say so rather than invent one.

## 6. Channels by fit

Pick from `references/channels.md` what the audience actually uses: Show HN for something people can try, about how it
works and its limits, never asking for votes; Product Hunt as launch-day visibility, never vote rings; communities
through real participation with disclosed affiliation and each community's rules; directories and "alternative to"
lists; creators chosen for audience fit, with paid-relationship disclosure and a creator kit; small launches per
feature; free tools that solve a slice of the problem. Every pitch, post and email is a draft in a file.

## 7. After launch

Replies on the day; a 30-day review of the plan's metrics; the next experiment.
