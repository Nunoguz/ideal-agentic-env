#!/usr/bin/env node
// PostToolUse(all), PermissionDenied, SessionEnd — fail open. Local, content-free trail of agent actions
// (SOC 2 / ISO 27001 support evidence) in .claude/audit/<YYYY-MM>.jsonl (lib/audit.mjs).
// Never records file contents or full commands. Configuration changes are recorded by config-guard.
import { appendAudit, label, toolFields } from "./lib/audit.mjs";
import { soft } from "./lib/io.mjs";
import { managedRoot } from "./lib/managed.mjs";
import { projectDir } from "./lib/paths.mjs";

await soft("audit-trail", (input) => {
  const root = managedRoot(projectDir(input));
  if (!root) return null; // dormant until /core:init (lib/managed.mjs)
  const event = input.hook_event_name ?? "PostToolUse";
  if (event === "SessionEnd") appendAudit(root, input, { event, reason: label(input.reason) });
  else if (event === "PermissionDenied")
    appendAudit(root, input, { event, ...toolFields(root, input.tool_name, input.tool_input), denied: label(input.reason) });
  else appendAudit(root, input, toolFields(root, input.tool_name, input.tool_input));
  return null;
});
