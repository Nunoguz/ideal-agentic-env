---
name: site-migration
description: Plan and check a website move so that search traffic survives - a new domain, changed URLs, a new framework or CMS, merged sites - with a redirect map, a check of every redirect, and a watch plan. Use before changing URLs, domain or framework of a live site, or when traffic fell after a relaunch.
---

# Move a site without losing its traffic

The usual loss has one cause: old addresses that lead nowhere. So the work is a complete list of old URLs, one right target
for each, and a check before and after the switch. Rankings still move for some weeks; promise no number.
Source: Google's site move documentation, read on 2026-12-23.

If traffic already fell after a relaunch, start at step 1 with the old URLs from Search Console and web archives, then step 3
against the live site.

## 1. Collect the old URLs

Take the union, because each source misses some: all sitemaps, Search Console's Performance export (Pages, 16 months), its
Links report (top linked pages), analytics landing pages, the server's log, and a crawl of the old site. Include images and
PDFs that get traffic. Save the lists in `docs/growth/migration/`; remove query strings with personal data first.

Save today's numbers as well: clicks and positions per page for the last three months (`gsc-fetch.mjs`, or an export).

## 2. Write the map

`docs/growth/migration/redirects.csv`, one line per old URL, full addresses:

```csv
old,new
https://old.example/pricing.html,https://www.new.example/pricing
https://old.example/2019-offer,gone
```

- The target answers the same question as the old page. No matching page: `gone` (404 or 410). Never send many pages to the
  home page; search engines treat that as "not found".
- A page that keeps its URL gets a line with the same URL twice.
- A page that is out of search on purpose (a form, an account page) still gets its redirect for bookmarks: write `noindex` as a third cell.
- Pages with traffic or links from other sites are decided one by one with the owner. The rest may follow a pattern, but
  the map still lists every URL.
- Generate the server's rules from this file, so that there is one source. Use 301 or 308, straight to the final address
  (https, right host, right trailing slash).

**Change one thing at a time:** a new domain, new URLs and a new design in one night cannot be told apart when traffic falls.

## 3. Check before the switch

```bash
node ${CLAUDE_SKILL_DIR}/scripts/redirect-check.mjs docs/growth/migration/redirects.csv \
  --old-urls docs/growth/migration/sitemap-old.xml --old-urls docs/growth/migration/Pages.csv \
  --via https://old.example=http://localhost:8080 --via https://www.new.example=http://localhost:3000
```

`--via` asks a test server instead of the live address: here the redirecting server on port 8080 and the new site on 3000. The
`Host` header is then the test server's; when the rules depend on it, test on a staging address. Zero errors before the switch. On the new site also:

- `seo-check` is green (`seo-audit`): canonicals, sitemap and internal links use the new addresses.
- Titles, descriptions, headings, structured data and `hreflang` came along. Compare the ten strongest pages by hand.
- No `noindex`, password or `Disallow: /` from staging survives. **This is the classic accident.**
- Both sites are verified in Search Console, in every variant (www, http, https). Analytics runs on the new site.

## 4. The switch

The owner decides the time: a quiet day, not a Friday, with the way back written down. Then at once:

1. Run `redirect-check` without `--via`.
2. Submit the new sitemap. For a new domain or subdomain the owner sends Search Console's Change of Address for each old variant.
3. Update what the team controls: profiles, ads, mail footers, app links, the biggest sites that link here.

## 5. Watch

- Week 1 daily, then weekly for two months: 404s in the server log, Search Console's Pages report, clicks per page against the
  numbers of step 1. A page that lost most: compare it with its old version first.
- Repeat `redirect-check` monthly. **Keep the redirects and the old domain for at least a year,** better for good: a domain that
  somebody else buys keeps your links and mail.

## Report

What was checked and the result, how many URLs are mapped, gone and undecided, what the owner still has to do, and what you
could not see (Search Console, logs).
