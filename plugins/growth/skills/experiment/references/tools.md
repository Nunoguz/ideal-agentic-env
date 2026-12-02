# Optional tools by job

Recommended, not required or vendored (ADR-0022). Check the licence, the hosting model and the SDK checklist before
adding any of them; record the choice in an ADR and the data it collects in the data inventory.

| Job | Options (examples) | Notes |
| --- | --- | --- |
| Product analytics | PostHog, Plausible, Umami | PostHog also has flags and experiments and an official Claude Code plugin; Plausible and Umami are privacy-focused web analytics |
| Feature flags and experiments | GrowthBook, Unleash, PostHog | stable assignment per user; server-side evaluation for anything that affects money |
| Subscriptions | RevenueCat, the stores' own APIs, Stripe, Paddle, Lemon Squeezy | entitlement on the server (`stack-node`'s `billing.md`) |
| Lifecycle messaging | Novu, Listmonk, Mautic | consent and preference centre first (`messaging.md`) |
| Links and attribution | Dub, the platforms' own Universal Links and App Links | no Firebase Dynamic Links (shut down) |
| Scheduling (B2B) | Cal.com | out of scope beyond a mention |
| Warehouse and CDP | when product analytics stops being enough | a later decision |

## SDK evaluation checklist

1. **Startup time and app size:** measure the release build before and after.
2. **Offline behaviour:** queued events, no crash or block without a network.
3. **Data collected:** every field, where it goes, retention; add it to the data inventory and the store privacy labels.
4. **Price:** at today's and at ten times today's volume.
5. **Platforms:** iOS, Android, web, server; Expo support without ejecting.
6. **Exit cost:** can the data be exported, can the SDK be removed in a day.
7. **Licence:** open source licence or terms; self-hosting option.
8. **Maintenance:** release cadence, open issues, security advisories.
