// The crawl-log script growth:setup installs for websites, rendered as setup renders it. DNS is never asked: every
// test that verifies passes its own resolver.
import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { Readable } from "node:stream";
import { pathToFileURL } from "node:url";
import { gzipSync } from "node:zlib";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), content);
}
const project = mkdtempSync(join(tmpdir(), "iae-crawl-"));
put(project, "package.json", JSON.stringify({ dependencies: { next: "16.0.0" } }));
const action = buildStackPlan(PLUGIN_ROOT, plugin, contract, project).actions.find((a) => a.rel === ".github/scripts/crawl-log.mjs");
const file = join(mkdtempSync(join(tmpdir(), "iae-crawl-")), "crawl-log.mjs");
writeFileSync(file, action.content);
const cl = await import(pathToFileURL(file).href);

const GOOGLE = "Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)";
const BING = "Mozilla/5.0 (compatible; bingbot/2.0; +http://www.bing.com/bingbot.htm)";
const GPT = "Mozilla/5.0 (compatible; GPTBot/1.2; +https://openai.com/gptbot)";
const PERSON = "Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) Safari/605.1.15";
const line = (url, status = 200, agent = GOOGLE, ip = "192.0.2.10", at = "20/Dec/2026:10:00:00 +0300") => `${ip} - - [${at}] "GET ${url} HTTP/1.1" ${status} 512 "-" "${agent}"`;
const dir = () => mkdtempSync(join(tmpdir(), "iae-crawl-"));
const none = { reverse: async () => assert.fail("DNS was asked without --verify") };

test("reads the combined format, with a virtual host in front, a user name and escaped quotes", () => {
  const r = cl.parseLine(line("/pricing?a=1", 301));
  assert.deepEqual([r.ip, r.method, r.url, r.status, r.agent], ["192.0.2.10", "GET", "/pricing?a=1", 301, GOOGLE]);
  assert.equal(r.time.toISOString(), "2026-12-20T07:00:00.000Z");
  assert.equal(cl.parseLine(`example.com:443 ${line("/")}`).ip, "192.0.2.10");
  assert.equal(cl.parseLine(`2001:db8::1 - ada lovelace [20/Dec/2026:10:00:00 +0000] "GET / HTTP/2.0" 200 1 "-" "a \\"b\\" bot"`).ip, "2001:db8::1");
  assert.equal(cl.parseLine(`192.0.2.1 - - [20/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 1`).agent, null, "the common format has no agent");
  for (const bad of ["", "hello", "{broken", '{"level":"info","msg":"started"}', `192.0.2.1 - - [20/Dec/2026:10:00:00 +0000] "\\x16\\x03" 400 0 "-" "-"`]) assert.equal(cl.parseLine(bad), null, bad);
});

test("reads the JSON logs of Caddy, Traefik and nginx", () => {
  const caddy = cl.parseLine(JSON.stringify({ ts: 1766214000.5, request: { remote_ip: "192.0.2.7", method: "GET", uri: "/a?b=c", headers: { "User-Agent": [BING] } }, status: 404 }));
  assert.deepEqual([caddy.ip, caddy.url, caddy.status, caddy.agent], ["192.0.2.7", "/a?b=c", 404, BING]);
  assert.equal(caddy.time.getUTCFullYear(), 2025);
  const traefik = cl.parseLine(JSON.stringify({ ClientHost: "192.0.2.8", RequestPath: "/t", RequestMethod: "GET", DownstreamStatus: 200, "request_User-Agent": GPT, StartUTC: "2026-12-20T07:00:00Z" }));
  assert.deepEqual([traefik.url, traefik.status, traefik.agent], ["/t", 200, GPT]);
  const nginx = cl.parseLine(JSON.stringify({ time_iso8601: "2026-12-20T10:00:00+03:00", remote_addr: "192.0.2.9", request: "GET /n HTTP/1.1", status: "200", http_user_agent: GOOGLE }));
  assert.deepEqual([nginx.url, nginx.status, nginx.time.toISOString()], ["/n", 200, "2026-12-20T07:00:00.000Z"]);
});

