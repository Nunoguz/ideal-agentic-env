#!/usr/bin/env node
// Reads the official list of OWASP ASVS 5.0.0 and keeps the project's record of it. Zero dependencies (Node >= 20).
//
//   node asvs.mjs start --level 1 [--out docs/security/asvs.md]   writes the record with every requirement "open"
//   node asvs.mjs show V8 [--level 2]                              prints the text of a chapter, a section or one requirement
//   node asvs.mjs raise --level 2 [--out …]                        adds the requirements of a higher level, keeps the answers
//   node asvs.mjs summary [--out …]                                counts per chapter, OWASP Top 10:2025 and API Top 10 2023
//
// The list is fetched from OWASP's release, at a fixed commit, and refused when its SHA-256 differs. It is CC BY-SA 4.0,
// so this plugin does not ship it, and the record holds the ids and the section names, not the text.
// --list <file> reads a copy instead, for a machine without network access; the same checksum applies.
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

export const VERSION = "5.0.0";
export const SHA256 = "8201b20eec2908c3380ac600c91c8ba746346fbb808859366abb232027532311";
export const URL_ =
  "https://raw.githubusercontent.com/OWASP/ASVS/5cf9b032440be53ce345ab3c130fda46ba1ce7a2/5.0/docs_en/OWASP_Application_Security_Verification_Standard_5.0.0_en.flat.json";
const OUT = "docs/security/asvs.md";

export const TOP10 = {
  A01: "Broken Access Control", A02: "Security Misconfiguration", A03: "Software Supply Chain Failures", A04: "Cryptographic Failures", A05: "Injection",
  A06: "Insecure Design", A07: "Authentication Failures", A08: "Software or Data Integrity Failures", A09: "Security Logging and Alerting Failures", A10: "Mishandling of Exceptional Conditions",
};
export const API10 = {
  API1: "Broken Object Level Authorization", API2: "Broken Authentication", API3: "Broken Object Property Level Authorization", API4: "Unrestricted Resource Consumption", API5: "Broken Function Level Authorization",
  API6: "Unrestricted Access to Sensitive Business Flows", API7: "Server Side Request Forgery", API8: "Security Misconfiguration", API9: "Improper Inventory Management", API10: "Unsafe Consumption of APIs",
};
/** Our own reading, not OWASP's: which risks a chapter, section or requirement speaks to. The longest matching id wins. */
export const MAP = {
  V1: ["A05"], "V1.3.6": ["A01", "API7"], "V1.5": ["A08"],
  V2: ["A06"], "V2.2": ["A05", "API3"], "V2.4": ["A06", "API4", "API6"],
  V3: ["A02", "API8"], "V3.2": ["A05"], "V3.5": ["A01"], "V3.6": ["A08"],
  V4: ["A02", "API8"], "V4.3": ["A06", "API4"],
  V5: ["A06"], "V5.2": ["A06", "API4"], "V5.3": ["A05"], "V5.4": ["A05"],
  V6: ["A07", "API2"], V7: ["A07", "API2"], V8: ["A01", "API1", "API5"], "V8.2.3": ["A01", "API3"],
  V9: ["A07", "API2"], V10: ["A07", "API2"], V11: ["A04"], V12: ["A04"], "V12.3": ["A04", "API10"],
  V13: ["A02", "API8"], "V13.2": ["A02", "API10"], "V13.2.4": ["A01", "API7"], "V13.2.5": ["A01", "API7"], "V13.3": ["A02"], V14: ["A04"],
  V15: ["A06"], "V15.1": ["A03", "API9"], "V15.2": ["A03"], "V15.3": ["A08"], "V15.3.1": ["A01", "API3"], "V15.3.2": ["A01", "API7"], "V15.3.3": ["A08", "API3"], "V15.3.4": ["A02", "API4"], "V15.4": ["A06"],
  V16: ["A09"], "V16.5": ["A10"], V17: ["A02"],
};
export function risksOf(id) {
  const parts = id.split(".");
  for (let n = parts.length; n; n--) if (MAP[parts.slice(0, n).join(".")]) return MAP[parts.slice(0, n).join(".")];
  return [];
}

export function parseList(bytes, sha256 = SHA256) {
  const found = createHash("sha256").update(bytes).digest("hex");
  if (found !== sha256) throw new Error(`the list is not the published one (SHA-256 ${found}); nothing was written`);
  return JSON.parse(bytes.toString("utf8")).requirements.map((r) => ({ id: r.req_id, section: r.section_name, chapter: r.chapter_name, level: Number(r.L), text: r.req_description }));
}
async function load(file) {
  if (file) return parseList(readFileSync(file));
  const r = await fetch(URL_, { signal: AbortSignal.timeout(30_000) }).catch((e) => {
    throw new Error(`cannot reach ${new URL(URL_).host} (${e.cause?.code ?? e.message}); pass a copy with --list <file>`);
  });
  if (!r.ok) throw new Error(`${URL_} answered ${r.status}`);
  return parseList(Buffer.from(await r.arrayBuffer()));
}

