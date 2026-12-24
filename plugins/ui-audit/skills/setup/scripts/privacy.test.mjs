// Anonymization and the secret scan fail closed (plan §5 U2): for each guard, the block path and the allow path.
// Secret-shaped test values are assembled at run time, so no literal token sits in the repository.
import { test } from "node:test";
import assert from "node:assert/strict";
import { load } from "./engine.mjs";

const { routeIds } = await load("core/record.mjs");
const { anonymizeHar, fakeLike, findSecrets, scanHar, assertNoSecrets, ANONYMIZED_MARK } = await load("core/privacy.mjs");
const { SafetyError } = await load("core/safety.mjs");

const json = (v) => ({ mimeType: "application/json", text: JSON.stringify(v) });
const entry = (method, url, body, { status = 200, reqHeaders = [], resHeaders = [], post = null } = {}) => ({
  request: { method, url, headers: reqHeaders, cookies: [{ name: "sid", value: "s3cr3t" }], ...(post ? { postData: post } : {}) },
  response: { status, headers: resHeaders, cookies: [{ name: "sid", value: "s3cr3t" }], content: body },
});
const har = (...entries) => ({ log: { version: "1.2", entries } });

const USERS = har(
  entry("GET", "http://localhost:3000/api/users", json([{ id: "usr_84721", name: "Ayşe Yılmaz", email: "ayse.yilmaz@corp.example", age: 41, orderId: 99123 }]), {
    reqHeaders: [{ name: "Authorization", value: "Token abc" }, { name: "Cookie", value: "sid=1" }, { name: "Accept", value: "application/json" }],
    resHeaders: [{ name: "Set-Cookie", value: "sid=2" }, { name: "Content-Type", value: "application/json" }, { name: "X-Request-Id", value: "r-1" }],
  }),
  entry("GET", "http://localhost:3000/api/users/usr_84721?email=ayse.yilmaz%40corp.example", json({ id: "usr_84721", name: "Ayşe Yılmaz", page: 2 })),
  entry("GET", "http://localhost:3000/assets/app.js", { mimeType: "text/javascript", text: "x" }),
  entry("POST", "http://localhost:3000/api/orders", { mimeType: "", text: "" }, { status: 0 }),
);

test("anonymize: credentials and every header outside the allow-list are dropped; cookies are emptied", () => {
  const out = anonymizeHar(USERS, { keep: (u) => u.includes("/api/") });
  const text = JSON.stringify(out);
  for (const bad of ["Authorization", "authorization", "Cookie", "Set-Cookie", "set-cookie", "s3cr3t", "x-request-id", "Token abc"]) assert.ok(!text.includes(bad), `${bad} must be gone`);
  assert.deepEqual(out.log.entries[0].request.headers, [{ name: "accept", value: "application/json" }]);
  assert.deepEqual(out.log.entries[0].response.headers, [{ name: "content-type", value: "application/json" }]);
  assert.equal(out.log.comment, ANONYMIZED_MARK);
});

test("anonymize: names, emails and ids become fixed fakes of the same length, the same in bodies and URLs", () => {
  const out = anonymizeHar(USERS, { keep: (u) => u.includes("/api/") });
  const [list, detail] = out.log.entries;
  const user = JSON.parse(list.response.content.text)[0];
  const text = JSON.stringify(out);
  for (const pii of ["Ayşe", "Yılmaz", "ayse.yilmaz", "usr_84721", "99123"]) assert.ok(!text.includes(pii), `${pii} must be gone`);
  assert.equal(user.name.length, "Ayşe Yılmaz".length);
  assert.match(user.name, /^[A-Z][a-z]{3} [A-Z][a-z]{5}$/);
  assert.equal(user.email.length, "ayse.yilmaz@corp.example".length);
  assert.match(user.email, /^[a-z]+\.[a-z]+@[a-z]+\.[a-z]+$/);
  assert.equal(user.id.length, "usr_84721".length);
  assert.match(user.id, /^[a-z]{3}_\d{5}$/);
  assert.equal(String(user.orderId).length, 5);
  assert.equal(user.age, 41, "other numbers stay");
  // The detail URL uses the same fake id and email, so replay finds it after the app follows the faked list.
  assert.equal(new URL(detail.request.url).pathname, `/api/users/${user.id}`);
  assert.equal(new URL(detail.request.url).searchParams.get("email"), user.email);
  assert.equal(JSON.parse(detail.response.content.text).id, user.id);
  assert.equal(JSON.parse(detail.response.content.text).page, 2, "a short id-like number is kept");
});

test("anonymize: the same recording gives the same fixture (fixed fakes), aborted requests and other URLs are left out", () => {
  const a = anonymizeHar(USERS, { keep: (u) => u.includes("/api/") });
  const b = anonymizeHar(structuredClone(USERS), { keep: (u) => u.includes("/api/") });
  assert.deepEqual(a, b);
  assert.equal(a.log.entries.length, 2);
  assert.ok(!a.log.entries.some((e) => e.request.url.includes("app.js") || e.request.method === "POST"));
  assert.equal(fakeLike("Ab-12", 3), fakeLike("Ab-12", 3));
  assert.equal(fakeLike("Ab-12", 3).length, 5);
});

