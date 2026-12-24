# Local, product, image, video and news search

Each of these has its own entry conditions besides ordinary SEO. Read only the part that fits the site; most sites need one or none.
Sources are Google's own pages, read on 2026-12-24 unless a row says otherwise; re-check a fact older than 90 days.

`seo-check` already fails on markup that lacks a required property. It cannot see a Business Profile, a Merchant Center account or whether a
result appears.

## Local: a place, or a service that comes to the customer

Local results depend on relevance (how complete and exact the profile is), distance, and how well known the place is (links and reviews
count). Nobody can buy a better place.

1. **The Google Business Profile comes first,** and only the owner can create and verify it. One profile per place; the name as it stands on the
   door, without keywords or a city added. A post box or an office that is only a mailing address is not eligible. A business that visits its
   customers sets a service area instead of an address, about two hours of driving at most.
2. **The site says the same:** name, address, phone, opening hours, in text on the page and as `LocalBusiness` with the most specific type
   (`Dentist`, not `LocalBusiness`). `docs/growth/facts.md` is the source for all of them.
3. **Several places:** one page each, with what differs there (address, hours, team, photos, how to get there), linked from a list. A page per
   town where the business has no place is a doorway page: do not build it.
4. **Reviews:** ask every customer in the same way, answer them, and never buy, filter or reward them. Do not mark up reviews of the own
   business on its own site as stars: Google does not show them.
5. **Other maps:** Bing Places and Apple Business Connect take the same facts (not re-read).

## Products: a shop

1. **One page per product with its own address,** price, currency and availability in the HTML, and `Product` with `offers`. For the richer
   merchant results also shipping, returns, `gtin` or `mpn` and `brand`, all true and visible.
2. **Variants** (size, colour): `ProductGroup` with `variesBy`, `hasVariant` and `productGroupID`. Each variant that people search for has an address
   that opens it selected.
3. **Merchant Center** is a second way in besides markup, with a product feed. The account, its verification and shipping rules are the
   owner's. Price and availability must be the same in the feed, on the page and in the markup.
4. **Lists:** page 2 and later are real links (`<a href="?page=2">`) with their own canonical. Google does not click "Load more", and has
   stopped using `rel="next"`. Filters follow the rule on parameters.
5. **Sold out:** keep the page with `OutOfStock` and alternatives. Gone for good: 404 or 410, or one redirect to a true successor.

## Images

1. Real `<img src>` elements, in `<picture>` or with `srcset` when needed, always with a `src`. Images from CSS are not indexed.
2. The text around the picture, its caption, the page's title and the `alt` say what it shows. A file name of words helps a little.
3. Which picture stands for the page: `primaryImageOfPage` or `og:image`, large, relevant, no logo and no text-only picture.
4. Pictures that scripts load late go into an image sitemap. A CDN on another host is allowed there.
5. The same picture keeps the same address, or the browser and Google load it again.

## Video

1. **A watch page:** one page whose main purpose is this one video, with its own title and description. A video in the middle of an article
   plays, but does not appear as a video result.
2. The page must be indexed and do well in Search by itself first; markup does not replace that.
3. `VideoObject` with `name`, `thumbnailUrl`, `uploadDate`, and `contentUrl` or `embedUrl`. Addresses of the thumbnail and the file stay the same:
   signed addresses that expire make the video disappear.
4. A transcript on the page helps people and makes the content findable. Chapters: `Clip`, or times in the description on YouTube.
5. Hosted elsewhere (YouTube), the platform's page usually ranks instead of yours. Decide which one you want. Load the player only after a click
   when it sets cookies.

## News

Only for sites that publish news regularly.

1. No application is needed: Google finds news by itself, under its news policies. What it looks for is visible: who writes, who publishes,
   how to reach them, dates, corrections.
2. **News sitemap:** only articles of the last two days, at most 1,000 per file, updated in place when an article appears.
3. **Dates:** one visible date and time per article, the same in `datePublished` and `dateModified`, with a time zone. A changed date without a
   real change harms trust.
4. `Article` or `NewsArticle` with a large picture; `max-image-preview:large` in the robots meta for Discover.

## Measure

Search Console has the search types web, image, video and news in the Performance report: export the one that matters, or
`gsc-fetch.mjs --type image`. Keep each type in its own folder: positions of different types cannot be compared. The Business Profile and
Merchant Center have reports of their own.