test("names crawlers and their purpose", () => {
  const role = (agent) => [cl.botOf(agent)?.name, cl.botOf(agent)?.role];
  assert.deepEqual(role(GOOGLE), ["Googlebot", "search"]);
  assert.deepEqual(role(GPT), ["GPTBot", "training"]);
  assert.deepEqual(role("compatible; Claude-SearchBot/1.0"), ["Claude-SearchBot", "search"]);
  assert.deepEqual(role("compatible; ChatGPT-User/1.0"), ["ChatGPT-User", "user"]);
  assert.deepEqual(role("SomeCrawler/1.0"), ["Other bots", "other"]);
  assert.equal(cl.botOf(PERSON), null);
  assert.equal(cl.botOf(null), null);
});

test("a URL keeps no parameter values and no personal data", () => {
  assert.deepEqual(cl.cleanUrl("/search?q=ada+lovelace&page=2&page=3#x"), { path: "/search", params: ["page", "q"] });
  assert.equal(cl.cleanUrl("/unsubscribe/ada%40example.com").path, "/unsubscribe/[masked]");
  assert.equal(cl.cleanUrl("/reset/3f2a9c1be0d4478fa91234567890abcd/form").path, "/reset/[masked]/form");
  assert.equal(cl.cleanUrl("/r/eyJhbGciOiJIUzI1NiJ9.x-Y_z").path, "/r/[masked]");
  assert.equal(cl.cleanUrl("/o/0f8fad5b-d9cb-469f-a165-70867728950e").path, "/o/[masked]");
  assert.equal(cl.cleanUrl("/call/+905551112233").path, "/call/[masked]");
  assert.deepEqual(cl.cleanUrl("/x?ada@example.com").params, ["[masked]"]);
  assert.equal(cl.cleanUrl("/blog/best-project-tools-for-small-teams-in-2026").path, "/blog/best-project-tools-for-small-teams-in-2026", "an ordinary slug stays");
  assert.equal(cl.cleanUrl("https://example.com/a").path, "/a");
});

test("counts what search crawlers waste; people, files and training crawlers do not count", async () => {
  const lines = [line("/"), line("/", 304), line("/old", 301), line("/old", 301), line("/gone", 404), line("/boom", 500), line("/admin", 403), line("/list?sort=price", 200), line("/app.css", 200), line("/x", 404, GPT), line("/secret?token=abc", 404, PERSON), "not a log line"];
  const r = await cl.analyse(lines, { resolver: none });
  assert.deepEqual([r.search.requests, r.search.wasted, r.totals.people, r.totals.unread], [9, 6, 1, 1]);
  assert.deepEqual([...r.waste.redirect], [["/old", 2]]);
  assert.deepEqual([...r.waste.parameters], [["/list?sort", 1]]);
  assert.equal(r.waste.missing.has("/x"), false);
  assert.equal(r.bots.find((b) => b.name === "Googlebot").unchanged, 1);
});

test("--verify leaves impostors out and tells an unanswered lookup from a wrong one", async () => {
  const resolver = {
    reverse: async (ip) => {
      if (ip === "192.0.2.10") return ["crawl-192-0-2-10.googlebot.com"];
      if (ip === "192.0.2.11") return ["googlebot.com.attacker.example"];
      if (ip === "192.0.2.12") return ["fake.googlebot.com"]; // anybody can set this name for an own address
      throw Object.assign(new Error("x"), { code: ip === "192.0.2.13" ? "ENOTFOUND" : "ETIMEOUT" });
    },
    lookup: async (name) => [{ address: name.startsWith("crawl") ? "192.0.2.10" : "198.51.100.1" }],
  };
  const ips = ["192.0.2.10", "192.0.2.10", "192.0.2.11", "192.0.2.12", "192.0.2.13", "192.0.2.14", "10.0.0.5"];
  const r = await cl.analyse(ips.map((ip) => line("/", 200, GOOGLE, ip)), { verify: true, resolver });
  const g = r.bots[0];
  assert.deepEqual([g.requests, g.impostor, g.unknown, r.proxied], [4, 3, 2, 1]);
});

