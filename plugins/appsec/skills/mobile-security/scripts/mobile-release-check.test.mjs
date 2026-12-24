import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { crc32, deflateRawSync } from "node:zlib";
import { binaryXml, plist, protoXml, unzip } from "./app-files.mjs";
import { judgeAndroid, judgeIos, secretsIn } from "./mobile-release-check.mjs";

const SCRIPT = join(dirname(fileURLToPath(import.meta.url)), "mobile-release-check.mjs");

// Small writers of the real formats. scripts/mobile-release-proof.mjs repeats the checks on files that Google's aapt2 wrote.
const u16 = (...n) => Buffer.from(Uint16Array.from(n).buffer);
const u32 = (...n) => Buffer.from(Uint32Array.from(n).buffer);
function zip(files) {
  const [body, directory] = [[], []];
  let at = 0;
  for (const [name, content] of Object.entries(files)) {
    const raw = Buffer.from(content);
    const data = deflateRawSync(raw);
    const n = Buffer.from(name);
    const common = [u16(8), u32(0), u32(crc32(raw), data.length, raw.length), u16(n.length, 0)];
    const local = Buffer.concat([u32(0x04034b50), u16(20, 0), ...common, n, data]);
    directory.push(Buffer.concat([u32(0x02014b50), u16(20, 20, 0), ...common, u16(0, 0, 0), u32(0, at), n]));
    body.push(local);
    at += local.length;
  }
  const dir = Buffer.concat(directory);
  return Buffer.concat([...body, dir, u32(0x06054b50), u16(0, 0, directory.length, directory.length), u32(dir.length, at), u16(0)]);
}
/** el("activity", { exported: true }, [children]) */
const el = (name, attrs = {}, children = [], text) => ({ name, attrs, children, ...(text ? { text } : {}) });
function axml(root, utf8) {
  const strings = [];
  const s = (v) => (strings.includes(v) ? strings.indexOf(v) : strings.push(v) - 1);
  const chunks = [];
  const walk = (n) => {
    const attrs = Object.entries(n.attrs).map(([k, v]) => [s("ns"), s(k), typeof v === "string" ? s(v) : 0xffffffff, v]);
    const head = u32(1, 0xffffffff, 0xffffffff, s(n.name));
    const list = attrs.map(([ns, key, raw, v]) => Buffer.concat([u32(ns, key, raw), u16(8), Buffer.from([0, typeof v === "string" ? 0x03 : typeof v === "boolean" ? 0x12 : 0x10]), u32(typeof v === "string" ? raw : v === true ? 0xffffffff : Number(v))]));
    const start = Buffer.concat([head, u16(20, 20, attrs.length, 0, 0, 0), ...list]);
    chunks.push(Buffer.concat([u16(0x0102, 16), u32(start.length + 8), start]));
    if (n.text) chunks.push(Buffer.concat([u16(0x0104, 16), u32(28), u32(1, 0xffffffff, s(n.text)), u16(8, 0), u32(0)]));
    n.children.forEach(walk);
    chunks.push(Buffer.concat([u16(0x0103, 16), u32(24), u32(1, 0xffffffff, 0xffffffff, s(n.name))]));
  };
  walk(root);
  const len8 = (n) => (n > 127 ? Buffer.from([0x80 | (n >> 8), n & 255]) : Buffer.from([n]));
  const data = strings.map((v) => (utf8 ? Buffer.concat([len8(v.length), len8(Buffer.byteLength(v)), Buffer.from(v), Buffer.from([0])]) : Buffer.concat([u16(v.length), Buffer.from(v, "utf16le"), u16(0)])));
  let at = 0;
  const offsets = data.map((d) => ((at += d.length), at - d.length));
  const pad = Buffer.alloc((4 - (at % 4)) % 4);
  const start = 28 + strings.length * 4;
  const pool = Buffer.concat([u16(0x0001, 28), u32(start + at + pad.length, strings.length, 0, utf8 ? 0x100 : 0, start, 0), u32(...offsets), ...data, pad]);
  const all = Buffer.concat([pool, ...chunks]);
  return Buffer.concat([u16(0x0003, 8), u32(all.length + 8), all]);
}
function proto(root) {
  const varint = (n) => {
    const out = [];
    for (; n > 127; n = Math.floor(n / 128)) out.push((n % 128) | 128);
    return Buffer.from([...out, n]);
  };
  const field = (n, v) => Buffer.concat([varint((n << 3) | 2), varint(Buffer.from(v).length), Buffer.from(v)]);
  const node = (n) => field(1, Buffer.concat([field(3, n.name), ...Object.entries(n.attrs).map(([k, v]) => field(4, Buffer.concat([field(2, k), field(3, String(v))]))), ...(n.text ? [field(5, field(2, n.text))] : []), ...n.children.map((c) => field(5, node(c)))]));
  return node(root);
}
const manifest = (app, children = [], outside = []) => el("manifest", {}, [el("uses-sdk", { minSdkVersion: 24 }), ...outside, el("application", { allowBackup: false, ...app }, children)]);
const filter = (...categories) => el("intent-filter", {}, categories.map((c) => el("category", { name: `android.intent.category.${c}` })));
const CLEAN = manifest({}, [el("activity", { name: "Main", exported: true }, [filter("LAUNCHER")]), el("receiver", { name: "Push", exported: true, permission: "com.google.android.c2dm.permission.SEND" }), el("service", { name: "Sync", exported: false })]);
const NET = el("network-security-config", {}, [el("domain-config", { cleartextTrafficPermitted: true }, [el("domain", { includeSubdomains: true }, [], "api.shop.test")]), el("debug-overrides", {}, [el("trust-anchors", {}, [el("certificates", { src: "user" })])])]);
const rules = (list) => list.map((f) => `${f.level} ${f.rule} ${f.name}`);
function run(name, files, config) {
  const dir = mkdtempSync(join(tmpdir(), "iae-mobile-"));
  writeFileSync(join(dir, name), zip(files));
  if (config) {
    mkdirSync(join(dir, ".claude"));
    writeFileSync(join(dir, ".claude/ideal-agentic-env.json"), JSON.stringify({ appsec: { mobile: config } }));
  }
  return spawnSync(process.execPath, [SCRIPT, name], { cwd: dir, encoding: "utf8" });
}

