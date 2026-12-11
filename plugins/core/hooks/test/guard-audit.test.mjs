// The guards record what they stopped or asked about in the audit trail (SOC 2 / ISO 27001 evidence): the guard, the
// decision, the path or programs and the reason, never the full command, the danger notice or a path outside the
// project. Writing the row never changes the decision.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { join } from "node:path";
import { decisionOf, makeRepo, runHook, tempDir, writeFile } from "./helpers.mjs";

const env = (root) => ({ CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: tempDir("iae-data-") });
const rows = (root) => {
  const dir = join(root, ".claude", "audit");
  if (!existsSync(dir)) return [];
  return readdirSync(dir).flatMap((f) => readFileSync(join(dir, f), "utf8").trim().split("\n").filter(Boolean).map((l) => JSON.parse(l)));
};
const bash = (root, command, e = env(root)) => runHook("shell-guard.mjs", { hook_event_name: "PreToolUse", session_id: "s1", cwd: root, tool_name: "Bash", tool_input: { command } }, { env: e });

test("block path: shell-guard records a deny with programs, command hash and reason, never the command", () => {
  const root = makeRepo();
  const r = bash(root, "git push --force origin main --token=hunter2");
  assert.equal(decisionOf(r), "deny");
  const [row, ...rest] = rows(root);
  assert.equal(rest.length, 0);
  assert.deepEqual(
    { event: row.event, guard: row.guard, decision: row.decision, tool: row.tool, programs: row.programs, reason: row.reason },
    { event: "PreToolUse", guard: "shell-guard", decision: "deny", tool: "Bash", programs: ["git"], reason: "force push to a protected branch" },
  );
  assert.equal(row.command_sha.length, 16);
  assert.equal(row.session, "s1");
  assert.ok(!JSON.stringify(row).includes("hunter2"));
});

test("allow path: a command no rule stops leaves no guard row", () => {
  const root = makeRepo();
  assert.equal(decisionOf(bash(root, "npm test")), "allow");
  assert.equal(decisionOf(bash(root, "git status")), "allow");
  assert.deepEqual(rows(root), []);
});

test("an ask is recorded too, and a typed confirmation records the pending rule, then the approval, never the notice", () => {
  const root = tempDir();
  const e = env(root);
  writeFile(root, ".claude/ideal-agentic-env.json", JSON.stringify({ guardedCommands: [{ pattern: "^flyway\\b.*\\bclean\\b(?=.*prod)", decision: "confirm", reason: "flyway clean against a production-looking database" }] }));
  const cmd = "flyway clean -url=jdbc:postgresql://db-prod.example.com/app";
  const first = bash(root, cmd, e);
  assert.equal(decisionOf(first), "deny");
  const code = /onaylıyorum: ([A-Z0-9]{6})/.exec(first.json.systemMessage)[1];
  runHook("confirm-gate.mjs", { hook_event_name: "UserPromptSubmit", session_id: "s1", cwd: root, prompt: `I understand and confirm this operation: ${code}` }, { env: e });
  assert.equal(decisionOf(bash(root, cmd, e)), "allow");
  assert.equal(decisionOf(bash(root, "git reset --hard", e)), "ask");
  const guardRows = rows(root).filter((r) => r.guard);
  assert.deepEqual(guardRows.map((r) => [r.decision, r.programs[0]]), [["confirm", "flyway"], ["confirmed", "flyway"], ["ask", "git"]]);
  assert.equal(guardRows[0].reason, "flyway clean against a production-looking database (project rule)");
  const text = JSON.stringify(rows(root));
  for (const leak of ["db-prod.example.com", "DANGER", code]) assert.ok(!text.includes(leak), leak);
});

test("edit-guard and read-guard record project-relative paths; a path outside the project stays out", () => {
  const root = tempDir();
  const e = env(root);
  const edit = runHook("edit-guard.mjs", { session_id: "s1", cwd: root, tool_name: "Edit", tool_input: { file_path: join(root, ".github", "workflows", "ci.yml"), old_string: "a", new_string: "b" } }, { env: e });
  assert.equal(decisionOf(edit), "ask");
  const outside = join(tempDir("iae-elsewhere-", { managed: false }), ".env");
  const read = runHook("read-guard.mjs", { session_id: "s1", cwd: root, tool_name: "Read", tool_input: { file_path: outside } }, { env: e });
  assert.equal(decisionOf(read), "deny");
  const [w, r] = rows(root);
  assert.deepEqual([w.guard, w.decision, w.path], ["edit-guard", "ask", ".github/workflows/ci.yml"]);
  assert.match(w.reason, /^\.github\/workflows\/ci\.yml is a protected environment path/);
  assert.deepEqual([r.guard, r.decision, r.path], ["read-guard", "deny", "<outside-project>"]);
  assert.equal(r.reason, "<outside-project> is a secret file; ask the user for the specific non-secret value you need");
  assert.ok(!JSON.stringify(rows(root)).includes(outside));
});

test("skill-shell-guard records the block with the skill's name", () => {
  const root = makeRepo();
  const r = runHook("skill-shell-guard.mjs", { hook_event_name: "PreSkillShellCommand", session_id: "s1", cwd: root, tool_name: "Bash", tool_input: { command: "git push --force origin main" }, command_name: "probe" }, { env: env(root) });
  assert.equal(r.status, 2);
  const [row] = rows(root);
  assert.deepEqual([row.event, row.guard, row.decision, row.skill, row.programs[0]], ["PreSkillShellCommand", "skill-shell-guard", "block", "probe", "git"]);
  assert.equal(row.reason, "force push to a protected branch");
});

test("a failed audit write never changes the decision", () => {
  const root = makeRepo();
  rmSync(join(root, ".claude", "audit"), { recursive: true, force: true });
  writeFileSync(join(root, ".claude", "audit"), "not a directory");
  const r = bash(root, "git push --force origin main");
  assert.equal(r.status, 0);
  assert.equal(decisionOf(r), "deny");
  assert.match(r.json.hookSpecificOutput.permissionDecisionReason, /^\[core:shell-guard\] force push to a protected branch$/);
  const skill = runHook("skill-shell-guard.mjs", { hook_event_name: "PreSkillShellCommand", session_id: "s1", cwd: root, tool_name: "Bash", tool_input: { command: "rm -rf /" } }, { env: env(root) });
  assert.equal(skill.status, 2, "still blocked");
  assert.equal(decisionOf(runHook("read-guard.mjs", { session_id: "s1", cwd: root, tool_name: "Read", tool_input: { file_path: join(root, ".env") } }, { env: env(root) })), "deny");
});
