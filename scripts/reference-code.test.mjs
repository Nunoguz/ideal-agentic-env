// The code in the references of these skills is real: the blocks are the files that the fixtures compile and test in CI
// (fixtures.yml), and Node's framework-free ones also run here. A block names its file under fixtures/:
// ```ts file=node-next/apps/api/src/sessions.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import { recordings } from "./ai-recordings.mjs";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const SERVICES = ["stack-node", "stack-dotnet", "stack-java-spring"].map((plugin) => `${plugin}/skills/service-feature`);
/** [{ lang, file, code }] of the blocks that name a file. */
const blocks = (skill, references = join(REPO, "plugins", skill, "references")) =>
  readdirSync(references).flatMap((f) =>
    [...readFileSync(join(references, f), "utf8").replaceAll("\r\n", "\n").matchAll(/^```(\w+) file=(\S+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], file: m[2], code: m[3] })),
  );

test("the reference blocks are the files the fixtures test", () => {
  let compared = 0;
  for (const plugin of [...SERVICES, "stack-web/skills/feature", "governance/skills/privacy-notice", "design/skills/component-inventory", "design/skills/ui-build", "stack-java-spring/skills/api-endpoint", "stack-node/skills/scaffold", "stack-dotnet/skills/scaffold", "stack-mobile/skills/app-feature", "ai-features/skills/ai-feature", "ai-features/skills/ai-eval", "appsec/skills/abuse-tests", "game/skills/game-build", "creative/skills/webgl"])
    for (const { file, code } of blocks(plugin)) {
      const path = join(REPO, "fixtures", file);
      assert.ok(existsSync(path), `${plugin}: ${file} is not in fixtures/`);
      assert.equal(code.trim(), readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim(), `${plugin}: ${file} differs from the fixture`);
      compared++;
    }
  assert.ok(compared >= 15);
  for (const f of ["room.ts", "tokens.ts"]) assert.equal(readFileSync(join(REPO, "fixtures/depth/app/scene", f), "utf8"), readFileSync(join(REPO, "fixtures/depth/src/scene", f), "utf8"), `the app and the website show the same ${f}`);
});

// Node 24 runs TypeScript as it is and has argon2 in node:crypto.
const [major, minor] = process.versions.node.split(".").map(Number);
const skip = major > 24 || (major === 24 && minor >= 7) ? false : "needs Node 24.7";
const dir = mkdtempSync(join(tmpdir(), "iae-reference-"));
writeFileSync(join(dir, "package.json"), '{"type":"module"}');
for (const { file, code } of blocks("stack-node/skills/service-feature")) writeFileSync(join(dir, basename(file)), code);
const load = (file) => import(pathToFileURL(join(dir, file)).href);

test("node: passwords are hashed with argon2id, old parameters ask for a new hash, no account is never ok", { skip }, async () => {
  const { hashPassword, verifyPassword } = await load("passwords.ts");
  const stored = await hashPassword("correct horse battery");
  assert.match(stored, /^\$argon2id\$v=19\$m=19456,t=2,p=1\$[\w+/]{22}\$[\w+/]{43}$/);
  assert.notEqual(stored, await hashPassword("correct horse battery"), "a salt per hash");
  assert.deepEqual(await verifyPassword("correct horse battery", stored), { ok: true, rehash: false });
  assert.deepEqual(await verifyPassword("wrong", stored), { ok: false, rehash: false });
  assert.deepEqual(await verifyPassword("wrong", null), { ok: false, rehash: false });
  await assert.rejects(verifyPassword("x", "$2b$10$abc"), /unknown password hash/);
  const { argon2Sync } = await import("node:crypto");
  const nonce = Buffer.alloc(16, 1);
  const weak = argon2Sync("argon2id", { message: "p", nonce, tagLength: 32, memory: 1024, passes: 1, parallelism: 1 });
  const text = (b) => b.toString("base64").replace(/=+$/, "");
  assert.deepEqual(await verifyPassword("p", `$argon2id$v=19$m=1024,t=1,p=1$${text(nonce)}$${text(weak)}`), { ok: true, rehash: true });
});

const DAY = 86_400_000;
function clock() {
  let t = Date.parse("2026-01-01T00:00:00Z");
  return { now: () => new Date(t), pass: (ms) => (t += ms) };
}

test("node: a session is stored as a hash, replaced at sign-in, and ends by sign-out, idle and absolute limits", { skip }, async () => {
  const { createSessions, hashSecret } = await load("sessions.ts");
  const rows = new Map();
  const store = {
    insert: async (s) => void rows.set(s.idHash, s),
    find: async (h) => rows.get(h) ?? null,
    touch: async (h, at) => void rows.set(h, { ...rows.get(h), lastSeenAt: at }),
    delete: async (h) => void rows.delete(h),
    deleteAllOf: async (u) => rows.forEach((s, h) => s.userId === u && rows.delete(h)),
  };
  const time = clock();
  const sessions = createSessions(store, { idleMs: 14 * DAY, absoluteMs: 90 * DAY }, time.now);
  const planted = await sessions.start("mallory");
  const id = await sessions.start("ada", planted);
  assert.equal(await sessions.read(planted), null, "the session from before sign-in is gone");
  assert.equal((await sessions.read(id)).userId, "ada");
  assert.ok(!rows.has(id) && rows.has(hashSecret(id)));
  assert.equal(Buffer.from(id, "base64url").length, 32);
  await sessions.end(id);
  assert.equal(await sessions.read(id), null);
  assert.equal(await sessions.read(undefined), null);

  const idle = await sessions.start("ada");
  time.pass(14 * DAY + 1);
  assert.equal(await sessions.read(idle), null);
  const busy = await sessions.start("ada");
  for (let i = 0; i < 9; i++) {
    time.pass(10 * DAY);
    assert.ok(await sessions.read(busy), `day ${(i + 1) * 10}`);
  }
  time.pass(1);
  assert.equal(await sessions.read(busy), null, "the absolute limit");

  const [a, b, other] = [await sessions.start("ada"), await sessions.start("ada"), await sessions.start("bob")];
  await sessions.endAll("ada");
  assert.deepEqual([await sessions.read(a), await sessions.read(b), (await sessions.read(other)).userId], [null, null, "bob"]);
});

test("node: one-time links work once and in time; a reused refresh token ends its family", { skip }, async () => {
  const { createTokens } = await load("sessions.ts");
  const rows = new Map();
  const store = {
    insert: async (t) => void rows.set(t.tokenHash, t),
    find: async (h) => rows.get(h) ?? null,
    consume: async (h, purpose, at) => {
      const t = rows.get(h);
      if (!t || t.purpose !== purpose || t.usedAt || t.expiresAt <= at) return null;
      rows.set(h, { ...t, usedAt: at });
      return t;
    },
    deleteFamily: async (f) => rows.forEach((t, h) => t.familyId === f && rows.delete(h)),
  };
  const time = clock();
  const reused = [];
  const tokens = createTokens(store, (t) => reused.push(t.userId), time.now);
  const link = await tokens.issue("reset", "ada", 1_800_000);
  assert.equal(await tokens.redeem("confirm-email", link), null, "another purpose");
  const both = await Promise.all([tokens.redeem("reset", link), tokens.redeem("reset", link)]);
  assert.deepEqual(both.filter(Boolean), ["ada"], "one of two requests at the same moment");
  const late = await tokens.issue("reset", "ada", 1_800_000);
  time.pass(1_800_000);
  assert.equal(await tokens.redeem("reset", late), null);

  const first = await tokens.issue("refresh", "ada", 30 * DAY);
  const elsewhere = await tokens.issue("refresh", "ada", 30 * DAY);
  const second = await tokens.rotate(first, 30 * DAY);
  assert.equal(second.userId, "ada");
  assert.equal(await tokens.rotate(first, 30 * DAY), null);
  assert.deepEqual(reused, ["ada"]);
  assert.equal(await tokens.rotate(second.next, 30 * DAY), null, "the newer token stops too");
  assert.ok(await tokens.rotate(elsewhere, 30 * DAY), "another device keeps its sign-in");
  assert.equal(await tokens.rotate("unknown", DAY), null);
  assert.equal(reused.length, 1);
});

test("node: changes from other sites are refused, and the return path stays on the site", { skip }, async () => {
  const { isCrossSiteChange, safeReturnPath } = await load("request-guards.ts");
  const own = "https://app.example.com";
  const refused = (method, headers) => isCrossSiteChange(method, headers, own);
  assert.equal(refused("GET", { "sec-fetch-site": "cross-site" }), false);
  for (const site of ["cross-site", "same-site", ""]) assert.equal(refused("POST", { "sec-fetch-site": site, origin: own }), true, site);
  for (const site of ["same-origin", "none"]) assert.equal(refused("DELETE", { "sec-fetch-site": site }), false, site);
  assert.equal(refused("POST", { origin: own }), false);
  for (const origin of [undefined, "null", "https://evil.example", "https://app.example.com.evil.example"]) assert.equal(refused("POST", { origin }), true, String(origin));
  for (const good of ["/", "/loans?page=2", "/a/b"]) assert.equal(safeReturnPath(good), good);
  for (const bad of ["//evil.example", "/\\evil.example", "https://evil.example", "javascript:alert(1)", "/\t/evil.example", "/..//evil.example", "/.//evil.example", "/./\\evil.example", "", undefined, ["/a"]]) assert.equal(safeReturnPath(bad, "/home"), "/home", String(bad));
});

test("node: an effect happens once per key, a failure frees the key, another body is refused", { skip }, async () => {
  const { once, hashBody } = await load("once.ts");
  const { DatabaseSync } = await import("node:sqlite");
  const db = new DatabaseSync(":memory:");
  db.exec(readFileSync(join(dir, "0003_once_keys.sql"), "utf8"));
  db.exec("CREATE TABLE effects (n integer)");
  const query = async (text, params) => db.prepare(text.replace(/\$(\d)/g, "?$1")).all(...params);
  const transaction = async (work) => {
    db.exec("BEGIN");
    try {
      const result = await work(query);
      db.exec("COMMIT");
      return result;
    } catch (error) {
      db.exec("ROLLBACK");
      throw error;
    }
  };
  const effects = () => db.prepare("SELECT count(*) AS n FROM effects").get().n;
  const body = Buffer.from('{"a":1}');
  const request = { scope: "user:1:order", key: "k1", requestHash: hashBody(body) };
  const work = async (q) => {
    await q("INSERT INTO effects VALUES ($1)", [1]);
    return { status: 201, body: '{"id":7}' };
  };
  const failing = async (q) => {
    await work(q);
    throw new Error("crash");
  };
  await assert.rejects(once(transaction, request, failing), /crash/);
  await assert.rejects(once(transaction, request, async (q) => ({ ...(await work(q)), status: 503 })), /not stored/);
  assert.equal(effects(), 0);
  assert.deepEqual(await once(transaction, request, work), { kind: "first", answer: { status: 201, body: '{"id":7}' } });
  assert.deepEqual(await once(transaction, request, failing), { kind: "repeat", answer: { status: 201, body: '{"id":7}' } });
  assert.deepEqual(await once(transaction, { ...request, requestHash: hashBody(Buffer.from("{}")) }, work), { kind: "mismatch" });
  assert.equal(effects(), 1);
  assert.equal((await once(transaction, { ...request, scope: "user:2:order" }, work)).kind, "first", "another user");
});

test("node: a webhook is accepted only with a fresh signature over the same bytes", { skip }, async () => {
  const { signWebhook, verifyWebhook } = await load("webhook-signature.ts");
  const { createHmac } = await import("node:crypto");
  const [secret, other] = [1, 2].map((n) => `whsec_${Buffer.alloc(24, n).toString("base64")}`);
  const body = Buffer.from('{"type":"order.paid"}');
  const at = 1_800_000_000;
  const expected = createHmac("sha256", Buffer.alloc(24, 1)).update(`msg_1.${at}.{"type":"order.paid"}`).digest("base64");
  assert.equal(signWebhook(secret, "msg_1", at, body), `v1,${expected}`);
  assert.equal(expected, "Yj19w04/OoWZ8ain1DyhGEHxOD/sPbxICkO1q1/qd3A=", "computed with OpenSSL");
  const headers = { "webhook-id": "msg_1", "webhook-timestamp": String(at), "webhook-signature": `v2a,x ${signWebhook(secret, "msg_1", at, body)}` };
  const verify = (h = {}, b = body, secrets = [secret], seconds = at) => verifyWebhook(secrets, { ...headers, ...h }, b, new Date(seconds * 1000));
  assert.equal(verify(), "msg_1");
  assert.equal(verify({}, body, [other, secret]), "msg_1", "both secrets during a change");
  assert.equal(verify({}, body, [secret], at + 300), "msg_1");
  for (const [name, result] of Object.entries({
    secret: verify({}, body, [other]),
    body: verify({}, Buffer.from('{"type": "order.paid"}')),
    id: verify({ "webhook-id": "msg_2" }),
    old: verify({}, body, [secret], at + 301),
    future: verify({}, body, [secret], at - 301),
    time: verify({ "webhook-timestamp": "NaN" }),
    missing: verify({ "webhook-signature": undefined }),
    empty: verify({ "webhook-signature": "v1," }),
  })) assert.equal(result, null, name);
  assert.throws(() => verify({}, body, [""]), /24 bytes/, "an empty secret never verifies anything");
});

test("node: webhooks are never sent to an address inside the network", { skip }, async () => {
  const { isPublicAddress, publicLookup, sendWebhook } = await load("public-address.ts");
  for (const inside of ["127.0.0.1", "10.1.2.3", "172.31.0.1", "192.168.1.1", "169.254.169.254", "100.64.0.1", "0.0.0.0", "255.255.255.255", "::1", "::", "fe80::1", "fd00::1", "::ffff:10.0.0.1", "::ffff:7f00:1", "64:ff9b::a00:1", "2002:a00:1::", "2001:db8::1", "nonsense"]) assert.equal(isPublicAddress(inside), false, inside);
  for (const outside of ["8.8.8.8", "172.32.0.1", "2606:4700:4700::1111", "2a00:1450:4001::1"]) assert.equal(isPublicAddress(outside), true, outside);
  await assert.rejects(new Promise((ok, no) => publicLookup("localhost", {}, (e, a) => (e ? no(e) : ok(a)))), /not a public address/);
  for (const url of ["http://example.com/", "https://127.0.0.1/", "https://2130706433/", "https://0x7f.1/", "https://[::1]/", "https://[::ffff:10.0.0.1]/", "https://localhost/", "https://user:pw@example.com/"])
    await assert.rejects(sendWebhook(url, {}, Buffer.from("{}")), /not (a public|an https) address/, url);
});

test("node: an upload is limited, typed by content, stored under an id, and leaves nothing when refused", { skip }, async () => {
  const { storeUpload, downloadHeaders } = await load("uploads.ts");
  const folder = mkdtempSync(join(tmpdir(), "iae-uploads-"));
  const png = Buffer.concat([Buffer.from("\x89PNG\r\n\x1a\n", "latin1"), Buffer.alloc(200_000)]);
  // A few bytes at a time, as a network gives them.
  const stream = async function* (bytes) {
    for (let at = 0; at < bytes.length; at += at < 20 ? 5 : 4096) yield bytes.subarray(at, at + (at < 20 ? 5 : 4096));
  };
  const types = ["image/png", "image/webp", "application/pdf"];
  const store = (bytes, limits = {}) => storeUpload(stream(bytes), folder, { maxBytes: 1_000_000, types, ...limits });
  const { createHash } = await import("node:crypto");
  const file = await store(png, { maxBytes: png.length });
  assert.deepEqual({ ...file, id: 0 }, { id: 0, type: "image/png", size: png.length, sha256: createHash("sha256").update(png).digest("hex") });
  assert.deepEqual(readdirSync(folder), [file.id]);
  assert.ok(readFileSync(join(folder, file.id)).equals(png));
  for (const text of ["<html><script>1</script>", "<svg xmlns='http://www.w3.org/2000/svg'/>", "RIFF1234WAVEfmt ", "%PD", ""]) await assert.rejects(store(Buffer.from(text)), { status: 415 }, text);
  await assert.rejects(store(png, { types: ["application/pdf"] }), { status: 415 });
  await assert.rejects(store(png, { maxBytes: png.length - 1 }), { status: 413 });
  await assert.rejects(storeUpload((async function* () { yield png; throw new Error("gone"); })(), folder, { maxBytes: 1e6, types }), /gone/);
  assert.deepEqual(readdirSync(folder), [file.id], "nothing else stays");
  for (const name of ["a\r\nSet-Cookie: x=1.pdf", 'x".html', "fatura şubat.pdf", "\ud800.pdf", "../../etc/passwd"]) {
    const headers = new Headers(downloadHeaders(file, name));
    const value = headers.get("content-disposition");
    assert.match(value, /^attachment; filename="[\w. -]*"; filename\*=UTF-8''[\w.%~!-]*$/);
    assert.equal(headers.get("x-content-type-options"), "nosniff");
  }
  assert.match(downloadHeaders(file, "fatura şubat.pdf")["content-disposition"], /fatura%20%C5%9Fubat\.pdf$/);
});

test("ai-features: the gateway, the tools and the adapter against a local provider", { skip }, () => {
  const { NODE_TEST_CONTEXT, ...env } = process.env; // otherwise the inner run reports to this one
  const r = spawnSync(process.execPath, ["--test", join(REPO, "fixtures/node-next/apps/api/test/ai.test.ts")], { encoding: "utf8", env, windowsHide: true });
  assert.equal(r.status, 0, r.stdout + r.stderr);
  assert.match(r.stdout, /pass 10\b/);
});

test("ai-features: the example feature passes its golden set with the recorded answers", { skip }, async () => {
  const lines = [];
  assert.equal(await recordings({ log: (l) => lines.push(l) }), 0, lines.join("\n"));
  assert.match(lines[0], /9 of 9 cases pass/);
});
