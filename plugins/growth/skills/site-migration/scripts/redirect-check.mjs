#!/usr/bin/env node
// Checks a redirect map against the running site (ideal-agentic-env, growth:site-migration). Read-only: GET requests only.
//   node redirect-check.mjs <map.csv> [--old-urls <file>]... [--via <origin>=<test origin>]... [--json]
// map.csv: `old,new` with full URLs, one pair per line. `new` is `gone` for a page that has no successor. A row whose two
// URLs are equal says that the page stays. A third cell `noindex` marks a page that is kept out of search on purpose (a form, an
// account page): its target must then be noindex.
// --old-urls: a sitemap.xml, a CSV with URLs in the first column (a Search Console export) or a text file. Every URL in it
//   must be in the map.
// --via: ask a test server instead, before the DNS changes: --via https://example.com=http://localhost:3000
// Exit: 0 no error, 1 errors, 2 wrong use or nothing to check. Zero dependencies, Node >= 20.
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { fileURLToPath } from "node:url";

const MAX_HOPS = 10;
const PARALLEL = 5;

/** The cells of one CSV line; quotes and doubled quotes as in RFC 4180. */
function cells(line) {
  const out = [];
  const pattern = /(?:^|,)(?:"((?:[^"]|"")*)"|([^,]*))/g;
  for (const m of line.matchAll(pattern)) out.push((m[1]?.replaceAll('""', '"') ?? m[2]).trim());
  return out;
}
const linesOf = (text) => text.replace(/^\uFEFF/, "").split(/\r?\n/).map((l) => l.trim()).filter((l) => l && !l.startsWith("#"));
/** The normalized URL, or null. The fragment never reaches the server. */
export function urlOf(text) {
  if (!/^https?:\/\//i.test(text ?? "") || !URL.canParse(text)) return null;
  const url = new URL(text);
  url.hash = "";
  return url.href;
}

/** { rows: [{ from, to, noindex? }], problems } — `to` is null for a page that is gone. */
export function parseMap(text) {
  const rows = new Map();
  const problems = [];
  const lines = linesOf(text);
  lines.forEach((line, i) => {
    const [old, target = "", mark = ""] = cells(line);
    const noindex = mark.toLowerCase() === "noindex";
    const from = urlOf(old);
    const to = target.toLowerCase() === "gone" ? null : urlOf(target);
    if (!from && i === 0) return; // the header
    if (!from || (to === null && target.toLowerCase() !== "gone")) problems.push({ code: "map-line", url: old || line, text: "is not `old URL,new URL` or `old URL,gone`" });
    else if (rows.has(from) && rows.get(from).to !== to) problems.push({ code: "map-conflict", url: from, text: "is in the map twice with different targets" });
    else rows.set(from, { from, to, ...(noindex && { noindex }) });
  });
  return { rows: [...rows.values()], problems };
}

const decode = (text) => text.replace(/&(amp|lt|gt|quot|apos);/g, (_, n) => ({ amp: "&", lt: "<", gt: ">", quot: '"', apos: "'" })[n]);
/** The URLs of a sitemap, a CSV or a text file. A sitemap index is refused: it lists files, not pages. */
export function parseUrls(text, name = "file") {
  if (/<sitemapindex[\s>]/i.test(text)) throw new Error(`${name} is a sitemap index: give the sitemaps it lists`);
  const found = /<urlset[\s>]/i.test(text) ? [...text.matchAll(/<loc>\s*(?:<!\[CDATA\[)?([^<\]]+)/gi)].map((m) => decode(m[1].trim())) : linesOf(text).map((l) => cells(l)[0]);
  const urls = [...new Set(found.map(urlOf).filter(Boolean))];
  if (!urls.length) throw new Error(`${name} holds no URL`);
  return urls;
}

const attribute = (tag, name) => {
  const m = [...tag.matchAll(/([\w:-]+)\s*=\s*(?:"([^"]*)"|'([^']*)'|([^\s>]+))/g)].find((a) => a[1].toLowerCase() === name);
  return m ? decode(m[2] ?? m[3] ?? m[4]) : undefined;
};

/** [{ level, code, url, text }] */
export async function checkMap(rows, { via = new Map(), oldUrls = [], fetch = globalThis.fetch } = {}) {
  const found = [];
  const say = (level, code, url, text) => found.push({ level, code, url, text });
  const cache = new Map();
  /** One request without following. Redirect targets come back as public URLs. */
  const ask = (url) => {
    if (!cache.has(url))
      cache.set(url, (async () => {
        const { origin } = new URL(url);
        const test = via.get(origin);
        try {
          const r = await fetch(test ? test + url.slice(origin.length) : url, { redirect: "manual", signal: AbortSignal.timeout(15_000), headers: { "user-agent": "redirect-check (ideal-agentic-env)" } });
          const location = r.headers.get("location");
          let to = r.status >= 300 && r.status < 400 && location && URL.canParse(location, url) ? new URL(location, url) : null;
          // A server under test names itself: translate that back.
          if (to && test && to.origin === new URL(test).origin) to = new URL(to.href.slice(to.origin.length), origin);
          const html = r.status === 200 && /html/i.test(r.headers.get("content-type") ?? "") ? await r.text() : (await r.body?.cancel(), "");
          return { status: r.status, to: to && urlOf(to.href), html, robots: r.headers.get("x-robots-tag") ?? "" };
        } catch (e) {
          return { status: 0, error: e.name === "TimeoutError" ? "no answer in 15 seconds" : (e.cause?.code ?? e.message) };
        }
      })());
    return cache.get(url);
  };
  const name = (r) => (r.status ? `answers ${r.status}` : `does not answer (${r.error})`);

  async function target(from, to, noindex) {
    const page = await ask(to);
    if (page.status !== 200) return say("ERROR", "target-status", from, `its target ${to} ${name(page)}`);
    const robots = [page.robots, ...[...page.html.matchAll(/<meta\s[^>]*>/gi)].filter((m) => /^(robots|googlebot)$/i.test(attribute(m[0], "name") ?? "")).map((m) => attribute(m[0], "content") ?? "")].join(",");
    const hidden = /\b(noindex|none)\b/i.test(robots);
    if (noindex && !hidden) say("ERROR", "target-indexable", from, `is marked noindex in the map, but its target ${to} can be indexed`);
    if (hidden && !noindex) say("ERROR", "target-noindex", from, `its target ${to} is noindex; if that is on purpose, add noindex as the third cell of the line`);
    if (noindex) return;
    const link = [...page.html.matchAll(/<link\s[^>]*>/gi)].find((m) => (attribute(m[0], "rel") ?? "").toLowerCase().split(/\s+/).includes("canonical"));
    const href = link && attribute(link[0], "href");
    const canonical = href && URL.canParse(href, to) ? urlOf(new URL(href, to).href) : null;
    if (canonical && canonical !== to) say("ERROR", "target-canonical", from, `its target ${to} names ${canonical} as canonical`);
  }

  async function row({ from, to, noindex }) {
    const first = await ask(from);
    if (to === null) {
      if (first.status !== 404 && first.status !== 410) say("ERROR", "not-gone", from, `should be gone (404 or 410) but ${name(first)}`);
      return;
    }
    if (from === to) return target(from, to, noindex);
    if (!first.to) return say("ERROR", "no-redirect", from, `${name(first)} instead of redirecting to ${to}`);
    const chain = [from];
    let next = first;
    while (next.to && chain.length <= MAX_HOPS) {
      if (chain.includes(next.to)) return say("ERROR", "loop", from, `${[...chain, next.to].join(" -> ")} never ends`);
      if (next.status !== 301 && next.status !== 308) say("ERROR", "temporary", from, `${chain.at(-1)} redirects with ${next.status}; a move needs 301 or 308`);
      chain.push(next.to);
      next = await ask(next.to);
    }
    if (chain.at(-1) !== to) say("ERROR", "wrong-target", from, `ends at ${chain.at(-1)}, not at ${to}`);
    else if (chain.length > 2) say("ERROR", "chain", from, `takes ${chain.length - 1} steps (${chain.join(" -> ")}); redirect to the last one at once`);
    await target(from, to, noindex);
  }

  const queue = [...rows];
  await Promise.all(Array.from({ length: PARALLEL }, async () => {
    while (queue.length) await row(queue.shift());
  }));

  const mapped = new Set(rows.map((r) => r.from));
  for (const url of oldUrls) if (!mapped.has(url)) say("ERROR", "unmapped", url, "is an old URL without a line in the map");
  const moved = rows.filter((r) => r.to && r.to !== r.from);
  const home = moved.filter((r) => new URL(r.to).pathname === "/" && new URL(r.from).pathname !== "/");
  if (home.length > 2 && home.length > moved.length / 10) say("WARN", "to-home", home[0].from, `and ${home.length - 1} more go to the home page; search engines treat that as "not found". Use the matching page or \`gone\``);
  const sources = new Set(moved.map((r) => r.from));
  for (const r of moved) if (sources.has(r.to)) say("ERROR", "map-chain", r.from, `the target ${r.to} moves again in this map`);
  return found;
}

const USAGE = "usage: node redirect-check.mjs <map.csv> [--old-urls <file>]... [--via <origin>=<test origin>]... [--json]";
async function main(args) {
  const via = new Map();
  const oldUrls = [];
  let map;
  let json = false;
  try {
    for (let i = 0; i < args.length; i++) {
      if (args[i] === "--json") json = true;
      else if (args[i] === "--old-urls" && args[i + 1]) oldUrls.push(...parseUrls(readFileSync(args[++i], "utf8"), args[i]));
      else if (args[i] === "--via" && args[i + 1]) {
        const [from, to] = args[++i].split("=").map((u) => new URL(u).origin);
        via.set(from, to);
      } else if (!map && !args[i].startsWith("--")) map = readFileSync(args[i], "utf8");
      else throw new Error(USAGE);
    }
    if (map === undefined) throw new Error(USAGE);
  } catch (e) {
    console.error(`redirect-check: ${e.message}`);
    return 2;
  }
  const { rows, problems } = parseMap(map);
  if (!rows.length) {
    console.error("redirect-check: the map holds no line `old URL,new URL`: nothing was checked");
    return 2;
  }
  const found = [...problems.map((p) => ({ level: "ERROR", ...p })), ...(await checkMap(rows, { via, oldUrls: [...new Set(oldUrls)] }))];
  const errors = found.filter((f) => f.level === "ERROR").length;
  if (json) console.log(JSON.stringify({ checked: rows.length, errors, findings: found }, null, 2));
  else {
    for (const f of found) console.log(`${f.level} ${f.code}: ${f.url} ${f.text}`);
    console.log(`redirect-check: ${rows.length} line(s) checked, ${errors} error(s), ${found.length - errors} warning(s)`);
  }
  return errors ? 1 : 0;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) process.exitCode = await main(process.argv.slice(2));
