// The seo-check script growth:setup installs, rendered as setup renders it, and growth's contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { createServer } from "node:http";
import { mkdirSync, mkdtempSync, readFileSync, writeFileSync, existsSync, statSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const BASE = "https://example.com";

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content));
}
function project(pkg, extra = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-growth-"));
  put(root, "package.json", pkg);
  put(root, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] } });
  for (const [rel, content] of Object.entries(extra)) put(root, rel, content);
  return root;
}

const nextProject = project({ dependencies: { next: "16.0.0", react: "19.2.0" }, scripts: { "seo:check": "node .github/scripts/seo-check.mjs" } });
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, nextProject);
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-seo-check-")), "seo-check.mjs");
writeFileSync(SCRIPT, plan.actions.find((a) => a.rel === ".github/scripts/seo-check.mjs").content);
const sc = await import(pathToFileURL(SCRIPT).href);

// ---------- setup contract ----------

test("growth setup adds the seo rule, the seo verify step, the growth settings and both scripts", () => {
  assert.deepEqual(plan.profiles, ["site", "ux"]);
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.full, [{ name: "seo", run: "npm run seo:check" }]);
  assert.equal(cfg.growth.aiCrawlers.training, "decide");
  assert.equal(cfg.growth.site.duplicateThreshold, sc.DEFAULTS.duplicateThreshold);
  const rule = plan.actions.find((a) => a.rel === ".claude/rules/growth/seo.md");
  assert.match(rule.content, /- "app\/\*\*\/\*\.tsx"/);
  assert.match(rule.content, /- "public\/robots\.txt"/);
  assert.ok(plan.actions.some((a) => a.rel === ".github/scripts/search-opportunities.mjs"));
});

test("the seo step needs a seo:check script; setup says how to add one", () => {
  const p = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ dependencies: { astro: "5.0.0" } }));
  assert.deepEqual(p.profiles, ["site"]);
  const cfg = JSON.parse(p.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.full ?? [], []);
  assert.ok(p.notes.some((n) => n.includes('"seo:check"')));
});

test("a React Native or Expo app is not a site", () => {
  const p = buildStackPlan(PLUGIN_ROOT, plugin, contract, project({ dependencies: { expo: "54.0.0", react: "19.1.0", "react-native": "0.81.0" } }));
  assert.ok(!p.profiles.includes("site"));
});

// ---------- fixture sites ----------

const prose = (seed) => Array.from({ length: 20 }, (_, i) => `${seed} covers point ${i}.`).join(" ");

function page(path, o = {}) {
  const title = o.title === undefined ? `Habitly - ${path}` : o.title;
  const description = o.description === undefined ? `A description of the ${path} page that is long enough to show in full.` : o.description;
  const canonical = o.canonical === undefined ? `${BASE}${path}` : o.canonical;
  const head = [
    title === null ? "" : `<title>${title}</title>`,
    description === null ? "" : `<meta name="description" content="${description}">`,
    canonical === null ? "" : `<link rel="canonical" href="${canonical}">`,
    o.robots ? `<meta name="robots" content="${o.robots}">` : "",
    o.og === false ? "" : `<meta property="og:image" content="${o.og ?? `${BASE}/og.png`}">`,
    ...(o.alternates ?? []).map(([lang, href]) => `<link rel="alternate" hreflang="${lang}" href="${BASE}${href}">`),
    ...(o.jsonLd ?? []).map((j) => `<script type="application/ld+json">${typeof j === "string" ? j : JSON.stringify(j)}</script>`),
  ].join("");
  const links = (o.links ?? []).map((l) => `<a href="${l}">${l}</a>`).join(" ");
  const h1 = o.h1 === undefined ? `<h1>${path}</h1>` : o.h1;
  const lang = o.lang === undefined ? "en" : o.lang;
  return `<!doctype html><html${lang ? ` lang="${lang}"` : ""}><head>${head}</head><body><nav>${links}</nav><main>${h1}<p>${o.body ?? prose(path)}</p></main></body></html>`;
}

