// Typed confirmation (ADR-0019): shell-guard blocks a "confirm" command with a danger notice and a one-time code;
// confirm-gate turns the user's typed phrase into a single-use approval for exactly that command.
import { test } from "node:test";
import assert from "node:assert/strict";
import { approve, challenge, consume, notice, phraseCode, PHRASES, TTL_MS } from "../lib/confirm.mjs";
import { decisionOf, runHook, tempDir, writeFile } from "./helpers.mjs";

// ---------- library ----------

test("phraseCode accepts the exact phrase in English or Turkish, with free spacing and a final period", () => {
  assert.equal(phraseCode("I understand and confirm this operation: K7QXMR"), "K7QXMR");
  assert.equal(phraseCode("Tamam.\nAnladım ve bu işlemi onaylıyorum:   K7QXMR."), "K7QXMR");
  assert.equal(phraseCode("Anladım ve bu işlemi onaylıyorum:K7QXMR"), "K7QXMR");
  assert.equal(phraseCode("anladım ve bu işlemi onaylıyorum: K7QXMR"), null, "the phrase is exact");
  assert.equal(phraseCode("Anladim ve bu islemi onayliyorum: K7QXMR"), null);
  assert.equal(phraseCode("I understand and confirm this operation"), null, "the code is required");
  assert.equal(phraseCode("yes"), null);
  assert.equal(phraseCode(undefined), null);
});

test("an approval is for one exact command, used once, and expires", () => {
  const sess = {};
  const now = 1_000_000;
  const code = challenge(sess, "flyway clean -url=jdbc:postgresql://db-prod/app", ["r"], now);
  assert.match(code, /^[A-Z0-9]{6}$/);
  assert.equal(consume(sess, "flyway clean -url=jdbc:postgresql://db-prod/app", now), false, "nothing approved yet");
  assert.deepEqual(approve(sess, `${PHRASES[1]}: ${code}`, now + 1000), { status: "approved", command: "flyway clean -url=jdbc:postgresql://db-prod/app" });
  assert.equal(consume(sess, "flyway clean -url=jdbc:postgresql://db-prod/other", now + 2000), false, "another command is not approved");
  assert.equal(consume(sess, "flyway clean -url=jdbc:postgresql://db-prod/app", now + 2000), true);
  assert.equal(consume(sess, "flyway clean -url=jdbc:postgresql://db-prod/app", now + 3000), false, "single use");
  assert.equal(approve(sess, `${PHRASES[0]}: ${code}`, now + 4000).status, "unknown", "a used code cannot be typed again");

  const late = {};
  const c2 = challenge(late, "x", ["r"], now);
  assert.equal(approve(late, `${PHRASES[0]}: ${c2}`, now + TTL_MS + 1).status, "unknown", "a challenge expires");
  const slow = {};
  const c3 = challenge(slow, "y", ["r"], now);
  approve(slow, `${PHRASES[0]}: ${c3}`, now);
  assert.equal(consume(slow, "y", now + TTL_MS + 1), false, "an approval expires");
});

test("the notice shows the command, the reason, the checks and both phrases with the code", () => {
  const n = notice("psql $PROD_URL -c 'DROP TABLE users'", ["destructive SQL against a production-looking database"], "K7QXMR");
  assert.match(n.systemMessage, /DANGER: IRREVERSIBLE OPERATION/);
  assert.match(n.systemMessage, /Command: psql \$PROD_URL -c 'DROP TABLE users'/);
  assert.match(n.systemMessage, /backup or point-in-time recovery/);
  assert.match(n.systemMessage, /I understand and confirm this operation: K7QXMR/);
  assert.match(n.systemMessage, /Anladım ve bu işlemi onaylıyorum: K7QXMR/);
  assert.match(n.reason, /^BLOCKED until the user types a confirmation phrase/);
  assert.match(n.reason, /Never type or suggest that you type the phrase yourself/);
});

// ---------- hooks ----------

