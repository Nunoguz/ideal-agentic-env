import type { MetadataRoute } from "next";
import { ORIGIN } from "./site";

export const dynamic = "force-static";
export default function sitemap(): MetadataRoute.Sitemap {
  return ["/", "/features/", "/blog/pause-a-streak/"].map((path) => ({ url: ORIGIN + path, lastModified: "2026-12-20" }));
}
