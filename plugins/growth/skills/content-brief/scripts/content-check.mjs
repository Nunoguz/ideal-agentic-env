#!/usr/bin/env node
// Compares a finished page with its brief (ideal-agentic-env, growth:content-brief). Read-only.
//   node content-check.mjs <brief.md> [--dir <static export> | --url <site> [--serve "<start command>"]] [--facts <file>] [--json]
// --serve starts a server-rendered site for the check and stops it afterwards. Without --dir and --url: growth.site.outDir from .claude/ideal-agentic-env.json, else `out`. growth.site.baseUrl tells it
// which absolute links are the site's own. Numbers in --facts (docs/growth/facts.md) count as sourced.
// Exit: 0 no error, 1 errors, 2 wrong use or nothing to check. Zero dependencies, Node >= 20.
import { spawn, spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import { join, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

const REQUIRED = ["Query", "Intent", "Locale", "Page", "Author"];
const HERE = "http://site.invalid";
const GAP = /\[(?:source needed|citation needed|todo|tbd)\b[^\]]*\]|\b(?:TODO|TBD|FIXME)\b|lorem ipsum/i;
const UNFILLED = /^(?:<[^>]*>|\.{3}|…|-|\?|tbd|todo|unknown)?$/i;
const VAGUE = new Set(["click here", "here", "read more", "learn more", "more", "this page", "link", "buraya tıklayın", "tıklayın", "buraya", "burada", "devamı", "devamını oku", "daha fazla", "daha fazla bilgi"]);

const ENTITIES = { amp: "&", lt: "<", gt: ">", quot: '"', apos: "'", nbsp: " ", euro: "€", pound: "£" };
const decode = (text) =>
  text.replace(/&(?:#x([0-9a-f]{1,6})|#(\d{1,7})|([a-z]+));/gi, (all, hex, dec, name) => {
    if (name) return ENTITIES[name.toLowerCase()] ?? all;
    const n = hex ? parseInt(hex, 16) : Number(dec);
    return n > 0 && n < 0x110000 ? String.fromCodePoint(n) : all;
  });
// React puts `<!-- -->` inside one sentence, and inline tags do not separate words.
const plain = (html) => decode(html.replace(/<\/?(?:a|b|strong|em|i|span|sup|sub|mark|time|code|abbr|small)\b[^>]*>/gi, "").replace(/<[^>]+>/g, " ")).replace(/\s+/g, " ").trim();
const attribute = (tag, name) => {
  const m = [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].find((a) => a[1].toLowerCase() === name);
  return m ? decode(m[2] ?? m[3] ?? m[4]) : undefined;
};

const row = (line) => line.trim().replace(/^\||\|$/g, "").split(/(?<!\\)\|/).map((c) => c.replaceAll("\\|", "|").trim());
/** A path or URL without its backticks and without a remark behind it: "/guide (proposal)" is "/guide". */
const address = (text = "") => text.replace(/^`([^`]*)`.*$/, "$1").trim().split(/\s/)[0];
/** The brief: its fields, its evidence and link rows, and the claims' text. */
export function parseBrief(text) {
  const fields = {};
  const sections = {};
  let current = "";
  for (const line of text.replace(/^\uFEFF/, "").replace(/<!--[\s\S]*?-->/g, "").split(/\r?\n/)) {
    const heading = /^##\s+(.+?)\s*$/.exec(line);
    if (heading) current = heading[1].toLowerCase();
    else if (current) (sections[current] ??= []).push(line);
    else {
      const field = /^[-*]\s+\**([^:*]+?)\**:\**\s*(.*)$/.exec(line);
      if (field) fields[field[1].trim()] = field[2].trim();
    }
  }
  const table = (name) => (sections[name] ?? []).filter((l) => l.trim().startsWith("|")).map(row).slice(1).filter((cells) => !cells.every((c) => /^:?-+:?$/.test(c)));
  return {
    fields,
    evidence: table("evidence").map(([claim = "", source = "", date = ""]) => ({ claim, source, date })),
    links: table("links").map(([direction = "", page = "", anchor = ""]) => ({ direction: direction.toLowerCase(), page: address(page), anchor })),
  };
}

/** "1.200" and "1,200" are 1200; "12,5" and "12.5" are 12.5. */
const value = (digits) => (/^\d{1,3}([.,]\d{3})+$/.test(digits) ? digits.replace(/[.,]/g, "") : String(Number(digits.replace(",", "."))));
const NUMBER = /(?<![\w.,])(%\s?|[$€£₺]\s?)?(\d+(?:[.,]\d+)*)(\s?%|\s?[$€£₺]|\s?(?:TL|TRY|USD|EUR|GBP|percent|per cent)\b|x\b|\s?(?:times|kat)\b)?/giu;
/** [{ text, value, strong }] — strong: a percentage, a price or a multiple, which always needs a source. */
export function numbersIn(text) {
  return [...text.matchAll(NUMBER)].map((m) => ({ text: m[0].trim(), value: value(m[2]), strong: Boolean(m[1] || m[3]) }));
}

export function parseHtml(html) {
  const clean = html.replace(/<!--[\s\S]*?-->/g, "");
  const types = [];
  const collect = (node) => {
    if (Array.isArray(node)) node.forEach(collect);
    else if (node && typeof node === "object") {
      types.push(...[node["@type"]].flat().filter((t) => typeof t === "string"));
      Object.values(node).forEach(collect);
    }
  };
  for (const m of clean.matchAll(/<script\b([^>]*)>([\s\S]*?)<\/script\s*>/gi)) {
    if ((attribute(m[1], "type") ?? "").toLowerCase() !== "application/ld+json") continue;
    try {
      collect(JSON.parse(m[2]));
    } catch {
      // seo-check reports invalid JSON-LD
    }
  }
  const body = clean.replace(/<(script|style|noscript|template|svg|head)\b[\s\S]*?<\/\1\s*>/gi, " ");
  const main = /<main\b[^>]*>([\s\S]*)<\/main\s*>/i.exec(body)?.[1] ?? body.replace(/<(nav|header|footer)\b[\s\S]*?<\/\1\s*>/gi, " ");
  return {
    types,
    text: plain(main),
    // Dates and code samples hold numbers that are no claim.
    claims: plain(main.replace(/<(time|pre|code)\b[\s\S]*?<\/\1\s*>/gi, " ")),
    links: [...main.matchAll(/<a\b([^>]*)>([\s\S]*?)<\/a\s*>/gi)].map((m) => ({ href: attribute(m[1], "href") ?? "", text: plain(m[2]) || (attribute(m[2], "alt") ?? "") })),
    allHrefs: [...body.matchAll(/<a\b([^>]*)>/gi)].map((m) => attribute(m[1], "href") ?? ""),
  };
}

const slashless = (path) => path.replace(/\/+$/, "") || "/";
/** The site path of a link, or null when it leaves the site. */
export function pathOf(href, page, origins) {
  if (!URL.canParse(href, HERE + page)) return null;
  const url = new URL(href, HERE + page);
  if (url.origin !== HERE && !origins.includes(url.origin)) return null;
  try {
    return slashless(decodeURIComponent(url.pathname));
  } catch {
    return slashless(url.pathname);
  }
}
const external = (href) => (/^https?:/i.test(href) && URL.canParse(href) ? new URL(href) : null);
const sameSource = (a, b) => a.host.replace(/^www\./, "") === b.host.replace(/^www\./, "") && slashless(a.pathname) === slashless(b.pathname);

/** [{ level, code, text }]. `load(path)` returns the HTML of a page of the site, or null. */
export async function checkContent(briefText, load, { facts = "", origins = [], today = new Date().toISOString().slice(0, 10) } = {}) {
  const found = [];
  const say = (level, code, text) => found.push({ level, code, text });
  const { fields, evidence, links } = parseBrief(briefText);
  for (const name of REQUIRED) if (UNFILLED.test(fields[name] ?? "")) say("ERROR", "brief-field", `the brief has no "${name}"`);
  if (!evidence.length) say("ERROR", "brief-evidence", "the brief has no evidence row");
  for (const { claim, source, date } of evidence) {
    if (UNFILLED.test(source)) say("ERROR", "evidence-source", `"${claim}" has no source`);
    if (!/^\d{4}-\d{2}(-\d{2})?$/.test(date)) say("ERROR", "evidence-date", `"${claim}" has no date (YYYY-MM-DD)`);
    else if (date > today.slice(0, date.length)) say("ERROR", "evidence-date", `"${claim}" is dated ${date}, in the future`);
  }
  for (const l of links) if (l.direction !== "in" && l.direction !== "out") say("ERROR", "brief-link", `a link row starts with "${l.direction}" instead of in or out`);
  if (!links.some((l) => l.direction === "in")) say("ERROR", "brief-link", "no page of the site links to this one in the brief");

  const path = address(fields.Page);
  if (!path.startsWith("/")) {
    if (path) say("ERROR", "brief-field", `"Page" must be a path that starts with /, not "${fields.Page}"`);
    return found;
  }
  const html = await load(path);
  if (html === null) {
    say("ERROR", "page-missing", `${path} is not in the built site`);
    return found;
  }
  const page = parseHtml(html);
  const gap = GAP.exec(page.text);
  if (gap) say("ERROR", "open-gap", `the page still says "${gap[0]}"`);

  const known = new Set(numbersIn([fields.Query, ...evidence.map((e) => `${e.claim} ${e.date}`), facts].join("\n")).map((n) => n.value));
  const seen = new Set();
  for (const n of numbersIn(page.claims)) {
    if (known.has(n.value) || seen.has(n.text)) continue;
    // Step numbers, small counts and years carry no claim that a table could prove.
    if (!n.strong && (Number(n.value) < 10 || /^(19|20)\d\d$/.test(n.text))) continue;
    seen.add(n.text);
    say(n.strong ? "ERROR" : "WARN", "unsourced-number", `"${n.text}" is on the page but in no evidence row or facts file`);
  }

  const own = new Set(page.links.map((l) => pathOf(l.href, path, origins)).filter(Boolean));
  for (const { direction, page: target } of links) {
    if (direction === "out") {
      const url = external(target);
      const there = url && !origins.includes(url.origin) ? page.links.some((l) => external(l.href) && sameSource(external(l.href), url)) : own.has(pathOf(target, path, origins));
      if (!there) say("ERROR", "link-out", `the page does not link to ${target}`);
    } else if (direction === "in") {
      const from = pathOf(target, "/", origins);
      const source = from && (await load(from));
      if (!source) say("ERROR", "link-in", `${target} should link here but is not in the built site`);
      else if (!parseHtml(source).allHrefs.some((h) => pathOf(h, from, origins) === pathOf(path, "/", origins))) say("ERROR", "link-in", `${target} does not link to ${path}`);
    }
  }
  for (const l of page.links) if (VAGUE.has(l.text.toLocaleLowerCase("tr").replace(/[\s.…»›→>]+$/u, "")) || VAGUE.has(l.text.toLowerCase().replace(/[\s.…»›→>]+$/u, ""))) say("WARN", "vague-anchor", `the link to ${l.href} says only "${l.text}"`);
  for (const e of evidence) {
    const url = external(e.source);
    if (url && !origins.includes(url.origin) && !page.links.some((l) => external(l.href) && sameSource(external(l.href), url))) say("WARN", "source-link", `the page does not link the source ${e.source}`);
  }

  const planned = (fields["Structured data"] ?? "").split(/[,\s]+/).filter((t) => /^[A-Z]\w+$/.test(t) && t !== "None");
  for (const type of planned) if (!page.types.includes(type)) say("ERROR", "jsonld-missing", `the brief plans ${type} markup, the page has none`);
  if (fields.Author && !UNFILLED.test(fields.Author) && !page.text.includes(fields.Author)) say("WARN", "author", `the author "${fields.Author}" is not visible on the page`);
  return found;
}

/** Reads a page of a static export; a path never leaves the folder. */
export function fromDir(dir) {
  const root = resolve(dir);
  return async (path) => {
    const base = resolve(root, `.${slashless(path)}`);
    if (base !== root && !base.startsWith(root + sep)) return null;
    const file = [join(base, "index.html"), `${base}.html`].find((f) => existsSync(f));
    return file ? readFileSync(file, "utf8") : null;
  };
}
function fromUrl(origin) {
  return async (path) => {
    const r = await fetch(origin + path, { signal: AbortSignal.timeout(15_000), headers: { "user-agent": "content-check (ideal-agentic-env)" } });
    return r.status === 200 && /html/i.test(r.headers.get("content-type") ?? "") ? r.text() : (await r.body?.cancel(), null);
  };
}

/** Starts the site with the project's own command, waits until it answers and returns the function that stops it. */
async function serve(command, url) {
  const status = () => fetch(url, { redirect: "manual", signal: AbortSignal.timeout(5_000) }).then((r) => (r.body?.cancel(), r.status), () => 0);
  if (await status()) throw new Error(`something already answers at ${url}: stop it, use another port, or drop --serve to check it`);
  const windows = process.platform === "win32";
  const server = spawn(command, { shell: true, stdio: "ignore", detached: !windows }); // nosemgrep: javascript.lang.security.audit.spawn-shell-true.spawn-shell-true -- the project's own start command, typed by the person who runs this script
  const stop = () => {
    try {
      // The command runs in a shell; stop the whole tree, not only the shell.
      if (windows) spawnSync("taskkill", ["/pid", String(server.pid), "/T", "/F"], { stdio: "ignore", windowsHide: true });
      else process.kill(-server.pid, "SIGTERM");
    } catch {
      // already gone
    }
  };
  for (const end = Date.now() + 90_000; Date.now() < end && server.exitCode === null; await new Promise((ok) => setTimeout(ok, 250))) if (await status()) return stop;
  stop();
  throw new Error(`${url} did not answer after "${command}"`);
}

const USAGE = 'usage: node content-check.mjs <brief.md> [--dir <static export> | --url <site> [--serve "<start command>"]] [--facts <file>] [--json]';
async function main(args) {
  const flags = {};
  let brief;
  let found;
  let stop;
  try {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--json") flags.json = true;
      else if (["--dir", "--url", "--serve", "--facts"].includes(args[i]) && args[i + 1]) flags[args[i].slice(2)] = args[++i];
      else if (!brief && !args[i].startsWith("--")) brief = args[i];
      else throw new Error(USAGE);
    }
    if (!brief || (flags.dir && flags.url) || (flags.serve && !flags.url)) throw new Error(USAGE);
    const config = ".claude/ideal-agentic-env.json";
    const site = (existsSync(config) && JSON.parse(readFileSync(config, "utf8")).growth?.site) || {};
    const origins = [site.baseUrl, flags.url].filter((u) => u && URL.canParse(u)).map((u) => new URL(u).origin);
    const factsFile = flags.facts ?? "docs/growth/facts.md";
    const dir = flags.dir ?? site.outDir ?? "out";
    if (!flags.url && !existsSync(dir)) throw new Error(`${dir} does not exist: build the site first, or give --dir or --url`);
    const facts = flags.facts || existsSync(factsFile) ? readFileSync(factsFile, "utf8") : "";
    if (flags.serve) stop = await serve(flags.serve, flags.url);
    found = await checkContent(readFileSync(brief, "utf8"), flags.url ? fromUrl(new URL(flags.url).origin) : fromDir(dir), { facts, origins });
  } catch (e) {
    console.error(`content-check: ${e.cause?.code ?? e.message}`);
    return 2;
  } finally {
    stop?.();
  }
  const errors = found.filter((f) => f.level === "ERROR").length;
  if (flags.json) console.log(JSON.stringify({ brief, errors, findings: found }, null, 2));
  else {
    for (const f of found) console.log(`${f.level} ${f.code}: ${f.text}`);
    console.log(`content-check: ${brief}, ${errors} error(s), ${found.length - errors} warning(s)`);
  }
  return errors ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
