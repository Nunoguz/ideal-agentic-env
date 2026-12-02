// Typed confirmation for irreversible commands (ADR-0019). A guard with decision "confirm" blocks the command and
// shows a danger notice with a one-time code. The user types the confirmation phrase with that code in their own
// message (confirm-gate, UserPromptSubmit), which approves that exact command once, for a short time. Claude cannot
// type the user's message, so it cannot approve itself. Both hooks keep their records in core's per-project state.

import { randomInt } from "node:crypto";
import { sha } from "./state.mjs";

export const PHRASES = ["I understand and confirm this operation", "Anladım ve bu işlemi onaylıyorum"];
export const TTL_MS = 10 * 60 * 1000;
const ALPHABET = "ACDEFHJKMNPRTUVWXY34679"; // no look-alikes (0/O, 1/I/L, 2/Z, 5/S, 8/B)
const MAX_PENDING = 10;

export function newCode(len = 6) {
  let out = "";
  for (let i = 0; i < len; i++) out += ALPHABET[randomInt(ALPHABET.length)];
  return out;
}

const hashOf = (command) => sha(String(command).trim(), 32);
const live = (list, now) => (Array.isArray(list) ? list.filter((x) => x && x.expires > now) : []);

function bucket(sess, now) {
  const c = (sess.confirm ??= {});
  c.pending = live(c.pending, now);
  c.approved = live(c.approved, now);
  return c;
}

/** Records a challenge for `command` and returns its code. */
export function challenge(sess, command, reasons, now = Date.now()) {
  const c = bucket(sess, now);
  const code = newCode();
  c.pending = [...c.pending.filter((p) => p.hash !== hashOf(command)), { code, hash: hashOf(command), command: String(command).slice(0, 500), reasons, expires: now + TTL_MS }].slice(-MAX_PENDING);
  return code;
}

/** True, and the approval is used up, when the user confirmed exactly this command in time. */
export function consume(sess, command, now = Date.now()) {
  const c = bucket(sess, now);
  const i = c.approved.findIndex((a) => a.hash === hashOf(command));
  if (i < 0) return false;
  c.approved.splice(i, 1);
  return true;
}

/** The code in a typed confirmation phrase, or null. The phrase must be exact; spacing and a final period are free. */
export function phraseCode(prompt) {
  if (typeof prompt !== "string") return null;
  const text = prompt.normalize("NFC").replace(/\s+/g, " ");
  for (const p of PHRASES) {
    const m = new RegExp(`(?:^|\\s)${p.replace(/[.*+?^${}()|[\]\\]/g, "\\$&")}\\s*:\\s*([A-Z0-9]{6})\\b`).exec(text); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- built from this file's constant phrases with every metacharacter escaped
    if (m) return m[1];
  }
  return null;
}

/** Turns a typed code into an approval. Returns { status: "approved" | "unknown" | "none", command? }. */
export function approve(sess, prompt, now = Date.now()) {
  const code = phraseCode(prompt);
  if (!code) return { status: "none" };
  const c = bucket(sess, now);
  const p = c.pending.find((x) => x.code === code);
  if (!p) return { status: "unknown", code };
  c.pending = c.pending.filter((x) => x !== p);
  c.approved = [...c.approved.filter((a) => a.hash !== p.hash), { hash: p.hash, expires: now + TTL_MS }];
  return { status: "approved", command: p.command };
}

/** The notice the user sees (systemMessage) and the instructions Claude gets (the deny reason). */
export function notice(command, reasons, code) {
  const banner = [
    "🛑 ⚠️  DANGER: IRREVERSIBLE OPERATION  ⚠️ 🛑",
    "",
    `Command: ${String(command).slice(0, 300)}`,
    `Why it is stopped: ${reasons.join("; ")}`,
    "",
    "This can destroy data that cannot be recovered. Before you confirm, check:",
    "  • Is there a recent backup or point-in-time recovery for this database?",
    "  • Is this really the target you mean? Read the host and database name above.",
    "  • Would a staging copy or a database branch do instead?",
    "",
    "To run it, type exactly this in your own message (Claude cannot type it for you):",
    `  ${PHRASES[0]}: ${code}`,
    `  or: ${PHRASES[1]}: ${code}`,
    "",
    "The code works once, for this exact command, for 10 minutes. Otherwise, do nothing and the command stays blocked.",
  ].join("\n");
  const forClaude = [
    "BLOCKED until the user types a confirmation phrase. Do this now:",
    "1. Show the user the danger notice below exactly as written, in a code block.",
    '2. Ask whether they want to continue, offering "No, cancel" first. Never type or suggest that you type the phrase yourself, and never retry the command before the user has typed it.',
    "3. Only after the user's own message contains the phrase with this code, run exactly the same command again, character for character. Any change needs a new confirmation.",
    "",
    banner,
  ].join("\n");
  return { systemMessage: banner, reason: forClaude };
}
