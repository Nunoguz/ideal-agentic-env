#!/usr/bin/env node
// PreToolUse(Bash|PowerShell) — fail closed. Dangerous commands, secret-file reads, and shell writes to
// protected paths or merged migrations (the same rules edit-guard applies to Edit and Write). Commands a guard marks
// "confirm" stay blocked until the user types the confirmation phrase (confirm-gate.mjs).
import { recordGuard } from "./lib/audit.mjs";
import { isManaged } from "./lib/managed.mjs";
import { challenge, consume, notice } from "./lib/confirm.mjs";
import { loadConfig } from "./lib/config.mjs";
import { guard, strictest } from "./lib/io.mjs";
import { projectDir } from "./lib/paths.mjs";
import { shellFindings } from "./lib/shell-findings.mjs";
import { loadState, saveState, session } from "./lib/state.mjs";

await guard("shell-guard", (input) => {
  if (!isManaged(projectDir(input))) return null; // dormant until /core:init (lib/managed.mjs)
  const command = input.tool_input?.command;
  const root = projectDir(input);
  const findings = shellFindings(command, { root, cwd: input.cwd || root, cfg: loadConfig(root) });
  const top = strictest(findings);
  if (top?.decision !== "confirm") {
    recordGuard(input, "shell-guard", top?.decision, top?.reason);
    return top;
  }
  // Typed confirmation (ADR-0019): an approval the user typed for exactly this command lets it run once, without a
  // further prompt (the phrase is a stronger check than an ask). Otherwise block and show the danger notice.
  const state = loadState(root);
  const sess = session(state, input.session_id);
  if (consume(sess, command)) {
    saveState(root, state);
    recordGuard(input, "shell-guard", "confirmed", "the user's typed phrase approved this exact command once");
    return { decision: "allow", reason: "confirmed by the user's typed phrase for this exact command" };
  }
  const reasons = [...new Set(findings.filter((f) => f.decision === "confirm").map((f) => f.reason))];
  // The audit gets the rule's reasons, never the notice: the notice quotes the command.
  recordGuard(input, "shell-guard", "confirm", reasons.join("; "));
  const code = challenge(sess, command, reasons);
  saveState(root, state);
  const n = notice(command, reasons, code);
  return { decision: "deny", reason: n.reason, systemMessage: n.systemMessage };
});
