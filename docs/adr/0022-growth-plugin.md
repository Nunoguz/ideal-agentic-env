# ADR-0022: A growth plugin for search, AI search, app stores and launch

- **Status:** Proposed (accepted when PR G1 of [the growth plan](../plans/2026-12-growth.md) merges)
- **Date:** 2026-12-02
- **Related:** [ADR-0006](0006-stack-sozlesmesi.md), [ADR-0010](0010-stack-sozlesmesi-v2.md), [ADR-0014](0014-engines-and-dependencies.md), [ADR-0015](0015-plugin-evals.md), [ADR-0017](0017-stack-mobile-e2e-and-releases.md)

## Context

The marketplace makes projects well built, but nothing in it helps them get found. Teams ship web apps, mobile apps and
turn-based games, and the work that makes a product visible (search, AI answer engines, store listings, launch) is done
late, by hand, and often from vendor advice that is outdated or against store policy. Two examples from the research in
the plan's §3: "review gating" is widely recommended and breaks Play's policy, and `llms.txt` is widely recommended and
has no measured effect.

Google states that appearing in AI Overviews and AI Mode is ordinary SEO. Apple and Google document which store fields
rank and give developers keyword-targeted custom pages (70 on the App Store, 50 on Play). So most of the value comes
from doing documented things completely and keeping them correct, which is what this marketplace already does well with
rules, CI checks and guards.

## Decision

1. **A new `growth` plugin**, not additions to the stack plugins. Projects that do not need it pay no always-on cost,
   and the topic spans web and mobile. It is a contract plugin like `design`: `stack.json`, path-scoped rules applied by
   the shared setup, a user-only `setup` skill, and scripts shipped through templates. It depends on `core`, and is
   `experimental` until one real project has used it through a release.
2. **Law layer for what must never happen.** Two zero-dependency scripts run as optional verify entries:
   `seo-check.mjs` (production `noindex`, robots that block everything, missing title, description or canonical,
   broken `hreflang`, invalid JSON-LD, near-duplicate pages) and `store-lint.mjs` (store field limits per locale,
   repeated keywords, dead Firebase Dynamic Links). They fail CI, not only warn in text.
3. **Store metadata as code.** Listings live in the repository per locale: EAS Metadata for the App Store in Expo
   projects (it does not cover Play), `fastlane supply` for Play, and `fastlane deliver` elsewhere. Commands that
   publish metadata are guarded with `ask`, because publishing public content needs the user's yes.
4. **First-party evidence only.** `keyword-map` builds keyword clusters from the product, its users' words, the user's
   own console exports and competitors' public pages read as data. It never invents search volume or difficulty. No
   paid SEO or ASO tool is required.
5. **Claude drafts, the user publishes.** Press pitches, featuring nominations and community posts are written to files.
   Claude does not send, post or submit them.
6. **A rejected list.** The plan's §8 lists practices that fail or break policy (`llms.txt` as a lever, template pages at
   scale, review gating, keywords in promotional text, Firebase Dynamic Links). Rules and skills point to it, so Claude
   does not reintroduce them from general web advice.
7. **Facts with dates.** Limits and policies that change live in `references/` with a "verified on" date and in one
   table inside each script, so an update is one edit.

## Consequences

- Projects that install `growth` get CI failures for indexing and listing mistakes they could previously ship.
- Expo projects that want Play metadata as code need Ruby for `fastlane` (open question 3 in the plan).
- The plugin cannot verify rankings, citations or featuring. Its README says so, and no skill promises outcomes.
- Store and search facts go stale. The plan requires re-checking §3 before each PR; the references carry dates.

## Considered and not done

- **Spreading the content across `stack-web` and `stack-mobile`.** Every web or mobile project would pay for it, and
  launch and keyword work belong to neither.
- **SEO and ASO vendor MCP servers or APIs.** Paid, lock-in, and against the admission policy for little gain over
  first-party data.
- **Paid user acquisition tooling** (campaigns, bidding, creative volume). A different discipline with its own tools.
- **The ChatGPT app directory as a channel.** Discovery there is immature; revisit in 2027.
- **Rules for external purchase links.** The legal position is contested and region-specific; a reference note only.