const LOCALES = [["en", "/"], ["tr", "/tr/"], ["x-default", "/"]];
function cleanSite() {
  return {
    "index.html": page("/", { links: ["/pricing/", "/blog/post/", "/tr/"], alternates: LOCALES }),
    "tr/index.html": page("/tr/", { lang: "tr", links: ["/"], alternates: LOCALES }),
    "pricing/index.html": page("/pricing/", { links: ["/"] }),
    "blog/post/index.html": page("/blog/post/", {
      links: ["/"],
      jsonLd: [{ "@context": "https://schema.org", "@type": "Article", headline: "Post", datePublished: "2026-11-01" }],
      body: `<time datetime="2026-11-01">1 November 2026</time> ${prose("post")}`,
    }),
    "404.html": page("/404/", { title: "Not found", links: [] }),
    "sitemap.xml": `<?xml version="1.0"?><urlset>${["/", "/tr/", "/pricing/", "/blog/post/"].map((p, i) => `<url><loc>${BASE}${p}</loc><lastmod>2026-11-0${i + 1}</lastmod></url>`).join("")}</urlset>`,
    "og.png": "png",
    "robots.txt": `User-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n`,
  };
}

const DECIDED = { growth: { site: { baseUrl: BASE }, aiCrawlers: { search: "allow", training: "allow" } } };
async function check(files, { config = DECIDED, args = [] } = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-seo-site-"));
  for (const [rel, content] of Object.entries(files)) if (content !== null) put(root, `out/${rel}`, content);
  put(root, ".claude/ideal-agentic-env.json", config);
  const r = await sc.run(["--json", ...args], root);
  return { ...r, errors: r.result?.errors.map((e) => `${e.rule} ${e.where}`) ?? [], warnings: r.result?.warnings.map((w) => `${w.rule} ${w.where}`) ?? [] };
}
const withSite = (patch) => ({ ...cleanSite(), ...patch });

test("a clean site passes with no errors and no warnings", async () => {
  const r = await check(cleanSite());
  assert.deepEqual(r.errors, []);
  assert.deepEqual(r.warnings, []);
  assert.equal(r.code, 0);
  assert.equal(r.result.pages, 4);
});

test("robots.txt that blocks the whole site is an error in production, a note in a preview", async () => {
  const blocked = withSite({ "robots.txt": "User-agent: *\nDisallow: /\n" });
  assert.ok((await check(blocked)).errors.includes("robots-disallow-all /robots.txt (User-agent: *)"));
  const own = withSite({ "robots.txt": "User-agent: Googlebot\nDisallow: /\n\nUser-agent: *\nAllow: /\n" });
  assert.ok((await check(own)).errors.includes("robots-disallow-all /robots.txt (Googlebot)"));
  const preview = await check(blocked, { args: ["--preview"] });
  assert.ok(!preview.errors.some((e) => e.startsWith("robots-disallow-all")));
  assert.ok(preview.result.notes.some((n) => n.includes("preview")));
});

test("a production noindex on the home page or a sitemap page is an error; an unlisted noindex page is fine", async () => {
  const r = await check(withSite({ "index.html": page("/", { robots: "noindex", links: ["/pricing/", "/blog/post/", "/tr/"], alternates: LOCALES }), "pricing/index.html": page("/pricing/", { robots: "noindex, follow", links: ["/"] }) }));
  assert.ok(r.errors.includes("noindex /"));
  assert.ok(r.errors.includes("noindex /pricing"));
  const unlisted = await check(withSite({ "search/index.html": page("/search/", { robots: "noindex", title: null, canonical: null }) }));
  assert.deepEqual(unlisted.errors, []);
  const preview = await check(cleanSite(), { args: ["--preview"] });
  assert.ok(preview.warnings.includes("preview-indexable /"));
});

test("missing title, description and canonical are errors; a canonical to another host is an error", async () => {
  const r = await check(withSite({ "pricing/index.html": page("/pricing/", { title: null, description: null, canonical: null, links: ["/"] }), "tr/index.html": page("/tr/", { lang: "tr", canonical: "https://staging.example.net/tr/", links: ["/"], alternates: LOCALES }) }));
  for (const e of ["title-missing /pricing", "description-missing /pricing", "canonical-missing /pricing", "canonical-host /tr"]) assert.ok(r.errors.includes(e), `${e} in ${r.errors}`);
});

test("duplicate titles across indexable pages are an error", async () => {
  const r = await check(withSite({ "pricing/index.html": page("/pricing/", { title: "Habitly - /", links: ["/"] }) }));
  assert.ok(r.errors.some((e) => e.startsWith("title-duplicate")));
});

