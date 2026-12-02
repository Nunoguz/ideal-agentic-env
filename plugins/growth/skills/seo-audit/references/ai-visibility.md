# AI-answer visibility

Verified on 2026-12-02. AI answer engines (Google's AI Overviews and AI Mode, ChatGPT search, Perplexity, Gemini,
Copilot, Claude) cite pages they can crawl and that answer the question clearly. Nothing here guarantees a citation.

## What moves visibility

| Practice | Evidence |
| --- | --- |
| Be indexed and snippet-eligible in Google; allow each engine's search crawler (`seo-facts.md`). | Official (Google, OpenAI) |
| Rank in Bing: ChatGPT search citations largely overlap Bing's top organic results. | Measured (vendor studies, 2026) |
| Add statistics, quotations and sources to the text; keyword stuffing does not help. | Peer-reviewed (GEO paper, KDD 2024) and vendor studies |
| Answer first, then method, limits and examples; a visible author and date; update important pages. | Consistent with the above; Google's people-first content guidance |
| Be present where engines look: Reddit, YouTube and Wikipedia are among the most cited domains, with a volatile share. Participate honestly, with disclosed affiliation. | Measured (vendor studies, 2026) |
| Keep facts consistent everywhere (below). | Practitioner consensus |

Do not expect one engine's result to predict another's: in vendor studies only about 11% of cited domains overlapped
between ChatGPT and Perplexity for the same query.

Not levers: `llms.txt` (no measured effect on citations; most such files are never requested), special markup or
"AI text files", structured data for AI, mass-generated query-variant pages (spam).

## Entity consistency

Keep one canonical facts file, `docs/growth/facts.md`:

```markdown
# Facts (updated YYYY-MM-DD)

- Name: Habitly
- Category: habit tracker app
- What it does: one sentence, no superlatives
- Platforms: iOS, Android, web
- Pricing: free for three habits; Pro $4 a month or $36 a year (checked YYYY-MM-DD)
- Integrations: Apple Health, Google Fit
- Limits: no team accounts; no offline sync on web
- Official profiles: App Store URL, Play URL, GitHub, LinkedIn
```

Render it as an about or facts page, mirror it in `Organization` JSON-LD with `sameAs` to the official profiles, and
use the same facts in store listings and directory profiles. When a fact changes, change it everywhere in one pull
request.

## The prompt panel (`docs/growth/ai-panel.md`)

1. **Questions:** 10-30 of the customers' real questions, taken from support tickets, sales calls, reviews and site
   search: problem questions ("how do I stop breaking my streak"), comparisons ("Habitly vs X"), and category
   questions ("best habit tracker for runners"). Keep the set fixed so runs compare.
2. **Runs:** the user asks each question in each engine they care about, logged out or in a clean profile, and pastes
   the answer or fills the row. Claude never queries other assistants automatically.
3. **Log, one row per question, engine and run:**

   | Date | Engine | Question | Mentioned | Framing | Cited URLs | Wrong facts |
   | --- | --- | --- | --- | --- | --- | --- |
   | 2026-12-02 | ChatGPT search | best habit tracker for runners | no | | example-review-site.com/... | |

4. **Analysis:** which questions mention the product, which competitors and sources get cited instead, and which
   cited pages state wrong facts. Fix your own pages first; for third-party pages, the owner decides whether to ask for
   a correction. Repeat monthly; answers are volatile, so look at trends across runs, never at one answer.

## AI referral traffic

Segment analytics sessions whose referrer is an AI engine, so their behaviour and conversion can be compared:
`chatgpt.com`, `perplexity.ai`, `gemini.google.com`, `copilot.microsoft.com`, `claude.ai`, and peers as they appear.
Many AI clicks arrive without a referrer, so treat the segment as a lower bound. Search Console's generative AI report
covers Google's own AI features.
