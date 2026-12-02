#!/usr/bin/env node
// PreToolUse(Bash|PowerShell) — fail closed. Dangerous commands, secret-file reads, and shell writes to
// protected paths or merged migrations (the same rules edit-guard applies to Edit and Write). Commands a guard marks
// "confirm" stay blocked until the user types the confirmation phrase (confirm-gate.mjs).
import { isManaged } from "./lib/managed.mjs";
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { checkCommand } from "./lib/command-rules.mjs";
import { loadConfig } from "./lib/config.mjs";
import { challenge, consume, notice } from "./lib/confirm.mjs";
import { guard, strictest } from "./lib/io.mjs";
import { checkPath } from "./lib/path-rules.mjs";
import { projectDir } from "./lib/paths.mjs";
import { checkShellForSecrets } from "./lib/secret-rules.mjs";
import { shellWriteTargets } from "./lib/shell-writes.mjs";
import { loadState, saveState, session } from "./lib/state.mjs";

/** Current branch of `dir`, or null (detached HEAD, not a repo, git missing). */
function currentBranch(dir) {
  const r = spawnSync("git", ["-C", dir, "rev-parse", "--abbrev-ref", "HEAD"], { encoding: "utf8", windowsHide: true, timeout: 5000 });
  const name = r.status === 0 ? r.stdout.trim() : "";
  return name && name !== "HEAD" ? name : null;
}

/** A shell target may be a file or a directory (`rm -r .github`, `cp x .claude`): check both readings. */
function checkShellTarget(root, abs, cfg) {
  const direct = checkPath(root, abs, cfg);
  if (direct) return direct;
  const inside = checkPath(root, join(abs, "*"), cfg);
  return inside && { ...inside, reason: inside.reason.replace("/* ", "/ ") };
}

await guard("shell-guard", (input) => {
  if (!isManaged(projectDir(input))) return null; // dormant until /core:init (lib/managed.mjs)
  const command = input.tool_input?.command;
  const root = projectDir(input);
  const cfg = loadConfig(root);
  // Only a push needs the branch; skip the git call for every other command.
  const ctx = { guarded: cfg.guardedCommands, ...(typeof command === "string" && /\bpush\b/.test(command) ? { currentBranch: currentBranch(input.cwd || root) } : {}) };
  const cwd = input.cwd || root;
  const writes = shellWriteTargets(command).map((t) => checkShellTarget(root, resolve(cwd, t), cfg));
  const findings = [...checkCommand(command, ctx), ...checkShellForSecrets(command, cfg, root), ...writes].filter(Boolean);
  const top = strictest(findings);
  if (top?.decision !== "confirm") return top;
  // Typed confirmation (ADR-0019): an approval the user typed for exactly this command lets it run once, without a
  // further prompt (the phrase is a stronger check than an ask). Otherwise block and show the danger notice.
  const state = loadState(root);
  const sess = session(state, input.session_id);
  if (consume(sess, command)) {
    saveState(root, state);
    return { decision: "allow", reason: "confirmed by the user's typed phrase for this exact command" };
  }
  const reasons = [...new Set(findings.filter((f) => f.decision === "confirm").map((f) => f.reason))];
  const code = challenge(sess, command, reasons);
  saveState(root, state);
  const n = notice(command, reasons, code);
  return { decision: "deny", reason: n.reason, systemMessage: n.systemMessage };
});
