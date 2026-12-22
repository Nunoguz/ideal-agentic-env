// End of support for the runtimes and frameworks the stack plugins name, so setup can say when a project declares one
// that no longer gets security fixes. Setup makes no network call, so the dates live here: check them against SOURCE
// when a new line ships, and update CHECKED.
// Shared file: the source of truth is shared/support.mjs in the marketplace repo (npm run sync).

import { join } from "node:path";
import { readText } from "./scaffold-lib.mjs";

export const SOURCE = "https://endoflife.date";
export const CHECKED = "2026-12-22";
const SOON_DAYS = 90;

export const PRODUCTS = {
  dotnet: {
    label: ".NET",
    target: "10",
    ends: { 3: "2022-12-13", 5: "2022-05-10", 6: "2024-11-12", 7: "2024-05-14", 8: "2026-11-10", 9: "2026-11-10", 10: "2028-11-14", 11: "2028-11-14" },
  },
  // Free (open source) support; a commercial contract runs longer.
  "spring-boot": {
    label: "Spring Boot",
    target: "4.1",
    ends: { 2.7: "2023-06-30", "3.0": "2023-12-31", 3.1: "2024-06-30", 3.2: "2024-12-31", 3.3: "2025-06-30", 3.4: "2025-12-31", 3.5: "2026-06-30", "4.0": "2026-12-31", 4.1: "2027-07-31", 4.2: "2027-12-31" },
  },
  node: {
    label: "Node.js",
    target: "24",
    ends: { 16: "2023-09-11", 18: "2025-04-30", 19: "2023-06-01", 20: "2026-04-30", 21: "2024-06-01", 22: "2027-04-30", 23: "2025-06-01", 24: "2028-04-30", 25: "2026-06-01", 26: "2029-04-30" },
  },
};

const stripXml = (t) => t.replace(/<!--[\s\S]*?-->/g, "");
const minor = (v) => /^(\d+\.\d+)/.exec(v ?? "")?.[1] ?? null;

/** What a file declares, per product: a cycle ("8", "3.5", "20") or null. */
const READERS = {
  dotnet: {
    match: /(^|\/)([^/]+\.(cs|fs)proj|Directory\.Build\.props)$/,
    read(text) {
      const tfms = /<TargetFrameworks?>([^<]*)</.exec(stripXml(text))?.[1] ?? "";
      // A library may target an old framework next to a supported one: the newest target counts.
      const majors = [...tfms.matchAll(/\bnet(?:coreapp)?(\d+)\.\d/g)].map((m) => Number(m[1]));
      return majors.length ? String(Math.max(...majors)) : null;
    },
  },
  "spring-boot": {
    match: /(^|\/)(pom\.xml|build\.gradle(\.kts)?|gradle\/libs\.versions\.toml)$/,
    read(text, file) {
      if (file.endsWith("pom.xml")) {
        const xml = stripXml(text);
        const block = [...xml.matchAll(/<(parent|dependency)>([\s\S]*?)<\/\1>/g)].map((m) => m[2]).find((b) => /<artifactId>\s*spring-boot-(starter-parent|dependencies)\s*</.test(b));
        const version = /<version>\s*([^<\s]+)/.exec(block ?? "")?.[1];
        const property = /^\$\{([\w.-]+)\}$/.exec(version ?? "")?.[1];
        return minor(property ? xml.split(`<${property}>`)[1]?.trim() : version);
      }
      if (file.endsWith(".toml")) return minor(/^\s*spring-?boot\s*=\s*["']([^"']+)/im.exec(text)?.[1]);
      return minor(/org\.springframework\.boot["']\s*\)?\s*version\s*\(?\s*["']([^"']+)/.exec(text)?.[1]);
    },
  },
  node: {
    match: /(^|\/)(\.nvmrc|\.node-version|Dockerfile[^/]*|[^/]+\.Dockerfile)$/,
    read(text, file) {
      if (!/dockerfile/i.test(file)) return /^\s*v?(\d+)/.exec(text)?.[1] ?? null;
      const majors = [...text.matchAll(/^\s*FROM\s+(?:--platform=\S+\s+)?(?:docker\.io\/)?(?:library\/)?node:(\d+)/gim)].map((m) => Number(m[1]));
      return majors.length ? String(Math.min(...majors)) : null;
    },
  },
};

/** One note per product and version whose support has ended, or ends within 90 days. `today` is YYYY-MM-DD. */
export function supportNotes(ctx, products = [], today = new Date().toISOString().slice(0, 10)) {
  const out = [];
  const soon = new Date(Date.parse(today) + SOON_DAYS * 86400000).toISOString().slice(0, 10);
  for (const name of products) {
    const { label, target, ends } = PRODUCTS[name];
    const { match, read } = READERS[name];
    const found = new Map();
    for (const file of ctx.files.filter((f) => match.test(f))) {
      const cycle = read(readText(join(ctx.root, file)), file);
      if (cycle && ends[cycle] && ends[cycle] <= soon) found.set(cycle, [...(found.get(cycle) ?? []), file]);
    }
    for (const [cycle, files] of found) {
      const where = files.length > 3 ? `${files.slice(0, 3).join(", ")} and ${files.length - 3} more` : files.join(", ");
      const state = ends[cycle] < today ? `has had no free security fixes since ${ends[cycle]}` : `stops getting free security fixes on ${ends[cycle]}`;
      out.push(`${label} ${cycle} (${where}) ${state}; plan the move to ${label} ${target} or newer as its own change (dates checked ${CHECKED}, ${SOURCE})`);
    }
  }
  return out;
}
