import { test } from "node:test";
import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { mkdtempSync, readFileSync } from "node:fs";
import { createServer as createHttp } from "node:http";
import { createServer as createHttps } from "node:https";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { check } from "./outside-check.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "outside-check.mjs");
const dir = mkdtempSync(join(tmpdir(), "iae-tls-"));
/** A self-signed certificate for localhost, or null without openssl. */
function selfSigned(days) {
  try {
    const [key, cert] = [join(dir, `k${days}.pem`), join(dir, `c${days}.pem`)];
    execFileSync("openssl", ["req", "-x509", "-newkey", "rsa:2048", "-nodes", "-keyout", key, "-out", cert, "-days", String(days), "-subj", "/CN=localhost", "-addext", "subjectAltName=DNS:localhost"], { stdio: "ignore", env: { ...process.env, MSYS_NO_PATHCONV: "1" } });
    return { key: readFileSync(key), cert: readFileSync(cert) };
  } catch {
    return null;
  }
}
const long = selfSigned(90);
const skip = long ? false : "needs openssl";
const listen = (server) => new Promise((ok) => server.listen(0, "localhost", () => ok(server.address().port)));

async function look({ tls = long, tlsOptions = {}, headers = {}, plain = (_, r) => r.writeHead(301, { location: "https://localhost/" }).end(), trusted = true, inDays = 0, open = false }) {
  const site = createHttps({ ...tls, ...tlsOptions }, (_, r) => r.writeHead(200, headers).end("ok"));
  const web = createHttp(plain);
  const closed = createHttp();
  const [https, http, port] = [await listen(site), await listen(web), await listen(closed)];
  if (!open) await new Promise((ok) => closed.close(ok));
  const found = await check("localhost", { https, http, privatePorts: [port], ca: trusted ? tls.cert : undefined, now: Date.now() + inDays * 86_400_000 });
  for (const s of [site, web, closed]) s.close();
  return found.map((f) => `${f.level} ${f.text}`);
}

test("a good server passes", { skip }, async () => {
  const found = await look({ headers: { "strict-transport-security": "max-age=31536000" } });
  assert.deepEqual(found.map((f) => f.slice(0, 4)), ["PASS", "PASS", "PASS", "PASS", "PASS"], found.join("\n"));
});

test("each weakness is named", { skip }, async () => {
  const has = async (setup, expected) => {
    const found = await look(setup);
    assert.ok(found.some((f) => expected.test(f)), `${expected}\n${found.join("\n")}`);
  };
  await has({ trusted: false }, /^FAIL https: no trusted certificate/);
  await has({ inDays: 76 }, /^FAIL https: the certificate ends in 1\d days/);
  await has({ inDays: 89 }, /^FAIL https: the certificate ends in 2\d hours/);
  await has({ inDays: 70 }, /^WARN https: the certificate ends in \d+ days/);
  await has({ inDays: 55 }, /^PASS https: a trusted certificate/);
  await has({ tls: selfSigned(1) }, /^PASS https: a trusted certificate, 2\d hours/);
  await has({ tlsOptions: { minVersion: "TLSv1", ciphers: "DEFAULT@SECLEVEL=0" } }, /^FAIL https: TLSv1\.1 still works/);
  await has({}, /^WARN https: no Strict-Transport-Security/);
  await has({ headers: { "strict-transport-security": "max-age=60" } }, /^WARN https: HSTS only for 60/);
  await has({ plain: (_, r) => r.end("hello") }, /^FAIL http: answers 200 without a redirect/);
  await has({ plain: (_, r) => r.writeHead(301, { location: "http://localhost/x" }).end() }, /^FAIL http: answers 301/);
  await has({ open: true }, /^FAIL ports: open to the internet: \d+/);
});

test("wrong use exits 2", () => {
  for (const args of [[], ["https://example.com/"], ["-x"], ["a", "b"]]) assert.equal(spawnSync(process.execPath, [SCRIPT, ...args]).status, 2, args.join(" "));
});
