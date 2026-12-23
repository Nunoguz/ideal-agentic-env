# ADR-0022: A growth plugin for search, AI search, app stores, launch, activation and monetization

- **Status:** Accepted (with PR G1 of [the growth plan](../plans/2026-12-growth.md))
- **Date:** 2026-12-02
- **Related:** [ADR-0006](0006-stack-contract.md), [ADR-0010](0010-stack-contract-v2.md), [ADR-0014](0014-engines-and-dependencies.md), [ADR-0015](0015-plugin-evals.md), [ADR-0017](0017-stack-mobile-e2e-and-releases.md), [ADR-0018](0018-turn-based-games.md)

## Context

The marketplace makes projects well built, but nothing in it helps them get found or keep their users. Teams ship web
apps, mobile apps and turn-based games, and the work that makes a product visible and sticky (search, AI answer
engines, store listings, launch, activation, honest monetization) is done late, by hand, and often from advice that is
outdated, inflated or against store policy. The plan's §12 graded three AI-generated research inputs: one was
reliable, one was broad with outdated and policy-breaking items, and one was mostly uncited claims. Examples that would
have shipped: "review gating" (against Play policy), Firebase Dynamic Links (shut down in 2025), `llms.txt` as a
ranking lever (no measured effect), and proxy-rotated scraping.

Google states that appearing in AI Overviews and AI Mode is ordinary SEO. Apple and Google document which store fields
rank and give developers keyword-targeted custom pages. Consumer law in several markets bans dark patterns, fake
reference prices and obstructive cancellation. So most of the value comes from doing documented, lawful things
completely and keeping them correct, which this marketplace already does with rules, CI checks and guards.

## Decision

1. **A new `growth` plugin**, not additions to the stack plugins. Projects that do not need it pay no always-on cost,
   and the topic spans web, mobile and product work. It is a contract plugin like `design`: `stack.json`, path-scoped
   rules applied by the shared setup, a user-only `setup` skill, and scripts shipped through templates. It depends on
   `core`, and is `experimental` until one real project has used it through a release. One backend rule (`billing.md`)
   goes into `stack-node`, where server code lives.
2. **The growth order.** Skills check activation measurement before they recommend reach tactics: measure the first
   value moment, then improve store and landing pages with experiments, then measure the money and retention funnel,
   then scale reach (data-driven pages, AI search, launches, loops).
3. **Law layer for what must never ship.** Zero-dependency scripts run as optional verify entries and fail CI:
   `seo-check.mjs` (production `noindex`, robots that block everything, missing title, description or canonical,
   broken `hreflang`, invalid JSON-LD, orphan and near-duplicate pages), `store-lint.mjs` (store field limits per
   locale, repeated keywords, dead Firebase Dynamic Links), `deeplink-check.mjs` (association files that do not match
   the app) and `experiment.mjs lint` (experiments decided without a stop rule being met).
4. **Native tools instead of vendor tools.** `search-opportunities.mjs` turns Search Console exports into striking
   distance, low CTR, cannibalization and decay lists; `experiment.mjs` sizes and evaluates A/B tests. No paid SEO, ASO
   or experimentation tool is required.
5. **Store metadata, keyword maps, experiments, loops and launch plans as code.** They live in the repository and are
   reviewed in PRs. Commands that publish store metadata are guarded with `ask`.
6. **First-party evidence only.** Keyword clusters come from the product, its users' words, the user's own console
   exports and competitors' public pages read as data. No invented search volume, no scraping against a site's terms,
   no SERP or autocomplete scraping.
7. **Honest growth mechanics.** A path-scoped `growth-ux.md` rule for UI files: value-moment paywalls with full price
   and renewal terms, no fake scarcity or reference prices, cancellation never harder than sign-up, optional streaks
   with recovery, notifications with a preference centre, no random rewards tied to money, share cards without
   personal data by default. These are rules, not CI checks, because no static check finds a dark pattern reliably;
   skills and `design`'s visual verification review them.
8. **Claude drafts, the user publishes.** Press pitches, featuring nominations, community posts, review replies and
   creator outreach are written to files. Claude does not send, post, reply, submit or bid.
