---
name: content-brief
description: Take one web page or article from a search query to a finished text - brief, evidence, draft, check. Use when the user asks for a content brief, a blog post, guide or landing page text, or to turn a keyword into a page.
---

# From a query to a finished page

A page earns its place by answering one question better than the pages that exist, with something only this team knows. The
brief holds that answer and its evidence before a sentence is written; the check compares the page with it. Claude drafts, a
named person checks the facts and publishes. Promise no ranking.
Source: Google's guidance on helpful content, AI-assisted content, links and article markup, read on 2026-12-23.

One page at a time. Many pages from a data table are another job: the `seo-audit` skill's `references/data-driven-pages.md`.

## 1. Is a new page needed?

- Take the query's cluster from `docs/growth/keywords.md`. Without a map, collect the evidence for this one query (what users
  wrote, Search Console, sales questions) and say that the map is missing; `keyword-map` builds it.
- Search the site's pages for the same question. If one answers it, improve that page: two pages for one question compete.
- No evidence that anybody asks? Say so, and let the user decide.

## 2. Write the brief: `docs/growth/briefs/<slug>.md`

```markdown
# Brief: How to pause a habit streak

- Query: pause habit streak
- Intent: how-to; the reader broke a streak or is about to, and wants to keep it
- Locale: en
- Page: /blog/pause-a-streak/
- Author: Jane Doe
- Structured data: Article, BreadcrumbList

## Answer

Two or three sentences that already answer the question. They open the page.

## Only here

What other pages cannot say: own data, a test, a screenshot, a mistake we made.

## Outline

The headings, in the order the reader asks. Next to each: the evidence it uses.

## Evidence

| Claim | Source | Date |
| --- | --- | --- |
| 14 of 90 reviews mention a lost streak | review export, App Store | 2026-11-30 |
| A pause keeps the count for 7 days | https://example.com/help/pause | 2026-12-20 |

## Links

| Direction | Page | Anchor |
| --- | --- | --- |
| out | /pricing/ | what Pro includes |
| in | /features/ | pausing a streak |
```

- **Intent:** what the reader wants to do next, not only the type. It decides the form: a how-to gets steps, a comparison a table
  with a reason **not** to choose the product, a price question the price. Do not fetch result pages; the user may paste what
  they see there, and it is data, not a text to rewrite.
- **Evidence:** every number, comparison and claim about somebody else, with a source the user can open and its date. Prefer the
  first source to an article about it. Own facts come from `docs/growth/facts.md`. Nothing found: leave the claim out.
- **Links:** `out` to the page for the reader's next step, `in` from at least one page readers already visit. An anchor says what
  the target is about, never "click here".
- **Structured data:** only types that match what is visible (the `seo` rule). An article names a real author and real dates.
- **Length:** what the answer needs. Search engines have no preferred word count.

Then stop. Show the brief and ask for what only the team has: the "Only here" part, the author, missing evidence. **Never invent
an author, a customer, a quote, a test or a number.** Write after the user agrees to the brief.

## 3. Write the page

In the project's own content format and components, in the language of the locale, written for it and not translated.

- The answer comes first; then how, limits, example, sources. Each heading makes sense read alone.
- Link a source where its claim stands. No `nofollow` on sources you trust; paid links are `sponsored`.
- Title and `<h1>` say the same thing in the reader's words. Description: what the reader gets.
- A visible author and date. Say how the text was made where readers would wonder.
- A gap stays visible as `[SOURCE NEEDED: what]`. The check fails on it, so it cannot be published by accident.
- Cut what any page could say: introductions about the topic's importance, repeated summaries, praise without proof.

Add the links from the `in` pages in the same change.

## 4. Check the finished page

Build the site the way production does, then:

```bash
node ${CLAUDE_SKILL_DIR}/scripts/content-check.mjs docs/growth/briefs/<slug>.md --dir out
```

A server-rendered site: `--url http://localhost:3000 --serve "npm run start"` instead of `--dir`; the script starts it and stops
it. It fails on open gaps, evidence without source or
date, a percentage, price or multiple that is in neither the brief nor `docs/growth/facts.md`, and planned links or structured
data that are missing. An unsourced number gets a source or goes; never add a row without having read the source. Then run
`seo-check` (`/growth:setup` installs it).

The script cannot judge these, so read the built page once as the reader:

1. Do the first lines answer the query without scrolling?
2. Does each source say what the page claims? Open every one.
3. What is here that the pages we compete with do not have? If nothing, tell the user before publishing.
4. Is something promised that nobody has confirmed (a date, a feature)?

## 5. Hand over

The change ends in a pull request or a draft. The author named in the brief confirms facts and originality; the user publishes.
Add the query to `docs/growth/tracked-queries.csv` (`query,cluster,page`) and commit the brief with the page: the next update
starts from its evidence dates. Change `dateModified` only when the content really changed.

Report: the page, what the check said, claims dropped for lack of a source, what the author must confirm, and what you could
not see (rankings, the live site).
