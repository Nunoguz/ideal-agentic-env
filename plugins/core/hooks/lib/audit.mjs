// The local audit trail: .claude/audit/<YYYY-MM>.jsonl in the project (SOC 2 / ISO 27001 support evidence).
// Entries are content-free: tool, project-relative path, program names and a command hash, never file contents
// or full commands. Written by audit-trail (tool calls, denials, session end) and config-guard (config changes).
import { appendFileSync, mkdirSync } from "node:fs";
import { join } from "node:path";
import { isOutside, relPosix } from "./paths.mjs";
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

export function appendAudit(root, input, fields) {
  const model = modelOf(input);
  const entry = { ts: new Date().toISOString(), session: input.session_id ?? null, ...(model ? { model } : {}), ...fields };
  const dir = join(root, ".claude", "audit");
  mkdirSync(dir, { recursive: true });
  appendFileSync(join(dir, `${entry.ts.slice(0, 7)}.jsonl`), `${JSON.stringify(entry)}\n`);
  return entry;
}
