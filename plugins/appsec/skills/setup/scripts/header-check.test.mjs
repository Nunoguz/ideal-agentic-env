// header-check.mjs, rendered as setup renders it: the judgements one by one, then the command against real local servers.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { createServer } from "node:net";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { apply } from "./scaffold-lib.mjs";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const CONFIG = ".claude/ideal-agentic-env.json";
function project(headers, files = {}) {
  const root = mkdtempSync(join(tmpdir(), "iae-headers-"));
  const write = (rel, body) => {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof body === "string" ? body : JSON.stringify(body, null, 2));
  };
  write(CONFIG, { verify: { fast: [], full: [] }, ...(headers ? { appsec: { headers } } : {}) });
  for (const [rel, body] of Object.entries(files)) write(rel, body);
  apply(root, buildStackPlan(PLUGIN_ROOT, plugin, contract, root).actions);
  return root;
}
const { inlineScripts, judge, loadSettings, parseCookie, parsePolicy } = await import(pathToFileURL(join(project(), ".github/scripts/header-check.mjs")).href);

const STRICT = "default-src 'self'; script-src 'nonce-abc' 'strict-dynamic'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'";
const GOOD = { "content-type": "text/html; charset=utf-8", "content-security-policy": STRICT, "x-content-type-options": "nosniff", "referrer-policy": "strict-origin-when-cross-origin", "strict-transport-security": "max-age=31536000" };
const of = (change = {}, { body = "<h1>Hi</h1>", cookies = [], settings, again } = {}) => {
  const headers = Object.fromEntries(Object.entries({ ...GOOD, ...change }).filter(([, v]) => v !== null));
  return judge({ status: 200, headers, cookies, body }, settings, again).map(([level, rule, text]) => `${level} ${rule}: ${text}`);
};
const csp = (value, options) => of({ "content-security-policy": `${value}; object-src 'none'; base-uri 'none'; frame-ancestors 'none'` }, options);

test("a page with every header has no finding", () => assert.deepEqual(of(), []));

test("each missing header is its own finding", () => {
  assert.match(of({ "content-security-policy": null, "x-frame-options": "DENY" }).join(), /^fail csp: no Content-Security-Policy$/);
  assert.match(of({ "x-content-type-options": null }).join(), /^fail content-type: .*nosniff/);
  assert.match(of({ "referrer-policy": null }).join(), /^warn referrer/);
  assert.match(of({ "referrer-policy": "unsafe-url" }).join(), /^fail referrer/);
  assert.match(of({ "strict-transport-security": null }).join(), /^warn hsts/);
  assert.deepEqual(of({ "strict-transport-security": null }, { settings: { hsts: "proxy" } }), []);
  assert.match(of({ "strict-transport-security": "max-age=86400" }).join(), /^warn hsts: .*86400 seconds/);
  assert.match(of({ "x-powered-by": "Express", server: "nginx/1.29.0" }).join(), /X-Powered-By: Express.*Server: nginx\/1\.29\.0/);
  assert.deepEqual(of({ server: "cloudflare" }), [], "a name without a version");
});

test("a policy that only reports warns", () => {
  const r = of({ "content-security-policy": null, "content-security-policy-report-only": STRICT, "x-frame-options": "SAMEORIGIN" });
  assert.equal(r.length, 1);
  assert.match(r[0], /^warn csp: .*only reports/);
});

test("weak script rules fail, strict ones pass", () => {
  assert.match(csp("script-src 'self' 'unsafe-inline'").join(), /^fail csp: 'unsafe-inline'/);
  assert.deepEqual(csp("script-src 'self' 'unsafe-inline' 'nonce-abc'"), [], "browsers that know nonces ignore 'unsafe-inline'");
  for (const open of ["*", "https:", "data:"]) assert.match(csp(`script-src 'self' ${open}`).join(), /^fail csp: scripts may come from/, open);
  assert.deepEqual(csp("script-src 'nonce-abc' 'strict-dynamic' https:"), [], "a fallback for old browsers");
  assert.match(csp("script-src 'self' 'unsafe-eval'").join(), /^warn csp: 'unsafe-eval'/);
  assert.match(csp("img-src 'self'").join(), /neither script-src nor default-src/);
  assert.match(of({ "content-security-policy": "default-src 'self'; frame-ancestors 'none'" }).join("\n"), /object-src[\s\S]*base-uri/);
});

