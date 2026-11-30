// The project's most recently changed plan files (docs/plans/*.md, written by /core:plan).
import { existsSync, readdirSync, statSync } from "node:fs";
import { join } from "node:path";

export function recentPlans(root, limit = 3) {
  const dir = join(root, "docs", "plans");
  if (!existsSync(dir)) return [];
  return readdirSync(dir)
    .filter((f) => f.endsWith(".md") && f.toLowerCase() !== "readme.md")
    .map((f) => ({ f, t: statSync(join(dir, f)).mtimeMs }))
    .sort((a, b) => b.t - a.t)
    .slice(0, limit)
    .map((x) => `docs/plans/${x.f}`);
}