test("the report and the JSON hold no address, no parameter value and no person's request", async () => {
  const root = dir();
  put(root, "logs/access.log", [line("/a?email=ada@example.com", 404), line("/people-only", 200, PERSON, "198.51.100.77"), line("/b", 200, BING, "2001:db8::5")].join("\n"));
  put(root, "logs/access.log.1.gz", gzipSync(`${line("/c", 301)}\n`));
  put(root, "logs/error.log", "2026/12/20 [error] 192.0.2.99");
  put(root, "sitemap.xml", "<urlset><url><loc>https://example.com/b/</loc></url><url><loc>https://example.com/never</loc></url></urlset>");
  put(root, ".claude/ideal-agentic-env.json", JSON.stringify({ growth: { aiCrawlers: { training: "block" } } }));
  const r = await cl.run(["logs", "--sitemap", "sitemap.xml", "--date", "2026-12-24"], { cwd: root, resolver: none });
  assert.equal(r.code, 0, r.lines.join("\n"));
  const md = readFileSync(join(root, "docs/growth/crawl-2026-12-24.md"), "utf8");
  for (const secret of ["192.0.2.", "198.51.100", "2001:db8", "ada@", "people-only"]) assert.ok(!md.includes(secret), secret);
  assert.match(md, /\/a\?email \| 1/);
  assert.match(md, /\| \/c \| 1 \|/, "the compressed file is read");
  assert.match(md, /asked for: 1 of 2[\s\S]*\/never/);
  const json = await cl.run(["logs", "--json"], { cwd: root, resolver: none });
  for (const secret of ["192.0.2.", "198.51.100", "2001:db8", "ada@"]) assert.ok(!json.lines[0].includes(secret), secret);
  assert.equal(JSON.parse(json.lines[0]).search.requests, 3);
});

test("a training crawler that comes although the owner blocks it is named", async () => {
  const root = dir();
  put(root, "access.log", line("/", 200, GPT));
  put(root, ".claude/ideal-agentic-env.json", JSON.stringify({ growth: { aiCrawlers: { training: "block" } } }));
  await cl.run(["access.log", "--out", "r.md"], { cwd: root });
  assert.match(readFileSync(join(root, "r.md"), "utf8"), /is `block`, but GPTBot still came[\s\S]*No search crawler came/);
});

test("--since, standard input and a sitemap index", async () => {
  const root = dir();
  const lines = [line("/old", 200, GOOGLE, "192.0.2.1", "01/Dec/2026:10:00:00 +0000"), line("/new")].join("\n");
  const r = await cl.run(["-", "--since", "2026-12-10", "--json"], { cwd: root, stdin: Readable.from([lines]) });
  assert.equal(JSON.parse(r.lines[0]).search.requests, 1);
  const pages = { "https://example.com/sitemap.xml": "<sitemapindex><sitemap><loc>https://example.com/s1.xml</loc></sitemap><sitemap><loc>https://other.example/s2.xml</loc></sitemap></sitemapindex>", "https://example.com/s1.xml": "<urlset><url><loc>https://example.com/a&amp;b</loc></url></urlset>" };
  const paths = await cl.readSitemap("https://example.com/sitemap.xml", async (u) => ({ ok: u in pages, status: 404, text: async () => pages[u] }));
  assert.deepEqual([...paths], ["/a&b"]);
});

test("wrong use and unusable logs exit 2 instead of reporting nothing", async () => {
  const root = dir();
  put(root, "common.log", `192.0.2.1 - - [20/Dec/2026:10:00:00 +0000] "GET / HTTP/1.1" 200 1`);
  put(root, "app.log", "server started\n");
  put(root, "empty.log", "");
  put(root, "bad.log.gz", "not gzip");
  const code = async (...argv) => (await cl.run(argv, { cwd: root })).code;
  assert.equal(await code(), 2);
  assert.equal(await code("common.log"), 2);
  assert.equal(await code("app.log"), 2);
  assert.equal(await code("empty.log"), 2);
  assert.equal(await code("common.log", "--top", "x"), 2);
  assert.equal(await code("common.log", "--nope"), 2);
  assert.equal(await code("common.log", "--since", "yesterday"), 2);
  await assert.rejects(cl.run(["missing.log"], { cwd: root }), /does not exist/);
  await assert.rejects(cl.run(["bad.log.gz"], { cwd: root }), /bad\.log\.gz/);
});