test("both kinds of Android XML and both string formats read alike", () => {
  const long = "x".repeat(300);
  const tree = manifest({ label: long, name: "Grüße" }, [el("activity", { exported: true })]);
  for (const parsed of [binaryXml(axml(tree, true)), binaryXml(axml(tree, false)), protoXml(proto(tree))]) {
    const app = parsed.children[1];
    assert.deepEqual([parsed.name, app.attrs.label, app.attrs.name, app.attrs.allowBackup, app.children[0].attrs.exported], ["manifest", long, "Grüße", false, true]);
  }
  assert.equal(binaryXml(axml(NET, true)).children[0].children[0].text, "api.shop.test");
  assert.equal(protoXml(proto(NET)).children[0].children[0].text, "api.shop.test");
});

test("a clean build passes as apk and aab", () => {
  for (const [name, files] of [["a.apk", { "AndroidManifest.xml": axml(CLEAN, true) }], ["a.aab", { "base/manifest/AndroidManifest.xml": proto(CLEAN), "BUNDLE-METADATA/obfuscation/proguard.map": "a -> b" }]]) {
    const r = run(name, files);
    assert.equal(r.status, 0, r.stdout + r.stderr);
    assert.match(r.stdout, /0 error\(s\), 0 warning/);
  }
});

test("every Android rule finds its defect", () => {
  const of = (m, net = [], allowed = []) => rules(judgeAndroid(m, net, allowed));
  assert.deepEqual(of(CLEAN), []);
  assert.deepEqual(of(manifest({ debuggable: true, testOnly: true })), ["error debuggable application", "error debuggable testOnly"]);
  assert.deepEqual(of(manifest({ usesCleartextTraffic: true })), ["error cleartext application"]);
  assert.deepEqual(of(manifest({ usesCleartextTraffic: true }), [NET]), ["error cleartext api.shop.test"], "the config overrules the attribute, and debug-overrides do not count");
  assert.deepEqual(of(CLEAN, [el("network-security-config", {}, [el("base-config", { cleartextTrafficPermitted: true }, [el("trust-anchors", {}, [el("certificates", { src: "user" })])])])]), ["error cleartext base-config", "error user-certificates user"]);
  assert.deepEqual(of(CLEAN, [el("network-security-config", {}, [el("domain-config", { cleartextTrafficPermitted: true }, [el("domain", {}, [], "10.0.2.2")])])]), ["warning cleartext 10.0.2.2"]);
  assert.deepEqual(of(el("manifest", {}, [el("application")])), ["error backup application"]);
  assert.deepEqual(of(manifest({ allowBackup: true, dataExtractionRules: "@7f0" })), []);
  assert.deepEqual(of(manifest({}, [el("provider", { name: "P", exported: true, readPermission: "r" }), el("service", { name: "S", exported: true }), el("activity", { name: "Link", exported: true }, [filter("BROWSABLE")])])), ["warning exported Link", "error exported S", "error exported P"]);
  const camera = [el("uses-permission", { name: "android.permission.CAMERA" }), el("uses-permission", { name: "android.permission.INTERNET" })];
  assert.deepEqual(of(manifest({}, [], camera)), ["error permission android.permission.CAMERA"]);
  assert.deepEqual(of(manifest({}, [], camera), [], ["android.permission.CAMERA", "android.permission.RECORD_AUDIO"]), ["warning permission android.permission.RECORD_AUDIO"]);
});