test("anonymize: request bodies are anonymized like answers; data.anonymize keys are faked or dropped", () => {
  const h = har(entry("POST", "http://localhost:3000/api/search", json({ hits: [] }), { post: { mimeType: "application/json", text: JSON.stringify({ customerName: "Mehmet Öz", note: "write to me@home.example" }) } }), entry("GET", "http://localhost:3000/api/me", json({ loyaltyCode: "GOLD-7781", secretAnswer: "blue" })));
  const out = anonymizeHar(h, { fakeKeys: ["loyaltyCode"], dropKeys: ["secretAnswer"] });
  const post = JSON.parse(out.log.entries[0].request.postData.text);
  assert.notEqual(post.customerName, "Mehmet Öz");
  assert.equal(post.customerName.length, "Mehmet Öz".length);
  assert.ok(!post.note.includes("me@home.example"));
  const me = JSON.parse(out.log.entries[1].response.content.text);
  assert.notEqual(me.loyaltyCode, "GOLD-7781");
  assert.match(me.loyaltyCode, /^[A-Z]{4}-\d{4}$/);
  assert.equal(me.secretAnswer, "xxxx");
});

test("anonymize: an id that a screen's route names is kept in bodies and URLs, every other id is faked", () => {
  const id = "586d727b-c470-49f6-8d3c-569bec4a56db";
  const other = "e377c37d-2c7d-427e-ae9f-2e81f3d7fa74";
  const h = har(entry("GET", "http://localhost/api/items", json([{ id }, { id: other }])), entry("GET", `http://localhost/api/items/${id}`, json({ id, number: 7, ownerId: 12345 })), entry("GET", `http://localhost/api/items/${other}`, json({ id: other })));
  const keepIds = routeIds([{ route: `/items/${id}?tab=loans&by=ada@example.com` }, { deepLink: "app://x" }, { route: "/" }]);
  assert.deepEqual(keepIds, ["items", id, "loans"], "an address in a route is no reason to keep an email");
  const text = JSON.stringify(anonymizeHar(h, { keepIds }));
  assert.ok(text.includes(`/api/items/${id}`), "the replay opens the configured address");
  assert.ok(!text.includes(other) && !text.includes("12345"));
});

test("anonymize: a malformed recording or URL stops it (fail closed)", () => {
  assert.throws(() => anonymizeHar({}), (e) => e instanceof SafetyError && /not a HAR/.test(e.message));
  assert.throws(() => anonymizeHar(har(entry("GET", "not a url", json({}))), {}), SafetyError);
});

// ---------- secret scan ----------

const SECRETS = {
  JWT: ["eyJ", "hbGciOiJIUzI1NiJ9", ".eyJ", "zdWIiOiIxMjM0NTY3ODkwIn0", ".", "dozjgNryP4J3jVmNHl0w5N_XgL0n3I9PlFUP0THsR8U"].join(""),
  "Bearer token": ["Bea", "rer ", "a1b2c3d4e5f6g7h8i9j0k1"].join(""),
  "connection string": ["postgres", "://app:", "hunter2", "@db.internal:5432/shop"].join(""),
  "private key": ["-----BEGIN ", "RSA PRIVATE", " KEY-----"].join(""),
  "AWS access key": ["AKIA", "IOSFODNN7", "EXAMPLE"].join(""),
  "GitHub token": ["gh", "p_", "A".repeat(36)].join(""),
  "Stripe secret key": ["sk", "_live_", "B".repeat(24)].join(""),
  "Anthropic API key": ["sk-", "ant-", "C".repeat(24)].join(""),
};

test("secret scan: each known secret shape is found, and the message never contains it", () => {
  for (const [name, value] of Object.entries(SECRETS)) {
    assert.deepEqual(findSecrets(`{"x":"${value}"}`).map((h) => h.pattern).includes(name), true, name);
    const h = har(entry("GET", "http://localhost:3000/api/x", json({ token: value })));
    assert.equal(scanHar(h).length >= 1, true, name);
    assert.throws(() => assertNoSecrets(h), (e) => e instanceof SafetyError && e.message.includes(name) && !e.message.includes(value) && /Nothing was written/.test(e.message));
  }
});

test("secret scan: a base64 answer is decoded before scanning", () => {
  const h = har(entry("GET", "http://localhost:3000/api/blob", { mimeType: "application/octet-stream", encoding: "base64", text: Buffer.from(`k=${SECRETS["GitHub token"]}`).toString("base64") }));
  assert.throws(() => assertNoSecrets(h), SafetyError);
});

test("secret scan: ordinary data passes", () => {
  const clean = anonymizeHar(USERS, { keep: (u) => u.includes("/api/") });
  assert.doesNotThrow(() => assertNoSecrets(clean));
  for (const ok of ["Bearer of good news", "eyJ is a prefix", "postgres://localhost/shop", "sk-short", "Password reset link"]) assert.deepEqual(findSecrets(ok), [], ok);
});

test("secret scan: a token the anonymizer does not know about still stops the recording", () => {
  const raw = har(entry("GET", "http://localhost:3000/api/session", json({ session: { accessToken: SECRETS.JWT } })));
  const out = anonymizeHar(raw);
  assert.throws(() => assertNoSecrets(out), (e) => e instanceof SafetyError && /JWT in entry 0 \(GET \/api\/session\)/.test(e.message));
});
