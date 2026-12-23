import type { ReactNode } from "react";
import { JsonLd } from "./json-ld";
import { ORIGIN } from "./site";
import "./tokens.css";
import "./site.css";

export default function Layout({ children }: { children: ReactNode }) {
  return (
    <html lang="en">
      <body>
        <JsonLd data={{ "@context": "https://schema.org", "@type": "Organization", name: "Habitly", url: `${ORIGIN}/` }} />
        <nav aria-label="Main">
          <a href="/">Home</a> <a href="/features/">Features</a>
        </nav>
        <main>{children}</main>
      </body>
    </html>
  );
}
