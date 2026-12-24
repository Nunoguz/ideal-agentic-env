import type { MetadataRoute } from "next";
import { ORIGIN } from "./site";

export const dynamic = "force-static";
export default function robots(): MetadataRoute.Robots {
  return {
    rules: [
      { userAgent: ["GPTBot", "ClaudeBot", "Google-Extended", "Applebot-Extended", "CCBot"], disallow: "/" },
      { userAgent: "*", allow: "/" },
    ],
    sitemap: `${ORIGIN}/sitemap.xml`,
  };
}
