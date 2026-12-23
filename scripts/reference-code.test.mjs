// The code in the service-feature references is real: Node's is run here, and the .NET and Spring blocks are the files
// that the fixtures compile and test in CI (fixtures.yml). A block names its file: ```ts file=sessions.ts
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const references = (plugin) => join(REPO, "plugins", plugin, "skills/service-feature/references");
/** [{ lang, file, code }] of the blocks that name a file. */
const blocks = (plugin) =>
  readdirSync(references(plugin)).flatMap((f) =>
    [...readFileSync(join(references(plugin), f), "utf8").replaceAll("\r\n", "\n").matchAll(/^```(\w+) file=(\S+)\n([\s\S]*?)^```$/gm)].map((m) => ({ lang: m[1], file: m[2], code: m[3] })),
  );

test("the .NET and Spring blocks are the files the fixtures test", () => {
  let compared = 0;
  for (const plugin of ["stack-dotnet", "stack-java-spring"])
    for (const { file, code } of blocks(plugin)) {
      const path = join(REPO, "fixtures", file);
      assert.ok(existsSync(path), `${plugin}: ${file} is not in fixtures/`);
      assert.equal(code.trim(), readFileSync(path, "utf8").replaceAll("\r\n", "\n").trim(), `${plugin}: ${file} differs from the fixture`);
      compared++;
    }
  assert.ok(compared >= 3);
});

// Node 24 runs TypeScript as it is and has argon2 in node:crypto.
const [major, minor] = process.versions.node.split(".").map(Number);
const skip = major > 24 || (major === 24 && minor >= 7) ? false : "needs Node 24.7";
const dir = mkdtempSync(join(tmpdir(), "iae-reference-"));
writeFileSync(join(dir, "package.json"), '{"type":"module"}');
for (const { file, code } of blocks("stack-node")) writeFileSync(join(dir, file), code);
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
