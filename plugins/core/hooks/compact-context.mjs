#!/usr/bin/env node
// PreCompact — fail open. Plain stdout from a PreCompact hook becomes instructions for the compaction summary.
// It asks the summary to keep what core's working method depends on: the active plan and its verified slices,
// failing checks, and which approvals were given for which action (constitution law 11: an approval never
// carries over). After compaction, SessionStart (source "compact") injects the constitution and status again.
import { readInput } from "./lib/io.mjs";
import { managedRoot } from "./lib/managed.mjs";
import { projectDir } from "./lib/paths.mjs";
import { recentPlans } from "./lib/plans.mjs";

function instructions(plans) {
  return [
    "Keep these in the summary, with exact paths and commands:",
    `- The plan or issue being worked on${plans.length ? ` (recent plans: ${plans.join(", ")})` : ""}, which slices are done and verified, and which is next.`,
    "- Checks that are failing now, with the command that shows the failure.",
    "- Each approval the user gave and the single action it covered. Approvals do not carry over to new actions.",
    "- Decisions and assumptions stated to the user, and anything reported as not verified.",
    "- Files changed in this session that are not committed yet.",
  ].join("\n");
}

try {
  const input = await readInput();
  const root = managedRoot(projectDir(input));
  if (root) process.stdout.write(instructions(recentPlans(root)));
} catch (err) {
  process.stderr.write(`[core:compact-context] skipped after error: ${err?.message ?? err}\n`);
}
process.exitCode = 0;
