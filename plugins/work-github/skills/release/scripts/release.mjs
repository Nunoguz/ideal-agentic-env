#!/usr/bin/env node
// What has been merged since the last release, the version that follows from it, and the changelog section. It never tags and never pushes.
//
//   node release.mjs plan [--from <tag>] [--tag-prefix v] [--path <folder>] [--json]
//   node release.mjs changelog <version> --notes <file> [--file CHANGELOG.md] [--date YYYY-MM-DD]
//
// `plan` reads the pull requests of the commits on the first-parent line since the last tag, through `gh`. HEAD must be pushed.
// In a repository with several packages give each its --tag-prefix (for example core-v) and --path.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { parseArgs } from "node:util";

const NUMBER = "(0|[1-9]\\d*)";
const VERSION = new RegExp(`^${NUMBER}\\.${NUMBER}\\.${NUMBER}(?:-([0-9A-Za-z.-]+))?$`); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- constants only

/** { major, minor, patch, pre } or null. */
export function version(text) {
  const m = VERSION.exec(text);
  return m && { major: Number(m[1]), minor: Number(m[2]), patch: Number(m[3]), pre: m[4] ?? null };
}
const compare = (a, b) => a.major - b.major || a.minor - b.minor || a.patch - b.patch;

/** The highest full release among the tags with this prefix. */
export function lastTag(tags, prefix = "v") {
  return tags
    .filter((t) => t.startsWith(prefix))
    .map((tag) => ({ tag, v: version(tag.slice(prefix.length)) }))
    .filter((t) => t.v && !t.v.pre)
    .sort((a, b) => compare(b.v, a.v))[0]?.tag ?? null;
}

const GROUPS = { feat: "Added", fix: "Fixed", perf: "Changed", security: "Security", revert: "Changed" };
const INTERNAL = new Set(["docs", "chore", "ci", "test", "tests", "refactor", "build", "style"]);

/** Where a pull request belongs: { group, subject, breaking }. group: a heading, "Internal" or "Unclear". */
export function classify({ title, body = "", labels = [] }) {
  const m = /^(\w+)(?:\(([^)]*)\))?(!)?:\s*(.+)$/.exec(title);
  const breaking = Boolean(m?.[3]) || /^BREAKING[ -]CHANGE:/m.test(body) || labels.some((l) => /^breaking([ -]change)?$/i.test(l));
  const type = m?.[1].toLowerCase();
  const subject = m ? m[4] : title;
  if (/^revert\b/i.test(title)) return { group: "Changed", subject: title, breaking };
  if (type === "security" || labels.some((l) => /^security$/i.test(l)) || /^security$/i.test(m?.[2] ?? "")) return { group: "Security", subject, breaking };
  if (GROUPS[type]) return { group: GROUPS[type], subject, breaking };
  if (INTERNAL.has(type)) return { group: breaking ? "Changed" : "Internal", subject, breaking };
  return { group: "Unclear", subject, breaking };
}

/** A pull request and its revert, both in this release, are nothing that happened. */
export function withoutReverted(list) {
  const gone = new Set();
  // Newest first: a revert of a revert is taken together with that revert, and the first change stays.
  for (const pr of list) {
    if (gone.has(pr.number)) continue;
    const name = /^Revert "(.+)"$/.exec(pr.title)?.[1] ?? /^revert(?:\([^)]*\))?:\s*(.+)$/i.exec(pr.title)?.[1];
    const original = name && list.find((p) => p !== pr && !gone.has(p.number) && p.title === name);
    if (original) gone.add(pr.number).add(original.number);
  }
  return list.filter((p) => !gone.has(p.number));
}

/** The next version, or null when nothing that users notice has changed. */
export function nextVersion(current, items) {
  if (!current) return "0.1.0";
  const { major, minor, patch } = version(current);
  if (items.some((i) => i.breaking)) return major === 0 ? `0.${minor + 1}.0` : `${major + 1}.0.0`;
  if (items.some((i) => i.group === "Added")) return `${major}.${minor + 1}.0`;
  if (items.some((i) => ["Fixed", "Changed", "Security"].includes(i.group))) return `${major}.${minor}.${patch + 1}`;
  return null;
}

export function draft(items) {
  const line = (i) => `- ${i.subject[0].toUpperCase()}${i.subject.slice(1)} ([#${i.number}](${i.url}))`;
  const out = [];
  const add = (heading, list) => list.length && out.push(`### ${heading}`, "", ...list.map(line), "");
  add("Breaking changes", items.filter((i) => i.breaking));
  for (const g of ["Security", "Added", "Changed", "Fixed"]) add(g, items.filter((i) => i.group === g && !i.breaking));
  return out.join("\n").trim();
}

