#!/usr/bin/env node
// PreSkillShellCommand(Bash|PowerShell) — fail closed (onFailure: block, and a crash exits 2). A skill or command can
// inject shell commands that run as it loads; PreToolUse hooks never see them (ADR-0021). This applies shell-guard's
// rules to them. The event can block a command but cannot ask the user, so anything shell-guard would ask about or
// want typed confirmation for is blocked here too: Claude runs it as a normal command instead, where the user is asked.
import { recordGuard } from "./lib/audit.mjs";
import { loadConfig } from "./lib/config.mjs";
import { readInput, strictest } from "./lib/io.mjs";
import { isManaged } from "./lib/managed.mjs";
import { projectDir } from "./lib/paths.mjs";
import { pluginName } from "./lib/plugin.mjs";
import { shellFindings } from "./lib/shell-findings.mjs";

const block = (reason) => {
  process.stderr.write(`[${pluginName()}:skill-shell-guard] ${reason}\n`);
  process.exitCode = 2;
};

try {
  const input = await readInput();
  const root = projectDir(input);
  if (isManaged(root)) {
    const command = input.tool_input?.command;
    const top = strictest(shellFindings(command, { root, cwd: input.cwd || root, cfg: loadConfig(root) }));
    if (top) {
      const where = input.command_name ? ` by ${input.command_name}` : "";
      const why = top.decision === "deny" ? top.reason : `${top.reason}; it needs the user's approval, which a skill's load-time command cannot get`;
      recordGuard({ tool_name: "Bash", ...input }, "skill-shell-guard", "block", why, input.command_name ? { skill: String(input.command_name).slice(0, 80) } : {});
      block(`not run${where}: ${why}. If it is really needed, run it as a normal command so the user is asked.`);
    }
  }
} catch (err) {
  block(`guard failed, blocking for safety: ${err?.message ?? err}`);
}