test("iOS: transport security and the development signature", () => {
  const xml = (body) => plist(Buffer.from(`<?xml version="1.0"?><!DOCTYPE plist><plist version="1.0"><dict>${body}</dict></plist>`));
  assert.deepEqual(rules(judgeIos(xml("<key>A</key><string>a &amp; b</string><key>L</key><array><string>x</string><dict/></array>"), "")), []);
  const ats = (body) => rules(judgeIos(xml(`<key>NSAppTransportSecurity</key><dict>${body}</dict>`), "<key>get-task-allow</key>\n<false/>"));
  assert.deepEqual(ats("<key>NSAllowsArbitraryLoads</key><true/>"), ["error cleartext NSAllowsArbitraryLoads"]);
  assert.deepEqual(ats("<key>NSAllowsArbitraryLoads</key><false/><key>NSAllowsLocalNetworking</key><true/>"), [], "what an Expo release build has");
  assert.deepEqual(ats("<key>NSExceptionDomains</key><dict><key>shop.test</key><dict><key>NSExceptionAllowsInsecureHTTPLoads</key><true/></dict><key>localhost</key><dict><key>NSExceptionAllowsInsecureHTTPLoads</key><true/></dict></dict>"), ["error cleartext shop.test", "warning cleartext localhost"]);
  assert.deepEqual(rules(judgeIos({}, "<key>get-task-allow</key>\n\t<true/>")), ["error debuggable get-task-allow"]);
  // Written by Apple's plutil -convert binary1.
  const binary = Buffer.from("YnBsaXN0MDDUAQIDBAUGDxBUTmFtZV8QFk5TQXBwVHJhbnNwb3J0U2VjdXJpdHlVQ291bnReVUlEZXZpY2VGYW1pbHllAEcAcgD8AN8AZdIHCAkKXxAWTlNBbGxvd3NBcmJpdHJhcnlMb2Fkc18QEk5TRXhjZXB0aW9uRG9tYWlucwnRCwxZc2hvcC50ZXN00Q0JXxAiTlNFeGNlcHRpb25BbGxvd3NJbnNlY3VyZUhUVFBMb2FkcwkRASyiERIQARACCBEWLzVET1RtgoOGkJO4uby/wQAAAAAAAAEBAAAAAAAAABMAAAAAAAAAAAAAAAAAAADD", "base64");
  assert.deepEqual(plist(binary), { Count: 300, Name: "Grüße", NSAppTransportSecurity: { NSAllowsArbitraryLoads: true, NSExceptionDomains: { "shop.test": { NSExceptionAllowsInsecureHTTPLoads: true } } }, UIDeviceFamily: [1, 2] });
  const r = run("a.ipa", { "Payload/Shop.app/Info.plist": binary, "Payload/Shop.app/main.jsbundle": "x" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /ipa, 2 file/);
});

// Put together here, so that no scanner takes this file for a leak.
const PLANTED = { "Stripe secret key": `sk_${"live_"}51Hq8ZkLmNoPqRsTuVwXyZ01`, "AWS access key": `AK${"IA"}Q7RSTUVWXYZ23456`, "database address with a password": `postgres${"://"}app:synthetic-pw@db.shop.test`, "token with an administrator's role": ["eyJhbGciOiJIUzI1NiJ9", Buffer.from('{"iss":"x","role":"service_role"}').toString("base64url"), "c".repeat(43)].join("."), "private key": `-----BEGIN ${"PRIVATE KEY"}-----\nMIIE${"A".repeat(40)}` };
test("secrets are found in a bundle without gaps between its strings, and never printed", () => {
  for (const [kind, value] of Object.entries(PLANTED)) assert.deepEqual(secretsIn(`loading${value}tryAgain`), [kind]);
  const anon = ["eyJhbGciOiJIUzI1NiJ9", Buffer.from('{"iss":"x","role":"anon"}').toString("base64url"), "c".repeat(43)].join(".");
  for (const fine of [anon, `pk_${"live_"}51Hq8ZkLmNoPqRsTuVwXyZ01`, "postgres://localhost/app", "postgres://${user}:${password}@host", "-----BEGIN PUBLIC KEY-----", `-----BEGIN ${"PRIVATE KEY"}-----tryAgainWithAnotherFileOrPassword`]) assert.deepEqual(secretsIn(fine), [], fine);
  const r = run("a.apk", { "AndroidManifest.xml": axml(CLEAN, false), "assets/index.android.bundle": `\0x${PLANTED["Stripe secret key"]}y`, "assets/index.android.bundle.map": "{}", "assets/.env.production": "A=1" });
  assert.equal(r.status, 1);
  assert.match(r.stdout, /Stripe secret key in assets\/index\.android\.bundle/);
  assert.match(r.stdout, /bundle\.map gives away/);
  assert.match(r.stdout, /\.env\.production is in the package/);
  assert.ok(!r.stdout.includes("51Hq8"));
});

test("accepted findings need a reason, and a secret cannot be accepted", () => {
  const files = { "AndroidManifest.xml": axml(manifest({}, [el("service", { name: "S", exported: true })]), true) };
  const accept = [{ rule: "exported", name: "S", reason: "called by our second app, checks the signature" }];
  assert.equal(run("a.apk", files).status, 1);
  assert.match(run("a.apk", files, { accept }).stdout, /0 error\(s\), 0 warning\(s\), 1 accepted/);
  assert.equal(run("a.apk", files, { accept: [{ rule: "exported", name: "S" }] }).status, 2);
  const leak = { ...files, "assets/a.bundle": PLANTED["AWS access key"] };
  assert.equal(run("a.apk", leak, { accept: [...accept, { rule: "secret", name: "assets/a.bundle", reason: "no" }] }).status, 1);
});

test("another file is an error, not a pass", () => {
  assert.equal(run("a.apk", { "readme.txt": "x" }).status, 2);
  assert.throws(() => unzip(Buffer.from("not a zip")), /not a zip/);
  assert.equal(spawnSync(process.execPath, [SCRIPT]).status, 2);
});