test("hreflang must point to an existing page that links back", async () => {
  const noReturn = await check(withSite({ "tr/index.html": page("/tr/", { lang: "tr", links: ["/"], alternates: [["tr", "/tr/"]] }) }));
  assert.ok(noReturn.errors.includes("hreflang /"));
  const missing = await check(withSite({ "index.html": page("/", { links: ["/pricing/", "/blog/post/", "/tr/"], alternates: [...LOCALES, ["de", "/de/"]] }) }));
  assert.ok(missing.errors.some((e) => e === "hreflang /"));
  assert.match(missing.result.errors.find((e) => e.rule === "hreflang").message, /\/de, which does not exist/);
});

test("JSON-LD that is not valid JSON or has no @type is an error", async () => {
  const r = await check(withSite({ "pricing/index.html": page("/pricing/", { links: ["/"], jsonLd: ['{"@type": "Product",}', { "@context": "https://schema.org", name: "x" }] }) }));
  assert.equal(r.errors.filter((e) => e === "jsonld-invalid /pricing").length, 2);
});

test("FAQPage and HowTo markup is only a warning: it no longer earns a rich result", async () => {
  const r = await check(withSite({ "pricing/index.html": page("/pricing/", { links: ["/"], jsonLd: [{ "@context": "https://schema.org", "@graph": [{ "@type": "FAQPage" }, { "@type": "Organization" }] }] }) }));
  assert.deepEqual(r.errors, []);
  assert.ok(r.warnings.includes("rich-result-gone /pricing"));
});

test("sitemap URLs must exist, be canonical and stay on the production host", async () => {
  const r = await check(
    withSite({
      "sitemap.xml": `<urlset>${["/", "/tr/", "/pricing/", "/blog/post/", "/gone/", "/old/"].map((p) => `<url><loc>${BASE}${p}</loc></url>`).join("")}<url><loc>https://other.example.org/x/</loc></url></urlset>`,
      "old/index.html": page("/old/", { canonical: `${BASE}/pricing/`, links: ["/"] }),
    }),
  );
  assert.ok(r.errors.includes("sitemap-url /gone"));
  assert.ok(r.errors.includes("sitemap-url /old"));
  assert.ok(r.errors.includes("sitemap-url /sitemap.xml"));
});

test("a sitemap index is followed", async () => {
  const files = cleanSite();
  files["sitemap-0.xml"] = files["sitemap.xml"].replace("<urlset>", "<urlset><url><loc>https://example.com/missing/</loc></url>");
  files["sitemap.xml"] = `<sitemapindex><sitemap><loc>${BASE}/sitemap-0.xml</loc></sitemap></sitemapindex>`;
  const r = await check(files);
  assert.deepEqual(r.errors, ["sitemap-url /missing"]);
  assert.deepEqual(r.result.sitemap, ["/sitemap.xml", "/sitemap-0.xml"]);
});

test("a page in the sitemap that no other page links to is an orphan", async () => {
  const r = await check(withSite({ "index.html": page("/", { links: ["/blog/post/", "/tr/"], alternates: LOCALES }) }));
  assert.deepEqual(r.errors, ["orphan /pricing"]);
});

test("near-duplicate pages are an error above the threshold, and the threshold is configurable", async () => {
  const same = `${prose("habit tracker for runners")} ${prose("streak")}`;
  const files = withSite({
    "pricing/index.html": page("/pricing/", { links: ["/", "/pricing-team/"], body: same }),
    "pricing-team/index.html": page("/pricing-team/", { links: ["/"], body: `${same} team` }),
  });
  assert.ok((await check(files)).errors.includes("near-duplicate /pricing"));
  const strict = await check(files, { config: { growth: { site: { baseUrl: BASE, duplicateThreshold: 0.999 }, aiCrawlers: { training: "allow" } } } });
  assert.ok(!strict.errors.some((e) => e.startsWith("near-duplicate")));
});

