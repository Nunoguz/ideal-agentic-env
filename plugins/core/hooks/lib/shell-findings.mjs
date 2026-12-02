// Every finding the shell rules produce for one command: dangerous commands and project rules, secret-file reads, and
// shell writes to protected paths or merged migrations. Shared by shell-guard (tool calls) and skill-shell-guard
// (commands a skill injects as it loads).
import { spawnSync } from "node:child_process";
import { join, resolve } from "node:path";
import { checkCommand } from "./command-rules.mjs";
import { checkPath } from "./path-rules.mjs";
import { checkShellForSecrets } from "./secret-rules.mjs";
import { shellWriteTargets } from "./shell-writes.mjs";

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

export function shellFindings(command, { root, cwd, cfg }) {
  // Only a push needs the branch; skip the git call for every other command.
  const ctx = { guarded: cfg.guardedCommands, ...(typeof command === "string" && /\bpush\b/.test(command) ? { currentBranch: currentBranch(cwd || root) } : {}) };
  const writes = shellWriteTargets(command).map((t) => checkShellTarget(root, resolve(cwd || root, t), cfg));
  return [...checkCommand(command, ctx), ...checkShellForSecrets(command, cfg, root), ...writes].filter(Boolean);
}