const GUARD = { pattern: "^flyway\\b.*\\bclean\\b(?=.*prod)", decision: "confirm", reason: "flyway clean against a production-looking database" };
function project() {
  const root = tempDir();
  writeFile(root, ".claude/ideal-agentic-env.json", JSON.stringify({ guardedCommands: [GUARD] }));
  return { root, env: { CLAUDE_PROJECT_DIR: root, CLAUDE_PLUGIN_DATA: tempDir("iae-data-") } };
}
const shell = (p, command, session_id = "s1") => runHook("shell-guard.mjs", { tool_name: "Bash", session_id, cwd: p.root, tool_input: { command } }, { env: p.env });
const prompt = (p, text, session_id = "s1") => runHook("confirm-gate.mjs", { hook_event_name: "UserPromptSubmit", session_id, cwd: p.root, prompt: text }, { env: p.env });
const codeOf = (r) => /onaylıyorum: ([A-Z0-9]{6})/.exec(r.json.systemMessage)[1];

const CMD = "flyway clean -url=jdbc:postgresql://db-prod.example.com/app";

test("block path: a confirm guard denies with a danger notice for the user; a wrong or missing phrase approves nothing", () => {
  const p = project();
  const first = shell(p, CMD);
  assert.equal(decisionOf(first), "deny");
  assert.match(first.json.systemMessage, /DANGER/);
  assert.match(first.json.hookSpecificOutput.permissionDecisionReason, /^\[core:shell-guard\] BLOCKED until the user types/);
  assert.equal(prompt(p, "yes, go ahead").json, null, "a plain yes is not a confirmation");
  const wrong = prompt(p, "Anladım ve bu işlemi onaylıyorum: AAAAAA");
  assert.match(wrong.json.hookSpecificOutput.additionalContext, /not valid/);
  assert.equal(decisionOf(shell(p, CMD)), "deny");
});

test("allow path: the typed phrase lets exactly that command run once, without a further prompt", () => {
  const p = project();
  const code = codeOf(shell(p, CMD));
  const ok = prompt(p, `Anladım ve bu işlemi onaylıyorum: ${code}`);
  assert.equal(ok.status, 0);
  assert.match(ok.json.hookSpecificOutput.additionalContext, /typed the confirmation phrase for this command: flyway clean/);
  assert.equal(decisionOf(shell(p, `${CMD} -cleanDisabled=false`)), "deny", "a changed command needs its own confirmation");
  assert.equal(decisionOf(shell(p, CMD)), "allow");
  assert.equal(decisionOf(shell(p, CMD)), "deny", "the approval was used up");
});

test("an approval belongs to its session; other guards still apply; non-confirm commands are untouched", () => {
  const p = project();
  const code = codeOf(shell(p, CMD, "s1"));
  assert.match(prompt(p, `${PHRASES[0]}: ${code}`, "s2").json.hookSpecificOutput.additionalContext, /not valid/, "another session cannot use the code");
  assert.equal(decisionOf(shell(p, "flyway migrate -url=jdbc:postgresql://db-prod/app")), "allow");
  const both = `${CMD} && rm -rf /`;
  assert.equal(decisionOf(shell(p, both)), "deny");
  assert.doesNotMatch(shell(p, both).json.hookSpecificOutput.permissionDecisionReason, /BLOCKED until/, "a deny rule wins over confirm");
});

test("confirm-gate fails safe: bad input approves nothing and never blocks the prompt; core stays dormant before init", () => {
  const p = project();
  const crash = runHook("confirm-gate.mjs", "{ not json", { env: p.env });
  assert.equal(crash.status, 0);
  assert.equal(crash.json, null);
  assert.match(crash.stderr, /confirm-gate\] skipped after error/);
  const dormant = tempDir("iae-plain-", { managed: false });
  assert.equal(runHook("confirm-gate.mjs", { session_id: "s1", cwd: dormant, prompt: `${PHRASES[0]}: K7QXMR` }, { env: { CLAUDE_PROJECT_DIR: dormant } }).json, null);
});