test("a nonce that repeats fails", () => {
  const again = (nonce) => ({ headers: { "content-security-policy": STRICT.replace("abc", nonce) } });
  assert.match(of({}, { again: again("abc") }).join(), /^fail csp: the nonce is the same/);
  assert.deepEqual(of({}, { again: again("def") }), []);
});

test("a policy that blocks the page's own inline script fails", () => {
  const hash = createHash("sha256").update("window.start = 1;").digest("base64");
  assert.match(csp("script-src 'self'", { body: "<script>window.start = 1;</script>" }).join(), /^fail csp: the policy blocks 1 inline script.*window\.start/);
  assert.deepEqual(csp(`script-src 'self' 'sha256-${hash}'`, { body: "<script>window.start = 1;</script>" }), []);
  assert.deepEqual(csp("script-src 'nonce-abc'", { body: '<script type="module" nonce="abc">window.start = 1;</script>' }), []);
  assert.equal(csp("script-src 'nonce-abc'", { body: '<script nonce="old">window.start = 1;</script>' }).length, 1);
  assert.deepEqual(csp("script-src 'self'", { body: '<script type="application/json">{"a":1}</script><script src="/a.js"></script><!-- <script>x</script> -->' }), []);
  assert.equal(inlineScripts('<script type="importmap">{}</script>').length, 1, "an import map needs a permission too");
});

test("framing needs a header, not a <meta> policy", () => {
  const meta = `<meta http-equiv="Content-Security-Policy" content="${STRICT.replaceAll('"', "'")}">`;
  const r = of({ "content-security-policy": null }, { body: meta });
  assert.equal(r.length, 1, r.join("\n"));
  assert.match(r[0], /^fail framing/);
  assert.deepEqual(of({ "content-security-policy": "frame-ancestors 'none'" }, { body: meta }), [], "a static host that can only set the framing header");
  assert.match(of({ "content-security-policy": STRICT.replace("frame-ancestors 'none'", "frame-ancestors *") }).join(), /^fail framing/);
});

test("an API answer needs no page headers", () => {
  const api = { "content-type": "application/json", "content-security-policy": null, "referrer-policy": null };
  assert.deepEqual(of(api, { body: "{}" }), []);
  assert.match(of({ ...api, "x-content-type-options": null }, { body: "{}" }).join(), /nosniff/);
});

test("cookies: a session fails, a preference warns, a CSRF token may be read", () => {
  const cookie = (line) => of({}, { cookies: [line] });
  assert.deepEqual(cookie("__Host-session=x; Path=/; HttpOnly; Secure; SameSite=Lax"), []);
  assert.equal(cookie("session=x").filter((f) => f.startsWith("fail cookie: session")).length, 3);
  assert.deepEqual(cookie("theme=dark").map((f) => f.split(" ")[0]), ["warn", "warn", "warn"]);
  assert.deepEqual(cookie("XSRF-TOKEN=x; Secure; SameSite=Strict"), []);
  assert.match(cookie("embed=x; HttpOnly; SameSite=None").join(), /^fail cookie: embed: no Secure/);
  assert.match(cookie("__Host-session=x; Path=/app; HttpOnly; Secure; SameSite=Lax").join(), /browsers refuse/);
  assert.deepEqual(cookie("session=; Max-Age=0; Path=/"), [], "a cookie that is deleted");
  assert.deepEqual(parseCookie("a=b=c; Path=/x; HttpOnly"), { name: "a", empty: false, flags: { path: "/x", httponly: "" } });
});

test("a copied Origin with credentials fails; a fixed one passes", () => {
  const cors = (origin, credentials = "true") => of({ "access-control-allow-origin": origin, "access-control-allow-credentials": credentials });
  assert.match(cors("https://header-check.invalid").join(), /^fail cors/);
  assert.match(cors("null").join(), /^fail cors/);
  assert.deepEqual(cors("https://app.example"), []);
  assert.deepEqual(cors("*", null), []);
});

test("the first of two equal directives counts, as in a browser", () => assert.deepEqual(parsePolicy("script-src 'self'; SCRIPT-SRC *")["script-src"], ["'self'"]));

