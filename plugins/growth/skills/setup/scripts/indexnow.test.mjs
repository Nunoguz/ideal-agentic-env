// The indexnow script growth:setup installs for websites, rendered as setup renders it. No engine is ever called:
// every test passes its own fetch.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const project = mkdtempSync(join(tmpdir(), "iae-indexnow-"));
put(project, "package.json", JSON.stringify({ dependencies: { next: "16.0.0" } }));
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project);
const file = join(mkdtempSync(join(tmpdir(), "iae-indexnow-")), "indexnow.mjs");
writeFileSync(file, plan.actions.find((a) => a.rel === ".github/scripts/indexnow.mjs").content);
const ix = await import(pathToFileURL(file).href);

const KEY = "0123456789".padStart(20, "example-"); // built here, so a secret scanner does not take it for a real one
const SITEMAP = `<urlset>
  <url><loc>https://example.com/new</loc><lastmod>2026-12-20</lastmod></url>
  <url><loc>https://example.com/old</loc><lastmod>2026-11-01T10:00:00+03:00</lastmod></url>
  <url><loc>https://example.com/undated?a=1&amp;b=2</loc></url>
</urlset>`;
function site() {
  const root = mkdtempSync(join(tmpdir(), "iae-indexnow-"));
  put(root, ".claude/ideal-agentic-env.json", JSON.stringify({ growth: { site: { baseUrl: "https://example.com" } } }));
  put(root, `public/${KEY}.txt`, `${KEY}\n`);
  put(root, "public/robots.txt", "User-agent: *");
  put(root, "sitemap.xml", SITEMAP);
  return root;
}
/** Answers the key file and records what an engine would receive. */
function net({ key = KEY, keyStatus = 200, engine = 200 } = {}) {
  const posts = [];
  const fetch = async (url, init = {}) => {
    if (init.method === "POST") {
      posts.push({ url, body: JSON.parse(init.body) });
      return { status: engine };
    }
    assert.equal(url, `https://example.com/${KEY}.txt`);
    return { status: keyStatus, text: async () => key };
  };
  return { fetch, posts };
}
const never = async () => assert.fail("the network was used without --send");
const go = (root, argv, fetch = never, env = {}) => ix.run(argv, { cwd: root, env, fetch });

test("without --send it shows the changed pages and sends nothing", async () => {
  const r = await go(site(), ["--sitemap", "sitemap.xml", "--since", "2026-12-01"]);
  assert.equal(r.code, 0);
  const text = r.lines.join("\n");
  assert.match(text, /would announce 1 URL\(s\) of example\.com/);
  assert.match(text, /https:\/\/example\.com\/new/);
  assert.match(text, /1 page\(s\) did not change/);
  assert.match(text, /1 page\(s\) have no lastmod/);
  assert.match(text, /nothing was sent/);
});

test("--send checks the key file first, then sends the documented body", async () => {
  const { fetch, posts } = net();
  const r = await go(site(), ["--sitemap", "sitemap.xml", "--all", "--send"], fetch);
  assert.equal(r.code, 0, r.lines.join("\n"));
  assert.equal(posts[0].url, "https://api.indexnow.org/indexnow");
  assert.deepEqual(posts[0].body, { host: "example.com", key: KEY, keyLocation: `https://example.com/${KEY}.txt`, urlList: ["https://example.com/new", "https://example.com/old", "https://example.com/undated?a=1&b=2"] });
});

test("nothing is sent when the site does not serve the key", async () => {
  for (const wrong of [{ keyStatus: 404 }, { key: "<!doctype html>" }]) {
    const { fetch, posts } = net(wrong);
    const r = await go(site(), ["https://example.com/a", "--send"], fetch);
    assert.equal(r.code, 1);
    assert.match(r.lines.join(), /does not serve the key.*Nothing was sent/);
    assert.equal(posts.length, 0);
  }
});

