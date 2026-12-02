// skill-shell-guard (PreSkillShellCommand, ADR-0021): a skill's load-time shell commands get shell-guard's rules.
// The event can only block, so deny, ask and confirm findings all block; safe commands run.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { git, makeRepo, runHook, tempDir, writeFile } from "./helpers.mjs";

const event = (root, command, extra = {}) => ({ hook_event_name: "PreSkillShellCommand", session_id: "s1", cwd: root, tool_name: "Bash", tool_input: { command }, command_name: "my-plugin:deploy", command_source: "plugin", invoked_by: "claude", ...extra });
const run = (root, command, extra) => runHook("skill-shell-guard.mjs", event(root, command, extra), { env: { CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: tempDir("iae-data-") } });

test("block path: a denied command exits 2 with the reason on stderr and the skill's name", () => {
  const root = tempDir();
  const r = run(root, "rm -rf /");
  assert.equal(r.status, 2);
  assert.match(r.stderr, /^\[core:skill-shell-guard\] not run by my-plugin:deploy: recursive delete of a root/);
  assert.equal(r.stdout, "");
});

test("commands shell-guard would ask about, or want typed confirmation for, are blocked: no one can be asked here", () => {
  const root = makeRepo();
  assert.equal(git(root, "branch", "--show-current"), "main");
  const push = run(root, "git push origin main");
  assert.equal(push.status, 2);
  assert.match(push.stderr, /needs the user's approval, which a skill's load-time command cannot get/);
  writeFile(root, ".claude/ideal-agentic-env.json", JSON.stringify({ guardedCommands: [{ pattern: "^flyway\\b.*\\bclean\\b", decision: "confirm", reason: "wiping a database" }] }));
  assert.equal(run(root, "flyway clean").status, 2);
  assert.equal(run(root, "cat .env").status, 2, "secret files stay unreadable");
  assert.equal(run(root, "echo x > .github/workflows/ci.yml").status, 2, "protected paths stay protected");
});

test("allow path: safe commands run with no output; core is dormant before /core:init", () => {
  const root = tempDir();
  for (const cmd of ["git status --short", "gh pr view --json title", "node --version", "ls docs"]) {
    const r = run(root, cmd);
    assert.equal(r.status, 0, cmd);
    assert.equal(r.stdout + r.stderr, "", cmd);
  }
  const dormant = tempDir("iae-plain-", { managed: false });
  assert.equal(run(dormant, "git push origin main").status, 0);
});

test("fail closed: unreadable input blocks, and hooks.json declares onFailure block for the event", () => {
  const r = runHook("skill-shell-guard.mjs", "{ not json", { env: { CLAUDE_PLUGIN_DATA: tempDir("iae-data-") } });
  assert.equal(r.status, 2);
  assert.match(r.stderr, /guard failed, blocking for safety/);
  const hooks = JSON.parse(readFileSync(new URL("../hooks.json", import.meta.url), "utf8")).hooks.PreSkillShellCommand;
  assert.equal(hooks[0].matcher, "Bash|PowerShell");
  assert.equal(hooks[0].hooks[0].onFailure, "block");
  assert.ok(!hooks[0].hooks[0].async, "the event does not allow async hooks");
});
