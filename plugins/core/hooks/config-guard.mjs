#!/usr/bin/env node
// ConfigChange — fail closed. Constitution law 12: never disable a check or hook to get unblocked. A settings
// change made during a session that turns off every hook (`disableAllHooks`) or disables core in the project's
// settings does not take effect in this session (ADR-0014). Claude Code shows no message for a blocked change,
// so the block is written to the audit trail; the change applies when a new session starts. Every config
// change in a set-up project is recorded, blocked or not. Managed policy changes cannot be blocked.
import { readFileSync } from "node:fs";
import { appendAudit, auditPath } from "./lib/audit.mjs";
import { readInput, write } from "./lib/io.mjs";
import { managedRoot } from "./lib/managed.mjs";
import { projectDir } from "./lib/paths.mjs";

const CORE_KEY = "core@ideal-agentic-env";
// enabledPlugins at user scope is overridden by the project's own settings, so only these can disable core here.
const PROJECT_SOURCES = new Set(["project_settings", "local_settings"]);

/** Why this change must not take effect, or null. `settings` is the changed file's parsed JSON. */
function blockReason(source, settings) {
  if (!settings || typeof settings !== "object") return null;
  if (settings.disableAllHooks === true && source !== "policy_settings")
    return "disableAllHooks would turn off core's safety hooks for this session";
  if (PROJECT_SOURCES.has(source) && settings.enabledPlugins?.[CORE_KEY] === false)
    return "disabling core would turn off the constitution and the safety hooks for this session";
  return null;
}

function readSettings(file) {
  try {
    return JSON.parse(readFileSync(file, "utf8"));
  } catch {
    return null; // missing or invalid JSON: Claude Code reports and ignores an invalid settings file itself
  }
}

try {
  const input = await readInput();
  const root = managedRoot(projectDir(input));
  if (root) {
    const source = typeof input.source === "string" ? input.source : null;
    const file = typeof input.file_path === "string" ? input.file_path : null;
    const reason = file ? blockReason(source, readSettings(file)) : null;
    try {
      appendAudit(root, input, { event: "ConfigChange", source, path: file ? auditPath(root, file) : null, ...(reason && { blocked: reason }) });
    } catch {
      /* the audit trail is evidence, not the control: a write failure never changes the decision */
    }
    if (reason) write({ decision: "block", reason: `[core:config-guard] ${reason}. Start a new session to apply it.` });
  }
} catch (err) {
  write({ decision: "block", reason: `[core:config-guard] guard failed, blocking for safety: ${err?.message ?? err}` });
}
process.exitCode = 0;