test("an engine that refuses fails the run; large lists go in batches of 10,000", async () => {
  const refused = net({ engine: 429 });
  const r = await go(site(), ["https://example.com/a", "--send"], refused.fetch);
  assert.equal(r.code, 1);
  assert.match(r.lines.join(), /429 too many requests/);
  const big = net();
  const urls = Array.from({ length: ix.MAX_URLS + 1 }, (_, i) => `https://example.com/${i}`);
  await ix.send(new URL("https://example.com"), { key: KEY, name: `${KEY}.txt` }, urls, big.fetch);
  assert.deepEqual(big.posts.map((p) => p.body.urlList.length), [10_000, 1]);
});

test("refuses another host, a private site, a whole sitemap without --all and a missing key", async () => {
  const root = site();
  const refused = async (argv, pattern, where = root) => {
    const r = await go(where, argv);
    assert.equal(r.code, 2, argv.join(" "));
    assert.match(r.lines.join(), pattern);
  };
  await refused(["https://other.example.org/a"], /not on example\.com/);
  await refused(["/pricing"], /not on example\.com/);
  await refused(["--sitemap", "sitemap.xml"], /needs --since/);
  await refused(["--sitemap", "sitemap.xml", "--since", "soon"], /YYYY-MM-DD/);
  await refused(["--sitemap", "none.xml", "--all"], /does not exist/);
  await refused([], /nothing to announce/);
  for (const base of ["http://example.com", "https://localhost:3000", "https://192.168.1.4", "https://shop.test", "nonsense"]) await refused(["https://example.com/a", "--base-url", base], /no site|not a public https site/);
  await refused(["https://example.com/a", "--base-url", "https://example.com"], /no key/, mkdtempSync(join(tmpdir(), "iae-indexnow-")));
});

test("the key comes from the file, the environment or the public folder; --new-key writes one that is found", async () => {
  const root = mkdtempSync(join(tmpdir(), "iae-indexnow-"));
  mkdirSync(join(root, "public"));
  assert.equal((await go(root, ["--new-key", "public"])).code, 0);
  const [name] = readdirSync(join(root, "public"));
  assert.match(name, /^[0-9a-f]{32}\.txt$/);
  assert.equal(`${ix.findKey(root, { env: {} }).key}.txt`, name);
  assert.equal((await go(root, ["--new-key", "public"])).code, 2, "never a second key by accident");
  assert.equal(ix.findKey(root, { env: { INDEXNOW_KEY: KEY } }).name, `${KEY}.txt`);
  put(root, "keys/proof.txt", KEY);
  assert.deepEqual(ix.findKey(root, { keyFile: "keys/proof.txt" }), { key: KEY, name: "proof.txt" });
  assert.throws(() => ix.findKey(root, { env: { INDEXNOW_KEY: "a b" } }), /not a valid key/);
});

test("a sitemap index is followed on the same host", async () => {
  const pages = { "https://example.com/sitemap.xml": "<sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap><sitemap><loc>https://other.example/s2.xml</loc></sitemap></sitemapindex>", "https://example.com/s1.xml": SITEMAP };
  const r = await go(site(), ["--sitemap", "https://example.com/sitemap.xml", "--since", "2026-12-01"], async (u) => ({ ok: u in pages, status: 404, text: async () => pages[u] }));
  assert.equal(r.code, 0, r.lines.join());
  assert.match(r.lines.join("\n"), /would announce 1 URL/);
});

test("the shell guard asks before a command that sends", () => {
  const guard = contract.profiles.site.config.guardedCommands.find((g) => /IndexNow/.test(g.reason));
  assert.equal(guard.decision, "ask");
  const re = new RegExp(guard.pattern, "i"); // nosemgrep: javascript.lang.security.audit.detect-non-literal-regexp.detect-non-literal-regexp -- a repo-owned pattern
  assert.match("node .github/scripts/indexnow.mjs --sitemap s.xml --since 2026-12-01 --send", re);
  assert.match("node indexnow.mjs --send https://example.com/a", re);
  assert.doesNotMatch("node .github/scripts/indexnow.mjs --sitemap s.xml --since 2026-12-01", re);
});