test("a wrong configuration is an error, never a pass", () => {
  const error = (h, env = {}) => loadSettings(project(h), env)?.error ?? "";
  assert.match(error({ pages: [] }), /at least one path/);
  assert.match(error({ pages: ["/"], url: "https://shop.example" }), /this machine/);
  assert.match(error({ pages: ["//evil.example"] }), /starts with/);
  assert.match(error({ pages: ["/"], accept: [{ rule: "cookie", reason: "ok" }] }), /at least 10/);
  assert.match(error({ pages: ["/"], accept: [{ rule: "nothing", reason: "a long enough reason" }] }), /needs a rule/);
  const login = { pages: [{ path: "/login", method: "POST", json: { password: "$TEST_PASSWORD" } }] };
  assert.match(error(login), /no TEST_PASSWORD/);
  assert.equal(loadSettings(project(login), { TEST_PASSWORD: "x" }).pages[0].body, '{"password":"x"}');
  assert.equal(loadSettings(project()), null);
});

const freePort = () => new Promise((done) => {
  const s = createServer().listen(0, "127.0.0.1", () => {
    const { port } = s.address();
    s.close(() => done(port));
  });
});
/** A small application. FIXED=1 is the repaired one. */
const APP = `import { createServer } from "node:http";
import { randomBytes } from "node:crypto";
const fixed = process.argv[3] === "fixed";
createServer((req, res) => {
  if (fixed) { res.setHeader("X-Content-Type-Options", "nosniff"); res.setHeader("Referrer-Policy", "strict-origin-when-cross-origin"); res.setHeader("Strict-Transport-Security", "max-age=31536000"); }
  if (req.url === "/old") return res.writeHead(302, { location: "/" }).end();
  if (req.url === "/login") return res.setHeader("Set-Cookie", fixed ? "__Host-session=1; Path=/; HttpOnly; Secure; SameSite=Lax" : "session=1").setHeader("Content-Type", "application/json").end("{}");
  const nonce = randomBytes(16).toString("base64");
  if (fixed) res.setHeader("Content-Security-Policy", \`script-src 'nonce-\${nonce}'; object-src 'none'; base-uri 'none'; frame-ancestors 'none'\`);
  res.writeHead(req.url === "/" ? 200 : 404, { "content-type": "text/html" }).end(\`<script nonce="\${nonce}">1</script>\`);
}).listen(Number(process.argv[2]), "127.0.0.1");`;
async function command(kind, extra = {}) {
  const port = await freePort();
  const pages = ["/", { path: "/nothing", status: 404 }, { path: "/login", method: "POST", json: {} }];
  const root = project({ start: `"${process.execPath}" app.mjs ${port} ${kind}`, url: `http://127.0.0.1:${port}`, pages, ...extra }, { "app.mjs": APP });
  const r = spawnSync(process.execPath, [".github/scripts/header-check.mjs"], { cwd: root, encoding: "utf8", timeout: 60000 });
  return { ...r, port };
}

test("the command: an app without headers fails, the repaired one passes, and the server is stopped", async () => {
  const [bad, good] = await Promise.all([command("bad"), command("fixed")]);
  assert.equal(bad.status, 1, bad.stdout + bad.stderr);
  assert.match(bad.stdout, /\/ \[csp\] no Content-Security-Policy[\s\S]*\/nothing \[framing\][\s\S]*POST \/login \[cookie\] session: no HttpOnly/);
  assert.equal(good.status, 0, good.stdout + good.stderr);
  assert.match(good.stdout, /3 page\(s\), 0 error\(s\), 0 warning\(s\)/);
  await assert.rejects(fetch(`http://127.0.0.1:${good.port}/`), "the started server is gone");
});

test("the command: accepted findings pass with their reason, a leftover entry warns, a redirect and a dead server fail", async () => {
  const accept = [{ rule: "cookie", name: "session", reason: "an invented reason for this test" }, { rule: "cors", reason: "an invented reason for this test" }];
  const [accepted, redirect, dead] = await Promise.all([
    command("bad", { pages: [{ path: "/login", method: "POST" }], accept }),
    command("fixed", { pages: ["/old"] }),
    command("fixed", { start: `"${process.execPath}" -e "process.exit(1)"` }),
  ]);
  assert.match(accepted.stdout, /accepted POST \/login \[cookie\][\s\S]*matches nothing any more/);
  assert.match(redirect.stdout, /redirects to \//);
  assert.deepEqual([redirect.status, dead.status], [1, 1]);
  assert.match(dead.stdout, /did not answer/);
});

test("without pages it says that nothing was checked", () => {
  const r = spawnSync(process.execPath, [".github/scripts/header-check.mjs"], { cwd: project(), encoding: "utf8" });
  assert.equal(r.status, 0);
  assert.match(r.stdout, /NOTHING CHECKED/);
});
