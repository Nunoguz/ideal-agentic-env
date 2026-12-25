// Open entries of docs/ENV_REQUESTS.md (written by the env-request skill): "## <date> — <area>" sections
// whose "**Status:**" line says open. The owner sees them at the start of every session.
import { existsSync, readFileSync } from "node:fs";
import { join } from "node:path";

export function openEnvRequests(root) {
  const file = join(root, "docs", "ENV_REQUESTS.md");
  if (!existsSync(file)) return [];
  const open = [];
  for (const section of readFileSync(file, "utf8").split(/^## /m).slice(1)) {
    const title = section.split("\n")[0].trim();
    if (/^\W*\**status:?\**\s*open\b/im.test(section)) open.push(title);
  }
  return open;
}
