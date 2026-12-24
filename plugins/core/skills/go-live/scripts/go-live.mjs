#!/usr/bin/env node
// The record behind /core:go-live. Every line is "open", "proven" or "not applicable", and this script decides whether a line may say so:
// proven needs evidence that exists and a date that is not too old, not applicable needs a reason. It never marks a line itself.
//
//   node go-live.mjs start [--target <dir>] [--out docs/go-live.md]   writes the record, every line open; never over an existing one
//   node go-live.mjs look  [--target <dir>]                           files of the project that may hold evidence, per line
//   node go-live.mjs check [--target <dir>] [--out …] [--json]        exit 0 only when no line is open and none is refused
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, readdirSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve } from "node:path";
import { fileURLToPath } from "node:url";

const OUT = "docs/go-live.md";
const STATES = ["open", "proven", "not applicable"];
/** id, what must be true, how old the proof may be in days, and which files may hold it. */
export const ITEMS = [
  ["checks", "`verify --full` and every CI check are green on the commit that goes live", 7, [/^\.github\/workflows\//]],
  ["restore", "A backup of the production data was restored on another machine or container, and the time it took is known", 90, [/^docs\/.*(backup|restore)/i, /db-backup/]],
  ["rollback", "The team went back to the previous version once, and knows what a database migration does to that", 180, [/^docs\/.*(rollback|deploy|release)/i, /(^|\/)(rollback|deploy)[^/]*\.(sh|mjs|ya?ml)$/i]],
  ["alerts", "A test alert reached a person, also outside working hours if that was agreed, and says what to do", 180, [/^docs\/runbooks\//, /(^|\/)(alert|monitoring)[^/]*\.(ya?ml|md)$/i]],
  ["incident", "Who decides and who is called in an incident is written down, with today's names", 180, [/^docs\/security\/incident-response\.md$/]],
  ["load", "A load test at the expected peak passed on a production-like machine, and the limit is known", 180, [/^docs\/load\//, /(^|\/)load[^/]*\/.*\.js$/]],
  ["limits", "Sign-in, sign-up, password reset and costly endpoints have a rate limit, seen to answer 429 on the live address", 180, [/rate-?limit|throttl/i]],
  ["secrets", "Production secrets come from a secret store, differ from every other environment, and somebody can rotate them", 180, [/^docs\/.*secret/i, /(^|\/)\.env\.example$/, /(^|\/)\.sops\.yaml$/]],
  ["security", "The security review of this release is done: access rules tested, headers checked on the live address, findings closed", 180, [/^docs\/security\/(asvs|threat-model|mobile)[^/]*\.md$/, /^docs\/compliance\/access-matrix\.md$/, /^SECURITY\.md$/]],
  ["privacy", "The data inventory and the retention periods match what the release stores, and the DPIA question is answered", 365, [/^docs\/compliance\/(data-inventory|retention-policy)\.md$/, /^docs\/compliance\/dpia\//]],
  ["store", "Mobile app only: the store checks pass and the listing, privacy answers and test account are ready", 30, [/(^|\/)(eas\.json|app\.config\.[jt]s|app\.json)$/, /^docs\/.*store/i]],
];

const day = (d) => d.toISOString().slice(0, 10);
const cells = (line) => line.split(/(?<!\\)\|/).slice(1, -1).map((c) => c.trim().replace(/\\\|/g, "|"));

export function template(today = new Date()) {
  return `# Go-live record

Started ${day(today)} with \`/core:go-live\`. Check it with \`/core:go-live check\`.

- **State:** \`open\`, \`proven\` or \`not applicable\`.
- **Evidence:** a file in this repository or an https link to a run, a dashboard or a ticket. More than one: separate with a space.
- **Date:** the day the thing was done, not the day it was written down.
- **Note:** what was seen, in one sentence. For \`not applicable\`, the reason.

| Id | Must be true | State | Evidence | Date | Note |
| --- | --- | --- | --- | --- | --- |
${ITEMS.map(([id, text]) => `| ${id} | ${text} | open |  |  |  |`).join("\n")}

**Decision:** who said yes, and when.
`;
}

/** [{ id, state, problems: [text] }] for every item; a missing or unknown line is a problem too. */
export function judge(text, root, today = new Date()) {
  const rows = text.replace(/\r\n/g, "\n").split("\n").filter((l) => l.startsWith("|")).map(cells).filter((c) => c.length === 6 && c[0] !== "Id" && !/^-+$/.test(c[0]));
  const out = ITEMS.map(([id, , maxAge]) => {
    const mine = rows.filter((r) => r[0] === id);
    if (mine.length !== 1) return { id, state: "open", problems: [mine.length ? "is in the record twice" : "is missing from the record"] };
    const [, , state, evidence, date, note] = mine[0];
    if (!STATES.includes(state)) return { id, state: "open", problems: [`unknown state "${state}"; use ${STATES.join(", ")}`] };
    const problems = [];
    if (state === "not applicable" && note.split(/\s+/).filter(Boolean).length < 3) problems.push("not applicable needs a reason in the note");
    if (state === "proven") {
      const proofs = evidence.replaceAll("`", "").split(/\s+/).filter(Boolean);
      if (!proofs.length) problems.push("proven needs evidence: a file or an https link");
      for (const p of proofs) problems.push(...evidenceProblem(root, p));
      if (!note) problems.push("say in the note what was seen");
      const at = /^\d{4}-\d{2}-\d{2}$/.test(date) ? new Date(`${date}T00:00:00Z`) : null;
      if (!at || Number.isNaN(at.getTime()) || day(at) !== date) problems.push(`needs the date it was done (YYYY-MM-DD)${date ? `, not "${date}"` : ""}`);
      else {
        const age = Math.floor((Date.parse(day(today)) - at.getTime()) / 86_400_000);
        if (age < -1) problems.push(`the date ${date} is in the future`); // one day: the team's clock may be ahead of UTC
        if (age > maxAge) problems.push(`the proof is ${age} days old, the limit is ${maxAge}; do it again`);
      }
    }
    return { id, state, problems };
  });
  const known = new Set(ITEMS.map(([id]) => id));
  for (const r of rows.filter((x) => !known.has(x[0]))) if (r[2] !== "proven" && r[2] !== "not applicable") out.push({ id: r[0], state: "open", problems: [] });
  return out;
}

function evidenceProblem(root, proof) {
  if (/^https:\/\/[^\s/]+\.[^\s/]+/.test(proof)) return [];
  if (/^[a-z]+:\/\//i.test(proof)) return [`${proof}: only https links count`];
  const path = proof.replace(/#.*$/, "");
  const rel = relative(root, resolve(root, path));
  if (isAbsolute(path) || rel.startsWith("..")) return [`${proof} is outside the project`];
  return existsSync(join(root, path)) ? [] : [`${proof} does not exist`];
}

/** Files that may hold evidence, per item. They are a place to look, not a proof. */
export function look(root) {
  const r = spawnSync("git", ["-C", root, "ls-files", "-z", "--cached", "--others", "--exclude-standard"], { encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  const files = r.status === 0 ? r.stdout.split("\0").filter((f) => f && existsSync(join(root, f))) : walk(root);
  return ITEMS.map(([id, , , patterns]) => ({ id, files: files.filter((f) => f !== OUT && patterns.some((re) => re.test(f))).sort().slice(0, 8) }));
}
function walk(root, rel = "", depth = 0) {
  if (depth > 6) return [];
  return readdirSync(join(root, rel || "."), { withFileTypes: true }).flatMap((e) => {
    const path = rel ? `${rel}/${e.name}` : e.name;
    if (e.isDirectory()) return ["node_modules", ".git", "dist", "bin", "obj", "target"].includes(e.name) ? [] : walk(root, path, depth + 1);
    return [path];
  });
}

export function main(argv, { today = new Date(), log = console.log } = {}) {
  const [command, ...rest] = argv;
  const opts = { target: ".", out: OUT, json: false };
  for (let i = 0; i < rest.length; i++) {
    if (rest[i] === "--json") opts.json = true;
    else if (["--target", "--out"].includes(rest[i]) && rest[i + 1]) opts[rest[i].slice(2)] = rest[++i];
    else throw new Error(`unknown argument: ${rest[i]}`);
  }
  const root = resolve(opts.target);
  const file = resolve(root, opts.out);
  if (command === "start") {
    if (existsSync(file)) throw new Error(`${opts.out} exists. For a new release set the lines that must be proven again to open, by hand`);
    mkdirSync(dirname(file), { recursive: true });
    writeFileSync(file, template(today));
    log(`wrote ${opts.out}: ${ITEMS.length} lines, all open`);
    return 0;
  }
  if (command === "look") {
    const found = look(root);
    if (opts.json) log(JSON.stringify(found, null, 2));
    else for (const { id, files } of found) log(`${id.padEnd(9)} ${files.join(", ") || "(no file found)"}`);
    return 0;
  }
  if (command !== "check") throw new Error("usage: go-live.mjs start | look | check [--target <dir>] [--out <file>] [--json]");
  if (!existsSync(file)) throw new Error(`${opts.out} does not exist; run start first`);
  const lines = judge(readFileSync(file, "utf8"), root, today);
  const refused = lines.filter((l) => l.problems.length);
  const open = lines.filter((l) => l.state === "open" && !l.problems.length);
  const ready = !refused.length && !open.length;
  if (opts.json) log(JSON.stringify({ ready, lines }, null, 2));
  else {
    for (const l of lines) log(`${(l.problems.length ? "REFUSED" : l.state).padEnd(15)} ${l.id}${l.problems.length ? `: ${l.problems.join("; ")}` : ""}`);
    log(ready ? "Every line is proven or not applicable. The decision to go live is the owner's." : `Not ready: ${open.length} open, ${refused.length} refused.`);
  }
  return ready ? 0 : 1;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`go-live: ${e.message}`);
    process.exitCode = 2;
  }
}
