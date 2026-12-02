# Optional tools by job

Recommended, not required or vendored (ADR-0022). Check the licence, the hosting model and the SDK checklist before
adding any of them; record the choice in an ADR and the data it collects in the data inventory.

| Job | Options (examples) | Notes |
| --- | --- | --- |
| Product analytics | PostHog, Plausible, Umami (open source); Amplitude, Mixpanel (hosted) | PostHog also has flags and experiments and an official Claude Code plugin; Plausible and Umami are privacy-focused web analytics; events follow governance's tracking plan |
| Feature flags and experiments | GrowthBook, Unleash, Flagsmith, PostHog | stable assignment per user; server-side evaluation for anything that affects money; a removal date for every flag |
| Subscriptions and paywalls | RevenueCat (Offerings, Paywalls), Superwall, the stores' own APIs, Stripe, Paddle, Lemon Squeezy | entitlement on the server (`stack-node`'s `billing.md`); paywall tests judged on revenue per user, refunds and retention, not taps |
| Lifecycle messaging | Novu, Listmonk, Mautic (open source); Customer.io, Braze, OneSignal (hosted) | consent and preference centre first (`messaging.md`) |
| Links and attribution | Dub; Branch, AppsFlyer OneLink (mobile attribution); the platforms' own Universal Links and App Links | no Firebase Dynamic Links (shut down); an attribution vendor goes into the data inventory, and its numbers are modelled, not exact |
| Performance and errors | OpenTelemetry, the project's error tracker | strip personal data from traces; check quality before blaming growth mechanics |
| Event routing, warehouse and CDP | Segment, RudderStack; dbt with BigQuery or Snowflake | when product analytics stops being enough; consent state and deletion requests travel with the events |
| Social listening | Brand24, Mention, Brandwatch, or the platforms' official search APIs | public mentions only; never closed groups; the mentions routine uses official APIs |
| Search and store intelligence | Search Console, Bing Webmaster Tools, Google Trends (relative interest, not volume); Ahrefs, Semrush, Moz; Appfigures, Sensor Tower, data.ai | the paid tools' volumes and downloads are estimates; label them so in `keywords.md` |
| Workflow automation | n8n, Make, Zapier | not used by the plugin (ADR-0022); if a project uses one, every publishing step needs a human approval, error alerts, rate limits and a way back |
| B2B sales | lead scoring, CRM, scheduling links (Cal.com), founder sales calls | out of scope for this plugin |

## SDK evaluation checklist

1. **Startup time and app size:** measure the release build before and after.
2. **Offline behaviour:** queued events, no crash or block without a network.
3. **Data collected:** every field, where it goes, retention; add it to the data inventory and the store privacy labels.
4. **Price:** at today's and at ten times today's volume.
5. **Platforms:** iOS, Android, web, server; Expo support without ejecting.
6. **Exit cost:** can the data be exported, can the SDK be removed in a day.
7. **Licence:** open source licence or terms; self-hosting option.
8. **Maintenance and security:** maintainers, release cadence, last commit, open issues, dependency freshness and open
   CVEs. A curated "awesome" list is a place to discover tools, not a quality signal.