test("warnings: share image, lengths, lang, h1, x-default, article date, missing robots and sitemap", async () => {
  const r = await check(
    withSite({
      "pricing/index.html": page("/pricing/", { og: false, title: "Pricing", description: "Short.", lang: "", h1: "", links: ["/"] }),
      "blog/post/index.html": page("/blog/post/", { links: ["/"], jsonLd: [{ "@context": "https://schema.org", "@type": "BlogPosting", headline: "Post" }] }),
      "tr/index.html": page("/tr/", { lang: "tr", links: ["/"], alternates: [["en", "/"], ["tr", "/tr/"]] }),
      "robots.txt": null,
      "sitemap.xml": null,
    }),
  );
  assert.deepEqual(r.errors, []);
  for (const w of ["og-image-missing /pricing", "title-length /pricing", "description-length /pricing", "lang-missing /pricing", "h1 /pricing", "no-date /blog/post", "hreflang-x-default /tr", "no-robots /robots.txt", "no-sitemap /sitemap.xml"])
    assert.ok(r.warnings.includes(w), `${w} in ${r.warnings}`);
});

test("AI crawlers: an undecided training policy, a search bot blocked with its training bot, a policy robots.txt ignores", async () => {
  const undecided = await check(cleanSite(), { config: { growth: { site: { baseUrl: BASE } } } });
  assert.ok(undecided.warnings.includes("ai-training-undecided .claude/ideal-agentic-env.json"));
  const shared = withSite({ "robots.txt": `User-agent: GPTBot\nUser-agent: OAI-SearchBot\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n` });
  const r = await check(shared, { config: { growth: { site: { baseUrl: BASE }, aiCrawlers: { training: "block" } } } });
  const search = r.result.warnings.find((w) => w.rule === "ai-search-blocked");
  assert.match(search.message, /OAI-SearchBot.*shares a group with the training crawler GPTBot/);
  assert.ok(r.result.warnings.some((w) => w.rule === "ai-training-policy" && w.message.includes("ClaudeBot")));
  assert.ok(!r.result.warnings.some((w) => w.rule === "ai-training-policy" && w.message.includes("GPTBot")));
  const allow = await check(withSite({ "robots.txt": `User-agent: CCBot\nDisallow: /\n\nUser-agent: *\nAllow: /\nSitemap: ${BASE}/sitemap.xml\n` }));
  assert.ok(allow.result.warnings.some((w) => w.rule === "ai-training-policy" && w.message.includes("CCBot")));
  assert.deepEqual(allow.errors, []);
});

test("robots.txt matching follows RFC 9309: own group first, longest match, Allow wins a tie, * and $", () => {
  const r = sc.parseRobots("User-agent: *\nDisallow: /private\nAllow: /private/open\nDisallow: /*.pdf$\n\nUser-agent: GPTBot\nUser-agent: ClaudeBot\nDisallow: /\nSitemap: https://example.com/s.xml");
  assert.equal(sc.robotsAllows(r, "Googlebot", "/private/x"), false);
  assert.equal(sc.robotsAllows(r, "Googlebot", "/private/open/x"), true);
  assert.equal(sc.robotsAllows(r, "Googlebot", "/a/b.pdf"), false);
  assert.equal(sc.robotsAllows(r, "Googlebot", "/a/b.pdf?x"), true);
  assert.equal(sc.robotsAllows(r, "gptbot", "/"), false);
  assert.equal(sc.robotsAllows(r, "ClaudeBot", "/anything"), false);
  assert.deepEqual(r.sitemaps, ["https://example.com/s.xml"]);
  const tie = sc.parseRobots("User-agent: *\nDisallow: /a\nAllow: /a");
  assert.equal(sc.robotsAllows(tie, "x", "/a"), true);
});

test("pathKey and parsePage normalize what pages and links mean", () => {
  assert.deepEqual(sc.pathKey("/blog/post/index.html?x=1#y", "https://example.com/"), { host: "example.com", path: "/blog/post" });
  assert.deepEqual(sc.pathKey("../about.html", "https://Example.com/a/b/"), { host: "example.com", path: "/a/about" });
  assert.equal(sc.pathKey("mailto:x@example.com", "https://example.com/"), null);
  const p = sc.parsePage('<html lang="tr"><head><title>A &amp; B</title><meta content="d" name="Description"><link rel="canonical alternate" href="/x"></head><body><svg><title>icon</title></svg><a href="#top">t</a><a href="/y">y</a><main><h1>H</h1>Text</main></body></html>');
  assert.equal(p.title, "A & B");
  assert.equal(p.description, "d");
  assert.equal(p.canonical, "/x");
  assert.equal(p.lang, "tr");
  assert.deepEqual(p.links, ["/y"]);
  assert.equal(p.text, "H Text");
});

