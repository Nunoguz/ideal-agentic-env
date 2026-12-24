# Crawl logs and IndexNow

## Read the log

An access log is the only place that shows what every crawler really requested; Search Console shows Google's side only, as a
summary.

1. **Find the log.** nginx and Apache: `/var/log/nginx/access.log*`, `/var/log/apache2/access.log*`, in the "combined" format (the
   "common" format has no user agent). Caddy and Traefik: the JSON access log, which both write only when it is switched on. Behind a
   CDN most requests never reach the server: use the CDN's own bot report, or say that the picture is partial.
2. **Keep it private.** IP addresses are personal data (KVKK, GDPR). Run the script where the log is, or copy the log to a git-ignored
   folder and delete it afterwards. Never paste log lines into the chat, an issue or a commit. The report holds no address.
3. **Run it** on at least two weeks:
   `node .github/scripts/crawl-log.mjs /var/log/nginx --sitemap https://example.com/sitemap.xml --verify`.
   `--verify` sends the addresses of claimed crawlers to the DNS resolver; it is slower and finds impostors. A server that logs its
   own proxy's address cannot verify anything: fix the logged address first.

## Act on the report

| What it shows | Do |
| --- | --- |
| Server errors | Fix first: crawlers slow down on a failing site. |
| Refused search crawlers | Look for a firewall, bot protection or rate limit rule. A blocked AI **search** crawler means no citations there. |
| Missing pages | Search the site and the sitemap for the link. A page with a successor gets one permanent redirect. Requests for `/wp-login.php` and the like come from scanners that copy a crawler's name: `--verify` removes them. |
| Redirects | Update links and the sitemap to the final address. |
| Parameters | Stop linking to sort, filter and session addresses, or block the pattern in `robots.txt`. Do not block a pattern that pages in search use. |
| Sitemap pages nobody asked for | New pages need days. Older ones need an internal link from a page that is crawled often, or are not worth a place in the sitemap. |
| A training crawler that is blocked but comes | Check `robots.txt` for that name; if it is right, the name may be copied. |

Compare two reports of the same length before saying that something improved. More crawling is not a better ranking.

## Announce changed pages (IndexNow)

For Bing, Yandex, Naver, Seznam, Yep and others; Google does not take part. Worth it for sites whose pages change often.

1. Once: `node .github/scripts/indexnow.mjs --new-key public` writes a key file into the folder the site serves as it is. Commit and
   deploy it. The key only proves that the site is yours.
2. After a deploy: `node .github/scripts/indexnow.mjs --sitemap https://example.com/sitemap.xml --since <last deploy date>` lists what
   it would announce. This works only if `lastmod` is honest; name removed or redirected pages as arguments.
3. Show the list and ask. After a yes, the same command with `--send`. A 200 or 202 means received, not crawled.

To automate it, the owner adds that command with `--send` as the last step of the production deploy job, never to previews or pull
requests. That one line in a reviewed workflow is then the standing yes.
