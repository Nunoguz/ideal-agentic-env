// The local audit trail: .claude/audit/<YYYY-MM>.jsonl in the project (SOC 2 / ISO 27001 support evidence).
// Entries are content-free: tool, project-relative path, program names and a command hash, never file contents
// or full commands. Written by audit-trail (tool calls, denials, session end), config-guard (config changes) and the
// guards (shell-guard, skill-shell-guard, edit-guard, read-guard: what they stopped or asked about, and why).
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { managedRoot } from "./managed.mjs";
import { isOutside, projectDir, relPosix } from "./paths.mjs";
import { splitSegments } from "./shell.mjs";
import { sha } from "./state.mjs";

/** A project-relative POSIX path, or "<outside-project>" so absolute paths outside the project never land in git. */
export function auditPath(root, file) {
  const rel = relPosix(root, file);
  return isOutside(rel) ? "<outside-project>" : rel;
}

/** The content-free summary of one tool call: path, programs and command hash, or URL host. */
export function toolFields(root, toolName, toolInput) {
  const ti = toolInput ?? {};
  const out = { tool: toolName ?? null };
  const file = ti.file_path ?? ti.notebook_path;
  if (file) out.path = auditPath(root, file);
  if (typeof ti.command === "string") {
    out.programs = [...new Set(splitSegments(ti.command).map((s) => s.program).filter(Boolean))];
    out.command_sha = sha(ti.command, 16);
  }
  if (typeof ti.url === "string") {
    try {
      out.host = new URL(ti.url).host;
    } catch {
      /* not a URL */
    }
  }
  return out;
}

/** Short, single-line label text (denial reasons, end reasons); never a free-form payload. */
export const label = (value, max = 120) => (typeof value === "string" ? value.replace(/\s+/g, " ").trim().slice(0, max) : null);

/** The model that acted, when Claude Code sends it (2.1.345: tool, permission and Stop hooks); a short label or null. */
export function modelOf(input) {
  const m = input?.model;
  return label(typeof m === "string" ? m : (m?.id ?? m?.display_name), 80);
}

// An absolute path inside a reason (POSIX or Windows), not one that only follows a word, a dot or a tilde.
const ABS_PATH = /(?<![\w.~-])(?:[A-Za-z]:[\\/]|\/)[^\s;,()"'`]*/g;

/** A guard's reason as an audit label: absolute paths become project-relative or "<outside-project>"; one short line. */
export const guardReason = (root, reason) =>
  label(
    String(reason ?? "").replace(ABS_PATH, (p) => {
      const rel = auditPath(root, p);
      return /^(?:[A-Za-z]:|\/)/.test(rel) ? "<outside-project>" : rel; // another platform's absolute path stays out too
    }),
  );

/**
 * Records what a guard decided about a tool call it did not simply allow (deny, ask, confirm, block, or a typed
 * confirmation that let it run once): the guard, the decision, the path or programs, and the reason. Never throws and
 * never changes the decision: the audit trail is evidence, not the control.
 */
export function recordGuard(input, hook, decision, reason, extra = {}) {
  if (!decision || decision === "allow") return null;
  try {
    const root = managedRoot(projectDir(input));
    if (!root) return null;
    return appendAudit(root, input, {
      event: input.hook_event_name ?? "PreToolUse",
      guard: hook,
      decision,
      ...toolFields(root, input.tool_name, input.tool_input),
      ...extra,
      reason: guardReason(root, reason),
    });
  } catch {
    return null;
  }
}

export function appendAudit(root, input, fields) {
  const model = modelOf(input);
  const entry = { ts: new Date().toISOString(), session: input.session_id ?? null, ...(model ? { model } : {}), ...fields };
  const dir = join(root, ".claude", "audit");
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, `${entry.ts.slice(0, 7)}.jsonl`), `${JSON.stringify(entry)}\n`);
  return entry;
}