function serve(dir, redirects = {}) {
  const server = createServer((req, res) => {
    const url = new URL(req.url, "http://localhost");
    if (redirects[url.pathname]) {
      res.writeHead(301, { location: redirects[url.pathname] });
      return res.end();
    }
    let f = join(dir, url.pathname);
    if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
    if (!existsSync(f)) {
      res.writeHead(404, { "content-type": "text/html" });
      return res.end("<h1>Not found</h1>");
    }
    res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html; charset=utf-8" : f.endsWith(".xml") ? "application/xml" : f.endsWith(".png") ? "image/png" : "text/plain" });
    res.end(readFileSync(f));
  });
  return new Promise((resolve) => server.listen(0, "127.0.0.1", () => resolve(server)));
}

test("--url crawls a running preview from / and the sitemap, and reports redirects in the sitemap", async () => {
  const root = mkdtempSync(join(tmpdir(), "iae-seo-url-"));
  const files = withSite({ "orphan/index.html": page("/orphan/", { links: ["/"] }) });
  files["sitemap.xml"] = files["sitemap.xml"].replace("</urlset>", `<url><loc>${BASE}/orphan/</loc></url><url><loc>${BASE}/moved/</loc></url></urlset>`);
  for (const [rel, content] of Object.entries(files)) put(root, `site/${rel}`, content);
  put(root, ".claude/ideal-agentic-env.json", DECIDED);
  const server = await serve(join(root, "site"), { "/moved/": "/pricing/" });
  try {
    const r = await sc.run(["--json", "--url", `http://127.0.0.1:${server.address().port}`], root);
    const errors = r.result.errors.map((e) => `${e.rule} ${e.where}`);
    assert.ok(errors.includes("orphan /orphan"), errors.join("\n"));
    assert.ok(errors.includes("sitemap-url /moved"));
    assert.match(r.result.errors.find((e) => e.where === "/moved").message, /returns 301/);
    assert.equal(r.code, 1);
  } finally {
    server.close();
  }
});

test("--serve starts the preview, waits for it, and stops it afterwards", async () => {
  const root = mkdtempSync(join(tmpdir(), "iae-seo-serve-"));
  for (const [rel, content] of Object.entries(cleanSite())) put(root, `site/${rel}`, content);
  put(root, ".claude/ideal-agentic-env.json", DECIDED);
  const probe = await serve(root);
  const port = probe.address().port;
  await new Promise((r) => probe.close(r));
  put(
    root,
    "serve.mjs",
    `import { createServer } from "node:http"; import { readFileSync, existsSync, statSync } from "node:fs"; import { join } from "node:path";
setTimeout(() => createServer((req, res) => { let f = join("site", new URL(req.url, "http://x").pathname); if (existsSync(f) && statSync(f).isDirectory()) f = join(f, "index.html");
if (!existsSync(f)) { res.writeHead(404); return res.end(); } res.writeHead(200, { "content-type": f.endsWith(".html") ? "text/html" : f.endsWith(".png") ? "image/png" : "text/plain" }); res.end(readFileSync(f)); }).listen(${port}, "127.0.0.1"), 300);`,
  );
  const r = await sc.run(["--json", "--url", `http://127.0.0.1:${port}`, "--serve", "node serve.mjs"], root);
  assert.deepEqual(r.result.errors, []);
  assert.equal(r.code, 0);
  await new Promise((res) => setTimeout(res, 200));
  const after = await fetch(`http://127.0.0.1:${port}/`).then(() => "up", () => "down");
  assert.equal(after, "down");
});

/** Runs seo-check against a server with the given routes: a number is a status, { to } a redirect, a string HTML. */
async function crawlRoutes(routes, { config = DECIDED, args = [] } = {}) {
  const server = createServer((req, res) => {
    const path = new URL(req.url, "http://localhost").pathname;
    const route = routes[path] ?? (path === "/og.png" ? "png" : 404);
    if (route.to) res.writeHead(308, { location: route.to });
    else res.writeHead(typeof route === "number" ? route : 200, { "content-type": req.url.endsWith(".xml") ? "application/xml" : req.url.endsWith(".txt") ? "text/plain" : req.url.endsWith(".png") ? "image/png" : "text/html" });
    res.end(typeof route === "string" ? route : "");
  });
  await new Promise((resolve) => server.listen(0, "127.0.0.1", resolve));
  const root = mkdtempSync(join(tmpdir(), "iae-seo-routes-"));
  put(root, ".claude/ideal-agentic-env.json", config);
  try {
    const r = await sc.run(["--json", "--url", `http://127.0.0.1:${server.address().port}`, ...args], root);
    return { ...r, errors: r.result?.errors.map((e) => `${e.rule} ${e.where}`) ?? [] };
  } finally {
    server.close();
  }
}

