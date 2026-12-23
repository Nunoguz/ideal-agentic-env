import { JsonLd } from "../../json-ld";
import { ORIGIN, pageMetadata } from "../../site";

const path = "/blog/pause-a-streak/";
export const metadata = pageMetadata(path, "How to pause a habit streak", "Pause a streak before a break and the count stays for a week. How to do it, when it does not help, and what we saw in our reviews.");

export default function Post() {
  return (
    <article>
      <JsonLd
        data={{
          "@context": "https://schema.org",
          "@graph": [
            { "@type": "Article", headline: "How to pause a habit streak", author: { "@type": "Person", name: "Jane Doe" }, datePublished: "2026-12-20T09:00:00Z", dateModified: "2026-12-20T09:00:00Z" },
            { "@type": "BreadcrumbList", itemListElement: [{ "@type": "ListItem", position: 1, name: "Home", item: `${ORIGIN}/` }, { "@type": "ListItem", position: 2, name: "How to pause a habit streak", item: ORIGIN + path }] },
          ],
        }}
      />
      <h1>How to pause a habit streak</h1>
      <p>Open the habit, choose Pause, and pick the day you come back. The count stays as it is for {7} days.</p>
      <p>By Jane Doe, <time dateTime="2026-12-20">20 December 2026</time></p>
      <h2>Why it is there</h2>
      <p>In our reviews, {14} of 90 mention a lost streak. The pause is <a href="https://habitly.example/features/">part of the free plan</a>.</p>
    </article>
  );
}
