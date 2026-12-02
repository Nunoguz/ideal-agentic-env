#!/usr/bin/env node
// UserPromptSubmit — fail safe. Reads the user's own message for the typed confirmation phrase that shell-guard asked
// for (lib/confirm.mjs, ADR-0019) and approves that exact command once, for 10 minutes. A crash approves nothing, so
// the command stays blocked: failing open here can never let a destructive command through.
import { approve } from "./lib/confirm.mjs";
import { soft } from "./lib/io.mjs";
import { isManaged } from "./lib/managed.mjs";
import { projectDir } from "./lib/paths.mjs";
import { loadState, saveState, session } from "./lib/state.mjs";

const context = (text) => ({ hookSpecificOutput: { hookEventName: "UserPromptSubmit", additionalContext: text } });

await soft("confirm-gate", (input) => {
  const root = projectDir(input);
  if (!isManaged(root)) return null;
  if (typeof input.prompt !== "string" || !/:\s*[A-Z0-9]{6}\b/.test(input.prompt)) return null;
  const state = loadState(root);
  const sess = session(state, input.session_id);
  const r = approve(sess, input.prompt);
  if (r.status === "none") return null;
  saveState(root, state);
  if (r.status === "unknown")
    return context(`[core:confirm-gate] The confirmation code ${r.code} is not valid: it is wrong, expired (10 minutes) or already used, or it was issued in another session. Nothing was approved. Tell the user, and do not run the command.`);
  return context(`[core:confirm-gate] The user typed the confirmation phrase for this command: ${r.command}\nRun exactly this command once, character for character, within 10 minutes. Any other command still needs its own confirmation.`);
});