test("--url fails when the home page is not a page, instead of passing with nothing checked", async () => {
  for (const home of [500, 404, 401, { to: "https://login.invalid/" }, { to: "/" }]) {
    const r = await crawlRoutes({ "/": home });
    assert.ok(r.errors.includes("home-unreachable /"), `${JSON.stringify(home)}: ${r.errors.join(", ")}`);
    assert.equal(r.code, 1);
  }
});

test("--url follows the home page's redirect, also to the production host, and checks what it lands on", async () => {
  for (const to of ["/en", `${BASE}/en`]) {
    const r = await crawlRoutes({ "/": { to }, "/en": page("/en", { title: null }) });
    assert.deepEqual(r.errors, ["title-missing /en"]);
  }
  const hidden = await crawlRoutes({ "/": { to: "/en" }, "/en": page("/en", { robots: "noindex" }) });
  assert.deepEqual(hidden.errors, ["noindex /en"]);
});

test("--url checks every page of a site that redirects to a trailing slash", async () => {
  const sitemap = `<urlset><url><loc>${BASE}/</loc></url><url><loc>${BASE}/pricing/</loc></url></urlset>`;
  const r = await crawlRoutes({
    "/": page("/", { links: ["/pricing/", "/about"] }),
    "/sitemap.xml": sitemap,
    "/pricing": { to: "/pricing/" },
    "/pricing/": page("/pricing/", { links: ["/"] }),
    "/about": { to: "/about/" },
    "/about/": page("/about/", { description: null }),
  });
  assert.deepEqual(r.errors, ["description-missing /about"]);
});

test("--url reports a sitemap URL that only redirects to its trailing slash, and a linked page that answers 5xx", async () => {
  const r = await crawlRoutes({
    "/": page("/", { links: ["/broken", "/gone"] }),
    "/sitemap.xml": `<urlset><url><loc>${BASE}/pricing</loc></url></urlset>`,
    "/pricing": { to: "/pricing/" },
    "/pricing/": page("/pricing/", { links: ["/"] }),
    "/broken": 500,
  });
  assert.ok(r.errors.includes("sitemap-url /pricing"), r.errors.join(", "));
  assert.ok(r.errors.includes("server-error /broken"), r.errors.join(", "));
  assert.deepEqual(r.errors.filter((e) => e.endsWith(" /gone")), ["broken-link /gone"], "a 404 link is not a server error");
});

test("--serve refuses when something else already answers at the address", async () => {
  const r = await crawlRoutes({ "/": page("/") }, { args: ["--serve", "node -e 0"] });
  assert.equal(r.code, 2);
  assert.match(r.lines[0], /something already answers/);
});

test("usage problems exit 2 with a hint", async () => {
  const root = mkdtempSync(join(tmpdir(), "iae-seo-usage-"));
  const missing = await sc.run([], root);
  assert.equal(missing.code, 2);
  assert.match(missing.lines[0], /build the site first/);
  put(root, "out/app.js", "");
  assert.match((await sc.run([], root)).lines[0], /server-rendered site needs --url/);
  await assert.rejects(sc.run(["--bogus"], root), /unknown argument/);
});

// ---------- links, structured data, images (0.8.0) ----------

const linked = (o, more = {}) => withSite({ "index.html": page("/", { alternates: LOCALES, ...o, links: ["/pricing/", "/blog/post/", "/tr/", ...(o.links ?? [])] }), ...more });