/** The changelog with a new section above the older ones, below "Unreleased". */
export function insertSection(text, v, date, notes) {
  if (!version(v)) throw new Error(`not a version: ${v}`);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date)) throw new Error(`not a date: ${date}`);
  const lines = text.replaceAll("\r\n", "\n").split("\n");
  const headings = lines.flatMap((l, i) => (/^## /.test(l) ? [{ i, name: l.slice(3).replace(/^\[([^\]]+)\].*/, "$1").replace(/^v(?=\d)/, "").split(/\s/)[0] }] : []));
  if (headings.some((h) => h.name === v)) throw new Error(`${v} is already in the changelog`);
  const at = headings.find((h) => !/^unreleased$/i.test(h.name))?.i ?? lines.length;
  const before = lines.slice(0, at).join("\n").trimEnd();
  const bracket = headings.some((h) => /^## \[\d/.test(lines[h.i]));
  const after = lines.slice(at).join("\n").trimEnd();
  return `${before}\n\n## ${bracket ? `[${v}]` : v} - ${date}\n\n${notes.trim()}\n${after ? `\n${after}\n` : ""}`;
}

function tool(command) {
  return (args) => {
    const r = spawnSync(command, args, { encoding: "utf8", windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
    if (r.error) throw new Error(`${command}: ${r.error.message}`);
    if (r.status !== 0) throw new Error(`${command} ${args[0]}: ${r.stderr.trim()}`);
    return r.stdout.trim();
  };
}

const QUERY = `query($owner: String!, $name: String!, $head: GitObjectID!, $after: String) {
  repository(owner: $owner, name: $name) { object(oid: $head) { ... on Commit { history(first: 100, after: $after) {
    pageInfo { hasNextPage endCursor }
    nodes { oid messageHeadline associatedPullRequests(first: 5) { nodes { number title body url mergedAt mergeCommit { oid } labels(first: 20) { nodes { name } } } } }
  } } } }
}`;

/** { from, head, items, direct }: direct are commits that came without a pull request. */
export function collect({ from, prefix = "v", path }, { git = tool("git"), gh = tool("gh") } = {}) {
  const start = from ?? lastTag(git(["tag", "--merged", "HEAD"]).split("\n"), prefix);
  const head = git(["rev-parse", "HEAD"]);
  const wanted = git(["rev-list", "--first-parent", start ? `${start}..HEAD` : "HEAD", ...(path ? ["--", path] : [])]).split("\n").filter(Boolean);
  const { owner, name } = JSON.parse(gh(["repo", "view", "--json", "owner,name"]));
  const open = new Set(wanted);
  const found = new Map();
  const direct = [];
  let after = null;
  while (open.size) {
    const answer = JSON.parse(gh(["api", "graphql", "-f", `query=${QUERY}`, "-f", `owner=${owner.login}`, "-f", `name=${name}`, "-f", `head=${head}`, ...(after ? ["-f", `after=${after}`] : [])]));
    const history = answer.data.repository.object?.history;
    if (!history) throw new Error("GitHub does not know HEAD: push it first");
    for (const c of history.nodes) {
      if (!open.delete(c.oid)) continue;
      const merged = c.associatedPullRequests.nodes.filter((p) => p.mergedAt);
      const pr = merged.find((p) => p.mergeCommit?.oid === c.oid) ?? merged[0];
      if (!pr) direct.push({ sha: c.oid.slice(0, 10), title: c.messageHeadline });
      else found.set(pr.number, { number: pr.number, title: pr.title, body: pr.body, url: pr.url, labels: pr.labels.nodes.map((l) => l.name) });
    }
    if (!history.pageInfo.hasNextPage) break;
    after = history.pageInfo.endCursor;
  }
  const items = withoutReverted([...found.values()]).map((p) => ({ number: p.number, title: p.title, url: p.url, ...classify(p) }));
  return { from: start, head, items, direct };
}

export function main(argv, { tools, log = console.log } = {}) {
  const [command, ...rest] = argv;
  if (command === "plan") {
    const { values: o } = parseArgs({ args: rest, options: { from: { type: "string" }, "tag-prefix": { type: "string", default: "v" }, path: { type: "string" }, json: { type: "boolean", default: false } } });
    const prefix = o["tag-prefix"];
    const r = collect({ from: o.from, prefix, path: o.path }, tools);
    const current = r.from?.startsWith(prefix) && version(r.from.slice(prefix.length)) ? r.from.slice(prefix.length) : null;
    const next = nextVersion(current, r.items);
    if (o.json) return log(JSON.stringify({ ...r, current, next }, null, 2)), 0;
    log(`last release: ${r.from ?? "none"}, HEAD ${r.head.slice(0, 10)}, ${r.items.length} pull request(s)`);
    log(next ? `proposed version: ${next}` : "nothing that users notice has changed: no release needed");
    log(`\n${draft(r.items)}`);
    const list = (title, l) => l.length && log(`\n${title}\n${l.join("\n")}`);
    list("UNCLEAR, decide by reading them:", r.items.filter((i) => i.group === "Unclear").map((i) => `- #${i.number} ${i.title}`));
    list("internal, not in the notes:", r.items.filter((i) => i.group === "Internal").map((i) => `- #${i.number} ${i.title}`));
    list("WITHOUT A PULL REQUEST:", r.direct.map((d) => `- ${d.sha} ${d.title}`));
    return 0;
  }
  if (command === "changelog") {
    const { values: o, positionals } = parseArgs({ args: rest, allowPositionals: true, options: { notes: { type: "string" }, file: { type: "string", default: "CHANGELOG.md" }, date: { type: "string", default: new Date().toISOString().slice(0, 10) } } });
    if (!o.notes || positionals.length !== 1) throw new Error("usage: release.mjs changelog <version> --notes <file>");
    const old = existsSync(o.file) ? readFileSync(o.file, "utf8") : "# Changelog\n";
    writeFileSync(o.file, insertSection(old, positionals[0], o.date, readFileSync(o.notes, "utf8")));
    log(`${o.file}: ${positionals[0]}`);
    return 0;
  }
  throw new Error("usage: release.mjs plan | changelog");
}

if (process.argv[1] && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`release: ${e.message}`);
    process.exitCode = 2;
  }
}
