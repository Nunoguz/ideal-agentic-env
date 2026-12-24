import { after, before, test } from "node:test";
import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { checkMap, parseMap, parseUrls } from "./redirect-check.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "redirect-check.mjs");
const OLD = "https://old.example";
const NEW = "https://new.example";
const page = (head = "") => [200, { "content-type": "text/html; charset=utf-8" }, `<html><head>${head}</head></html>`];
const to = (location, status = 301) => [status, { location }];
const sites = {
  old: {
    "/a": to(`${NEW}/a`), "/308": to(`${NEW}/a`, 308), "/b?x=1&y=2": to(`${NEW}/a`), "/temp": to(`${NEW}/a`, 302), "/still": page(), "/two": to("/a"),
    "/loop": to("/loop2"), "/loop2": to("/loop"), "/other": to(`${NEW}/a/`), "/404": to(`${NEW}/missing`), "/hidden": to(`${NEW}/hidden`), "/hidden2": to(`${NEW}/hidden2`),
    "/canon": to(`${NEW}/canon`), "/dead": [410, {}], "/h1": to(`${NEW}/`), "/h2": to(`${NEW}/`), "/h3": to(`${NEW}/`),
  },
  new: {
    "/": page(), "/a": page(`<link rel="canonical" href="${NEW}/a">`), "/a/": page(), "/hidden": page('<meta content="noindex, follow" name="robots">'),
    "/hidden2": [200, { "content-type": "text/html", "x-robots-tag": "noindex" }, ""], "/canon": page("<link href='/a' rel='canonical'>"),
  },
};
const servers = [];
let via;
before(async () => {
  via = new Map();
  for (const [name, routes] of Object.entries(sites)) {
    const server = createServer((q, r) => {
      const [status, headers, body] = routes[q.url] ?? [404, {}];
      r.writeHead(status, headers).end(body);
    });
    await new Promise((ok) => server.listen(0, "127.0.0.1", ok));
    servers.push(server);
    via.set(`https://${name}.example`, `http://127.0.0.1:${server.address().port}`);
  }
});
after(() => servers.forEach((s) => (s.closeAllConnections(), s.close())));

const check = async (pairs, options = {}) => (await checkMap(pairs.map(([f, t]) => ({ from: OLD + f, to: t && (t.startsWith("http") ? t : NEW + t) })), { via, ...options })).map((f) => f.code);

test("a good map passes: 301, 308, a query, a page that is gone, a page that stays", async () => {
  assert.deepEqual(await check([["/a", "/a"], ["/308", "/a"], ["/b?x=1&y=2", "/a"], ["/dead", null], ["/still", `${OLD}/still`]]), []);
});

test("each mistake has its code", async () => {
  for (const [pair, code] of [
    [["/temp", "/a"], "temporary"], [["/still", "/a"], "no-redirect"], [["/nowhere", "/a"], "no-redirect"], [["/two", "/a"], "chain"], [["/loop", "/a"], "loop"],
    [["/other", "/a"], "wrong-target"], [["/404", "/missing"], "target-status"], [["/hidden", "/hidden"], "target-noindex"], [["/hidden2", "/hidden2"], "target-noindex"],
    [["/canon", "/canon"], "target-canonical"], [["/a", null], "not-gone"],
  ]) assert.deepEqual(await check([pair]), [code], pair.join(" "));
  assert.deepEqual(await check([["/a", "/a"]], { oldUrls: [`${OLD}/a`, `${OLD}/forgotten`] }), ["unmapped"]);
  assert.deepEqual(await check([["/h1", "/"], ["/h2", "/"], ["/h3", "/"]]), ["to-home"]);
  assert.ok((await check([["/two", `${OLD}/a`], ["/a", "/a"]])).includes("map-chain"));
  const dead = await checkMap([{ from: "https://a.example/x", to: "https://a.example/y" }], { via: new Map([["https://a.example", "http://127.0.0.1:1"]]) });
  assert.match(dead[0].text, /does not answer/);
});

test("a page kept out of search on purpose is marked in the map, and must stay out", async () => {
  const marked = (target) => parseMap(`${OLD}/hidden,${NEW}/${target},noindex\n`).rows;
  assert.deepEqual((await checkMap(marked("hidden"), { via })), []);
  sites.old["/hidden"] = to(`${NEW}/a`);
  assert.deepEqual((await checkMap(marked("a"), { via })).map((f) => f.code), ["target-indexable"]);
  sites.old["/hidden"] = to(`${NEW}/hidden`);
});

test("reads maps and URL lists as people export them", () => {
  const map = parseMap(`\uFEFFold,new\r\n"${OLD}/a,b","${NEW}/x"\r\n# note\r\n${OLD}/dead,gone\r\n${OLD}/a#part,${NEW}/a\r\n${OLD}/a,${NEW}/b\r\n/relative,${NEW}/a\r\n${OLD}/empty,\r\n`);
  assert.deepEqual(map.rows, [{ from: `${OLD}/a,b`, to: `${NEW}/x` }, { from: `${OLD}/dead`, to: null }, { from: `${OLD}/a`, to: `${NEW}/a` }]);
  assert.deepEqual(map.problems.map((p) => p.code), ["map-conflict", "map-line", "map-line"]);
  assert.deepEqual(parseUrls(`<urlset xmlns="x"><url><loc> ${OLD}/a?x=1&amp;y=2 </loc></url></urlset>`), [`${OLD}/a?x=1&y=2`]);
  assert.deepEqual(parseUrls(`Top pages,Clicks\n${OLD}/a,10\n${OLD}/a,9\n`), [`${OLD}/a`]);
  assert.throws(() => parseUrls("<sitemapindex><sitemap><loc>x</loc></sitemap></sitemapindex>"), /sitemap index/);
  assert.throws(() => parseUrls("Top pages,Clicks\n"), /no URL/);
});

test("the command: 0 for a good map, 1 for errors, 2 when nothing was checked", async () => {
  const dir = mkdtempSync(join(tmpdir(), "iae-redirects-"));
  const file = (name, text) => (writeFileSync(join(dir, name), text), join(dir, name));
  const flags = [...via].flatMap(([from, test]) => ["--via", `${from}=${test}`]);
  const run = (...args) => new Promise((done) => execFile(process.execPath, [SCRIPT, ...args], (e, out, err) => done({ status: e?.code ?? 0, out: out + err })));
  const good = file("good.csv", `old,new\n${OLD}/a,${NEW}/a\n`);
  const ok = await run(good, ...flags);
  assert.equal(ok.status, 0, ok.out);
  assert.match(ok.out, /1 line\(s\) checked, 0 error/);
  const bad = await run(good, "--old-urls", file("old.txt", `${OLD}/a\n${OLD}/z\n`), "--json", ...flags);
  assert.equal(bad.status, 1);
  assert.equal(JSON.parse(bad.out).findings[0].code, "unmapped");
  for (const args of [[file("empty.csv", "old,new\n")], [], [good, "--wrong"], [join(dir, "none.csv")], [good, "--old-urls", file("e.txt", "x\n")]]) assert.equal((await run(...args)).status, 2, args.join(" "));
});