test("a broken internal link is an error that names the page it is on; files, redirects and ignored paths are fine", async () => {
  const broken = await check(linked({ links: ["/nope/", "/guide.pdf", "https://other.example/nope", "mailto:a@example.com", "#top"] }, { "guide.pdf": "pdf" }));
  assert.deepEqual(broken.errors, ["broken-link /nope"]);
  assert.match(broken.result.errors[0].message, /linked from \/$/);
  const redirects = await check(linked({ links: ["/old/", "/docs/a", "/u/ada"] }, { _redirects: "/old /pricing 301\n/docs/* /pricing 301\n/u/:name /pricing 301\n" }));
  assert.deepEqual(redirects.errors, []);
  const config = { growth: { ...DECIDED.growth, site: { baseUrl: BASE, ignoreLinks: ["/api"] } } };
  assert.deepEqual((await check(linked({ links: ["/api/export", "/apix"] }), { config })).errors, ["broken-link /apix"]);
});

test("relative links and a site under a base path are resolved like a browser does", async () => {
  const relative = await check(withSite({ "pricing/index.html": page("/pricing/", { links: ["../", "../blog/post/", "./plans/"] }), "pricing/plans/index.html": page("/pricing/plans/", { links: ["/"] }) }));
  assert.deepEqual(relative.errors, []);
  const config = { growth: { ...DECIDED.growth, site: { baseUrl: `${BASE}/app/` } } };
  const based = await check({ "index.html": page("/app/", { links: ["/app/pricing/", "/app/nope/"] }), "pricing/index.html": page("/app/pricing/", { links: ["/app/"] }), "og.png": "png" }, { config });
  assert.deepEqual(based.errors.filter((e) => e.startsWith("broken")), ["broken-link /nope"]);
});

test("--url: a linked 404, a redirect loop and a redirect chain", async () => {
  const r = await crawlRoutes({
    "/": page("/", { links: ["/gone", "/a", "/x", "/self", "/members"] }),
    "/a": { to: "/b" },
    "/b": { to: "/c" },
    "/c": page("/c", { links: ["/"] }),
    "/x": { to: "/y" },
    "/y": { to: "/x" },
    "/self": { to: "/self" },
    "/members": 401,
  });
  assert.deepEqual(r.errors.sort(), ["broken-link /gone", "redirect-loop /self", "redirect-loop /x"]);
  const chain = r.result.warnings.filter((w) => w.rule === "redirect-chain");
  assert.equal(chain.length, 1);
  assert.match(chain[0].message, /^\/a -> \/b -> \/c: .*linked from \/\)/);
});

test("structured data without a property Google requires is an error; honest markup without a rating only a warning", async () => {
  const problems = (...blocks) => sc.structuredDataProblems(blocks).map((p) => `${p.rich ? "warn: " : ""}${p.message}`);
  const event = { "@type": "MusicEvent", name: "Gig", startDate: "2027-03-01T20:00+03:00", location: { "@type": "Place", address: "Street 1" } };
  assert.deepEqual(problems(event), []);
  assert.deepEqual(problems({ ...event, location: undefined }), ["MusicEvent without location, which Google requires"]);
  assert.deepEqual(problems({ ...event, location: { "@type": "VirtualLocation", url: "https://example.com" } }), []);
  assert.deepEqual(problems({ ...event, startDate: "1 March 2027" }), ['MusicEvent.startDate is not an ISO 8601 date ("1 March 2027")']);
  assert.deepEqual(problems({ "@graph": [{ "@type": "JobPosting", title: "Dev", description: "d", datePosted: "2026-12-01", hiringOrganization: { "@id": "#org" }, applicantLocationRequirements: { "@type": "Country", name: "TR" } }, { "@type": "Organization", "@id": "#org", name: "O" }] }), []);
  assert.deepEqual(problems({ "@type": "Product", name: "P", offers: { "@type": "Offer", priceCurrency: "EUR" } }), ["Product without offers.price or offers.priceSpecification.price or offers.lowPrice, which Google requires"]);
  assert.deepEqual(problems({ "@type": "Product", name: "P", offers: [{ "@type": "Offer", price: 0 }] }), []);
  assert.deepEqual(problems({ "@type": "WebApplication", name: "A", offers: { price: "0" } }), ["warn: WebApplication without aggregateRating or review: valid, but it earns no rich result; add one only when it is real"]);
  assert.deepEqual(problems({ "@type": "Product", name: "P", aggregateRating: { "@type": "AggregateRating", ratingValue: 4.5 } }), ["AggregateRating without ratingCount or reviewCount, which Google requires"]);
  assert.deepEqual(problems({ "@type": "Review", author: "Ada", reviewRating: { ratingValue: 5 } }), ["Review without itemReviewed, which Google requires"]);
  const crumbs = (...items) => ({ "@type": "BreadcrumbList", itemListElement: items });
  assert.deepEqual(problems(crumbs({ position: 1, name: "Home", item: BASE }, { position: 2, name: "Here" })), []);
  assert.deepEqual(problems(crumbs({ name: "Home" }, { position: 2, item: { "@id": BASE, name: "Here" } })), ["BreadcrumbList item 1 without position and item, which Google requires"]);
  assert.deepEqual(problems({ "@type": "QAPage", mainEntity: { "@type": "Question", name: "Q", answerCount: 0 } }), []);
  assert.deepEqual(problems({ "@type": ["Organization", "Brand"] }, { "@type": "Article", headline: "h" }, { "@type": "FAQPage" }), [], "no required property");

  const r = await check(linked({ jsonLd: [{ "@type": "Recipe", name: "Soup" }] }));
  assert.deepEqual([r.errors, r.code], [["jsonld-required /"], 1]);
});

