#!/usr/bin/env node
// PreToolUse(mcp__*) — fail closed. Actions that shell-guard stops or asks about get the same answer when they come
// through an MCP tool: merges, releases, deletions, secrets, deploys, destructive SQL, shell commands (ADR-0029).
import { recordGuard } from "./lib/audit.mjs";
import { loadConfig } from "./lib/config.mjs";
import { guard, strictest } from "./lib/io.mjs";
import { isManaged } from "./lib/managed.mjs";
import { checkMcp } from "./lib/mcp-rules.mjs";
import { projectDir } from "./lib/paths.mjs";
import { shellFindings } from "./lib/shell-findings.mjs";

await guard("mcp-guard", (input) => {
  const root = projectDir(input);
  if (!isManaged(root)) return null; // dormant until /core:init (lib/managed.mjs)
  const shell = (command) => shellFindings(command, { root, cwd: input.cwd || root, cfg: loadConfig(root) });
  let top = strictest(checkMcp(input.tool_name, input.tool_input, shell));
  // Typed confirmation is bound to an exact shell command, so shell-guard has to handle it.
  if (top?.decision === "confirm") top = { decision: "deny", reason: `${top.reason}; run it with the Bash tool, where the user can confirm it by typing the phrase` };
  recordGuard(input, "mcp-guard", top?.decision, top?.reason);
  return top;
});