9. **A rejected list.** The plan's §8 lists practices that fail, inflate results or break policy or law. Rules and
   skills point to it, so Claude does not reintroduce them from general web advice or from AI-generated research.
10. **Facts with dates.** Limits and policies that change live in `references/` with a "verified on" date and in one
    table inside each script. An optional quarterly routine lists stale dates.
11. **Recommended, not vendored.** The references may name optional tools by job (analytics, flags, experiments,
    messaging, links, scheduling), each with licence and maintenance notes and an SDK evaluation checklist. This ADR is
    the record required by the admission policy; nothing is installed or copied.

## Consequences

- Projects that install `growth` get CI failures for indexing, listing, deep link and experiment mistakes they could
  previously ship.
- Expo projects that want Play metadata as code need Ruby for `fastlane`; the owner accepted this, and setup prints a
  hint when it is missing.
- The rule against review gating also goes into `stack-mobile`, so every mobile project gets it.
- Search Console data comes from the user's CSV exports only; the plugin never handles Search Console credentials.
  *Amended by [ADR-0023](0023-search-console-api-read-only.md):* an optional read-only API fetch takes a credential
  from the environment.
- The plugin cannot verify rankings, citations, featuring or revenue effects. Its README says so, and no skill promises
  outcomes or repeats uncited percentages.
- Store, search and consumer-law facts go stale. The plan requires re-checking its §3 before each PR; the references
  carry dates.
- Six model-invocable skills are close to the always-on budget. If they do not fit, `experiment` merges into
  `growth-loop`; the limit is not raised.
- Training crawlers have no default: the owner of each project decides once, and `seo-check` warns until they do.

## Considered and not done

- **Spreading the content across `stack-web` and `stack-mobile`.** Every web or mobile project would pay for it, and
  launch, keyword and experiment work belong to neither.
- **SEO, ASO and marketing automation vendor MCP servers or APIs, scrapers (Firecrawl, Crawl4AI), workflow engines
  (n8n).** Paid or heavy, against the admission policy, and not needed for first-party data and Claude's own fetch
  tools.
- **Paid user acquisition tooling** (campaigns, bidding, attribution SDKs, creative volume). A different discipline.
- **The ChatGPT app directory as a channel.** Discovery there is immature; revisit in 2027.
- **Rules for external purchase links.** The legal position is contested and region-specific; a reference note only.
- **Engagement-maximizing mechanics** (variable reward schedules, loss-framed pressure, mandatory invites). Manipulative
  and a legal risk.

## Amendment (2026-12-22): a demo trial is enough for the web layer

Decision 1 kept the plugin experimental until one real project had used it through a release. No such project is
available, so the owner accepted the bar `creative` met ([ADR-0012](0012-v1-versioning-promise.md), "a real sample
project"): the **web layer** (profiles `site` and `ux`) may become stable after a trial in a demo project that runs
setup, gets `seo-check` green in CI, uses the skills, and has its findings fixed. The store layer (`store-lint`,
`deeplink-check`, `store-listing`), the Search Console API fetch and the routines stay experimental parts until they
are tried with a real app and a real property.

The first trial ran on a Next.js and Fastify sample (2026-12-22). It found that `seo-check --url` passed a site whose
home page failed, and that the script did not pass governance's Semgrep gate; both are fixed in growth 0.7.0. It could
not try Search Console data, the AI-answer panel or an experiment with traffic, and the sample has no production host.

## Amendment (2026-12-23): growth 1.0.0

The owner decided to release the web layer as stable after the gaps G1 to G3 of the
[coverage plan](../plans/2026-12-coverage.md) were closed. Before the release the skills `seo-audit`, `keyword-map`, `content-brief`,
`site-migration`, `experiment`, `growth-loop` and `launch` each ran once in a fresh headless session with growth 0.10.0 loaded as
a plugin, on the same sample. Each was picked from a plain Turkish request. The search data and support notes were invented and
marked as such, and the sessions said so where they used them. The findings are in the changelog of 1.0.0. The script fixes have
tests, and `content-check` was run again on the page of the trial; the two changed skill texts were not run again.

What is still unproven: a published page, a real move, an experiment with traffic, and a search property. The README says so. The
experimental parts named above stay outside the promise.