test("a share image that does not exist is an error; one on another host is not requested", async () => {
  assert.deepEqual((await check(linked({ og: `${BASE}/missing.png` }))).errors, ["og-image-broken /"]);
  assert.deepEqual((await check(linked({ og: "https://cdn.example/x.png" }))).errors, []);
  assert.deepEqual((await check(linked({ og: "/og.png" }))).warnings, ["og-image-relative /"]);
  const served = await crawlRoutes({ "/": page("/", { og: `${BASE}/share?id=1` }), "/share": "<h1>not an image</h1>" });
  assert.match(served.result.errors.find((e) => e.rule === "og-image-broken").message, /is text\/html, not an image/);
});

test("images without alt, and pages far from the home page or cut off from it, are warnings", async () => {
  const body = `${prose("home")}<img src="/a.png"><img src="/b.png" alt=""><img src="/c.png" alt="A cat"><img src="/d.png" aria-hidden="true">`;
  const alt = await check(linked({ body }));
  assert.deepEqual([alt.errors, alt.warnings], [[], ["img-alt /"]]);
  assert.match(alt.result.warnings[0].message, /^1 <img> without alt: \/a\.png /);

  const far = {};
  for (let i = 1; i <= 6; i++) far[`p${i}/index.html`] = page(`/p${i}/`, { links: i < 6 ? [`/p${i + 1}/`] : ["/"] });
  far["i1/index.html"] = page("/i1/", { links: ["/i2/"] });
  far["i2/index.html"] = page("/i2/", { links: ["/i1/"] });
  const depth = (await check(linked({ links: ["/p1/"] }, far))).result.warnings.filter((w) => w.rule === "click-depth").map((w) => w.message);
  assert.deepEqual(depth, ["2 page(s) are more than 4 clicks from the home page: /p5 (5), /p6 (6)", "2 page(s) cannot be reached from the home page by links: /i1, /i2"]);
});

test("sitemap dates: missing, not a date, in the future, or the same build time everywhere", async () => {
  const sitemap = (...dates) => ({ "sitemap.xml": `<urlset>${["/", "/tr/", "/pricing/", "/blog/post/", "/more/"].slice(0, dates.length).map((p, i) => `<url><loc>${BASE}${p}</loc>${dates[i] ? `<lastmod>${dates[i]}</lastmod>` : ""}</url>`).join("")}</urlset>`, "more/index.html": page("/more/", { links: ["/"] }) });
  const messages = async (...dates) => (await check(linked({ links: ["/more/"] }, sitemap(...dates)))).result.warnings.filter((w) => w.rule === "sitemap-lastmod").map((w) => w.message);
  assert.deepEqual(await messages("2026-11-01", "2026-11-01T10:00:00Z", "2026-11"), []);
  assert.deepEqual(await messages("2026-11-01", null), ["1 of 2 URLs have no <lastmod>"]);
  assert.match((await messages("01.11.2026", "2999-01-01")).join(), /not a past W3C date: 01\.11\.2026 .*2999-01-01/);
  assert.match((await messages(...Array(5).fill("2026-12-01T10:00:00.000Z"))).join(), /build time/);
});
