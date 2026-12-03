# ADR-0023: Read-only Search Console API access in growth

- **Status:** Accepted (growth 0.6.0)
- **Date:** 2026-12-03
- **Amends:** [ADR-0022](0022-growth-plugin.md), the consequence "the plugin never handles Search Console credentials"
- **Related:** [ADR-0008](0008-yonetilen-dosyalar-ve-refresh.md), [ADR-0020](0020-product-skills-spec-tracking-plan-routines.md)

## Context

growth 0.5.0 tracks target queries month over month from Search Console exports. The export that the Search Console
UI offers keeps at most 1,000 rows, so long-tail queries, the ones teams most want to follow, are cut off: a tracked
query reported as "not in export" may still rank. The Search Analytics API returns up to 25,000 rows per request and
pages beyond that (Google documents an upper limit of about 50,000 rows per day per site and search type). It is free;
its quotas (1,200 queries per minute per site and per user, 30 million per day per project, plus load limits that
grow with page and query grouping and long date ranges) are far above a monthly fetch of three tables.

ADR-0022 kept credentials out of the plugin entirely. Reading the API needs a credential.

## Decision

1. **A fetch script, not an integration.** `gsc-fetch.mjs` (zero dependencies) calls `searchAnalytics.query` for the
   query, page and query + page tables of one period and writes them in the layout of a UI export
   (`exports/search-console/<end date>/Queries.csv`, `Pages.csv`, `QueryPages.csv`, `fetch.json`).
   `search-opportunities.mjs` and the tracking report read it unchanged. No MCP server and no third-party SEO API.
2. **Read-only scope only.** Service account tokens are requested with `webmasters.readonly`. The script calls only
   Google's token endpoint and the Search Analytics endpoint, both fixed in the code; a key file's `token_uri` is not
   followed.
3. **Credentials from the environment only.** `GSC_ACCESS_TOKEN`, `GSC_SERVICE_ACCOUNT_JSON` or
   `GOOGLE_APPLICATION_CREDENTIALS` (a service account key or an `authorized_user` ADC file). The script never writes,
   prints or reports them; errors name the variable, not its content. Claude never asks the user to paste a key or
   token into the chat, and keys are never committed.
4. **Opt-in by credential.** The script ships with the `site` profile as a managed file, so plugin updates refresh it
   (an opt-in template set would never be refreshed). Without a credential it does nothing and says which variables
   it reads. The property comes from `--site` or `growth.searchConsole.property`.
5. **Same honesty rules.** Positions are averages over a period, anonymized queries are absent, no volume is
   estimated, nothing is fetched from result pages.

## Consequences

- A project that sets a credential gets the full long-tail list each month instead of the top 1,000 rows, and the
  tracking report's "not in export" becomes meaningful.
- The owner creates a Google Cloud project, enables the Search Console API and adds a service account (or their own
  account) as a user of the property. The README walks through it.
- A service account key is a long-lived secret. The README recommends a restricted Search Console user, a CI secret
  or a local file outside the repository, and rotation.
- Scheduled cloud routines may not reach Google or hold the credential; the monthly routine fetches only when the
  script and a credential are available in its environment (a desktop task or a CI job), and otherwise reads the
  committed exports as before.
- More rows mean larger export folders. Raw exports hold the site's queries; keep them out of git unless a cloud
  routine needs them.

## Considered and not done

- **The BigQuery bulk export.** Complete data, but it needs a billing-enabled Cloud project and SQL; heavier than the
  need.
- **Running `gcloud` from the script.** It would hide which account is used and adds a dependency; a token from
  `gcloud auth application-default print-access-token` can be passed in `GSC_ACCESS_TOKEN` instead.
- **A Search Console MCP server.** Against the admission policy and wider than a read of one report.
- **Paid rank trackers or result page scraping.** Rejected in ADR-0022 and still rejected.