const row = (r) => `| ${r.id} | ${r.section} | ${r.status ?? "open"} | ${r.evidence ?? ""} | ${r.note ?? ""} |`;
export function render(list, level, date, answers = new Map()) {
  const rows = list.filter((r) => r.level <= level);
  const chapters = [...new Set(rows.map((r) => r.chapter))];
  return `# Security requirements (OWASP ASVS ${VERSION})

ASVS ${VERSION} · level ${level} · ${rows.length} requirements · started ${date}

This is a self-check by the team, not a certificate. Read a requirement's text with the appsec \`asvs\` skill or on
<https://asvs.owasp.org/>. The \`asvs\` step of \`verify --fast\` checks the evidence.

- **met**: the evidence names a file (\`src/orders.ts:42\`), best of all a test. Several are separated by commas.
- **not met**: the note says what is missing and where it is tracked.
- **n/a**: the note says why it cannot apply, for example "no file upload".
- **open**: nobody has looked, or nobody could prove it.
${chapters.map((c) => `
## ${rows.find((r) => r.chapter === c).id.split(".")[0]} ${c}

| Id | Section | Status | Evidence | Note |
| --- | --- | --- | --- | --- |
${rows.filter((r) => r.chapter === c).map((r) => row({ ...r, ...answers.get(r.id) })).join("\n")}
`).join("")}`;
}

export function readRecord(raw) {
  const head = /ASVS ([\d.]+) · level ([123]) · (\d+) requirements · started (\S+)/.exec(raw);
  if (!head) throw new Error("the record has lost its line \"ASVS … · level … · … requirements · started …\"");
  const answers = new Map();
  for (const line of raw.split(/\r?\n/)) {
    if (!/^\|\s*V\d+\.\d+\.\d+\s*\|/.test(line)) continue;
    const [id, section, status, evidence, note] = line.replace(/^\||\|\s*$/g, "").split(/(?<!\\)\|/).map((c) => c.trim());
    answers.set(id, { section, status, evidence, note });
  }
  return { version: head[1], level: Number(head[2]), date: head[4], answers };
}

const STATES = ["met", "not met", "n/a", "open"];
function table(groups, answers) {
  const lines = groups.map(([name, ids]) => {
    const n = STATES.map((s) => ids.filter((id) => answers.get(id)?.status === s).length);
    return ids.length ? `${name.padEnd(56)}${n.map((x) => String(x).padStart(9)).join("")}` : null;
  });
  return [`${"".padEnd(56)}${STATES.map((s) => s.padStart(9)).join("")}`, ...lines.filter(Boolean)].join("\n");
}
export function summary({ level, answers }) {
  const ids = [...answers.keys()];
  const by = (names) => Object.entries(names).map(([k, name]) => [`${k} ${name}`, ids.filter((id) => risksOf(id).includes(k))]);
  const chapters = [...new Set(ids.map((id) => id.split(".")[0]))];
  const open = ids.filter((id) => ["open", "not met"].includes(answers.get(id).status)).length;
  return `ASVS ${VERSION}, level ${level}\n${table(chapters.map((c) => [c, ids.filter((id) => id.split(".")[0] === c)]), answers)}\n
OWASP Top 10:2025 (our mapping; one requirement can speak to several)\n${table(by(TOP10), answers)}\n
OWASP API Security Top 10 2023 (our mapping)\n${table(by(API10), answers)}\n
${open ? `${open} of ${ids.length} requirements are open or not met.` : `Every requirement has an answer. This is the team's own check, not a certificate.`}`;
}

export async function main(argv, { root = process.cwd(), today = new Date().toISOString().slice(0, 10), get = load, log = console.log } = {}) {
  const [command, ...rest] = argv;
  const opt = (name) => {
    const i = rest.indexOf(name);
    if (i === -1) return null;
    if (!rest[i + 1] || rest[i + 1].startsWith("--")) throw new Error(`${name} needs a value`);
    return rest[i + 1];
  };
  const level = opt("--level");
  if (level && !/^[123]$/.test(level)) throw new Error("--level is 1, 2 or 3");
  const out = join(root, opt("--out") ?? OUT);
  const write = (text) => {
    mkdirSync(dirname(out), { recursive: true });
    writeFileSync(out, text);
  };
  if (command === "start") {
    if (!level) throw new Error("--level is missing: 1 for every application, 2 when it holds personal data or money, 3 for the highest risk");
    if (existsSync(out)) throw new Error(`${out} exists; use "raise" for a higher level`);
    const list = await get(opt("--list"));
    write(render(list, Number(level), today));
    log(`${out}: ${list.filter((r) => r.level <= Number(level)).length} requirements, all open`);
  } else if (command === "raise") {
    const record = readRecord(readFileSync(out, "utf8"));
    if (!level || Number(level) <= record.level) throw new Error(`the record is at level ${record.level}; pass a higher --level`);
    write(render(await get(opt("--list")), Number(level), record.date, record.answers));
    log(`${out}: level ${record.level} -> ${level}; ${record.answers.size} answers kept, the new requirements are open`);
  } else if (command === "show") {
    const id = rest[0] ?? "";
    if (!/^V\d+(\.\d+){0,2}$/.test(id)) throw new Error("show needs an id such as V8, V8.2 or V8.2.2");
    const max = Number(level ?? (existsSync(out) ? readRecord(readFileSync(out, "utf8")).level : 3));
    const list = (await get(opt("--list"))).filter((r) => (r.id === id || r.id.startsWith(`${id}.`)) && r.level <= max);
    if (!list.length) throw new Error(`no requirement ${id} up to level ${max}`);
    for (const r of list) log(`${r.id} (level ${r.level}, ${r.section}; ${risksOf(r.id).join(", ")})\n  ${r.text}\n`);
    log(`Source: OWASP ASVS ${VERSION}, CC BY-SA 4.0`);
  } else if (command === "summary") log(summary(readRecord(readFileSync(out, "utf8"))));
  else throw new Error("use start, show, raise or summary");
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain)
  main(process.argv.slice(2)).catch((e) => {
    console.error(`asvs: ${e.message}`);
    process.exitCode = 1;
  });
