#!/usr/bin/env node
// Reads a built mobile app the way anybody who downloads it can: a release .apk, .aab or .ipa. No SDK, no device, no
// network, zero dependencies (Node >= 20).
//
//   node mobile-release-check.mjs <app.apk|app.aab|app.ipa> [--config .claude/ideal-agentic-env.json] [--json]
//
// Android: debuggable, cleartext traffic, trust in user certificates, backup, exported components, permissions, the debug
// key. iOS: App Transport Security, a development signature. Both: secrets and source maps in the package. A secret is
// never printed, only its kind and its file. "appsec": { "mobile": { "permissions": ["android.permission.CAMERA"],
// "accept": [{ "rule": "exported", "name": "…", "reason": "…" }] } } holds what the project decided.
// Exit 1 when there is an error. It proves nothing about sign-in, storage or the server: see the skill.
import { existsSync, readFileSync, realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { binaryXml, plist, protoXml, unzip } from "./app-files.mjs";

/** Permissions the user must grant, and those that reach over other apps. Everything else is not worth a finding. */
const SENSITIVE = new Set(
  ("ACCEPT_HANDOVER ACCESS_BACKGROUND_LOCATION ACCESS_COARSE_LOCATION ACCESS_FINE_LOCATION ACCESS_LOCAL_NETWORK ACCESS_MEDIA_LOCATION ACTIVITY_RECOGNITION ADD_VOICEMAIL ANSWER_PHONE_CALLS BLUETOOTH_ADVERTISE BLUETOOTH_CONNECT BLUETOOTH_SCAN BODY_SENSORS BODY_SENSORS_BACKGROUND CALL_PHONE CAMERA GET_ACCOUNTS NEARBY_WIFI_DEVICES PROCESS_OUTGOING_CALLS READ_CALENDAR READ_CALL_LOG READ_CONTACTS READ_EXTERNAL_STORAGE READ_MEDIA_AUDIO READ_MEDIA_IMAGES READ_MEDIA_VIDEO READ_MEDIA_VISUAL_USER_SELECTED READ_PHONE_NUMBERS READ_PHONE_STATE READ_SMS RECEIVE_MMS RECEIVE_SMS RECEIVE_WAP_PUSH RECORD_AUDIO SEND_SMS USE_SIP UWB_RANGING WRITE_CALENDAR WRITE_CALL_LOG WRITE_CONTACTS WRITE_EXTERNAL_STORAGE " +
    "SYSTEM_ALERT_WINDOW MANAGE_EXTERNAL_STORAGE QUERY_ALL_PACKAGES REQUEST_INSTALL_PACKAGES WRITE_SETTINGS PACKAGE_USAGE_STATS BIND_ACCESSIBILITY_SERVICE")
    .split(" ").map((p) => `android.permission.${p}`),
);
const LOCAL = /^(localhost|127\.|10\.|192\.168\.|172\.(1[6-9]|2\d|3[01])\.|\[?::1)|\.local$/;

/** Kinds of secret that never belong in an app. No word boundary: Hermes stores its strings without a gap between them. */
export const SECRETS = [
  ["private key", /-----BEGIN (?:RSA |EC |OPENSSH |ENCRYPTED )?PRIVATE KEY-----(?:\\[nr]|\s)*(?:M[CIGH][A-Za-z0-9+/]|b3BlbnNzaC)[A-Za-z0-9+/=]{20}/g],
  ["AWS access key", /(?:AKIA|ASIA)[0-9A-Z]{16}/g],
  ["Stripe secret key", /[sr]k_live_[0-9a-zA-Z]{20,}/g],
  ["GitHub token", /(?:gh[pousr]_[0-9A-Za-z]{36}|github_pat_[0-9A-Za-z_]{60,})/g],
  ["Slack token", /xox[abprs]-[0-9]{8,}-[0-9A-Za-z-]{10,}/g],
  ["Anthropic key", /sk-ant-[a-z0-9]{3,8}-[0-9A-Za-z_-]{40,}/g],
  ["OpenAI key", /sk-(?:proj|svcacct)-[0-9A-Za-z_-]{40,}/g],
  ["SendGrid key", /SG\.[0-9A-Za-z_-]{22}\.[0-9A-Za-z_-]{43}/g],
  ["Google service account", /"type"\s*:\s*"service_account"/g],
  ["database address with a password", /(?:postgres(?:ql)?|mysql|mongodb(?:\+srv)?|redis|amqps?):\/\/[^\s:/@"'`$<{]{1,64}:[^\s@"'`$<{]{3,128}@[\w.-]+/g],
];
const TOKEN = /eyJ[A-Za-z0-9_-]{10,}\.(eyJ[A-Za-z0-9_-]{10,})\.[A-Za-z0-9_-]{20,}/g;
export function secretsIn(text) {
  const found = new Set(SECRETS.filter(([, re]) => text.search(re) !== -1).map(([kind]) => kind));
  // A public (anon) key of a hosted database is meant for the app. A key with an administrator's role is not.
  for (const [, body] of text.matchAll(TOKEN)) {
    const claims = Buffer.from(body, "base64url").toString("utf8");
    if (/"role"\s*:\s*"(service_role|admin|supabase_admin)"/.test(claims)) found.add("token with an administrator's role");
  }
  return [...found];
}

const all = (node, name) => (node?.children ?? []).flatMap((c) => [...(c.name === name ? [c] : []), ...all(c, name)]);

function judgeNetwork(xml) {
  const found = [];
  const add = (level, rule, name, text) => found.push({ level, rule, name, text });
  const release = { ...xml, children: xml.children.filter((c) => c.name !== "debug-overrides") };
  for (const c of all(release, "base-config")) if (c.attrs.cleartextTrafficPermitted === true || c.attrs.cleartextTrafficPermitted === "true") add("error", "cleartext", "base-config", "the network security config allows unencrypted traffic to every host");
  for (const c of all(release, "domain-config"))
    if (c.attrs.cleartextTrafficPermitted === true || c.attrs.cleartextTrafficPermitted === "true")
      for (const d of c.children.filter((x) => x.name === "domain")) add(LOCAL.test((d.text ?? "").trim()) ? "warning" : "error", "cleartext", (d.text ?? "").trim(), `the network security config allows unencrypted traffic to ${(d.text ?? "").trim()}`);
  if (all(release, "certificates").some((c) => c.attrs.src === "user")) add("error", "user-certificates", "user", "the release trusts certificates that the phone's owner installed, so a proxy can read its traffic; keep that inside <debug-overrides>");
  return found;
}

export function judgeAndroid(manifest, networkConfigs, allowed = []) {
  const found = [];
  const add = (level, rule, name, text) => found.push({ level, rule, name, text });
  const app = all(manifest, "application")[0] ?? { attrs: {}, children: [] };
  const yes = (v) => v === true || v === "true";
  if (yes(app.attrs.debuggable)) add("error", "debuggable", "application", "the build is debuggable: anybody with the phone can read the app's memory and files");
  if (yes(app.attrs.testOnly)) add("error", "debuggable", "testOnly", "the build is marked testOnly");
  const minSdk = Number(all(manifest, "uses-sdk")[0]?.attrs.minSdkVersion ?? 0);
  // With a network security config, Android ignores usesCleartextTraffic (from 7.0, API 24).
  if (networkConfigs.length) for (const xml of networkConfigs) found.push(...judgeNetwork(xml));
  if (yes(app.attrs.usesCleartextTraffic) && (!networkConfigs.length || minSdk < 24)) add("error", "cleartext", "application", "usesCleartextTraffic is on: the app may talk to any host without encryption");
  const backup = app.attrs.allowBackup === undefined || yes(app.attrs.allowBackup);
  if (backup && app.attrs.dataExtractionRules === undefined && app.attrs.fullBackupContent === undefined) add("error", "backup", "application", "the app's files go into the phone's cloud backup without any rule; set allowBackup to false or exclude tokens and personal data");
  const guarded = (c) => c.attrs.permission !== undefined || (c.attrs.readPermission !== undefined && c.attrs.writePermission !== undefined);
  for (const kind of ["activity", "activity-alias", "service", "receiver", "provider"])
    for (const c of app.children.filter((x) => x.name === kind)) {
      if (!yes(c.attrs.exported) || guarded(c)) continue;
      const categories = all(c, "category").map((x) => x.attrs.name);
      if (categories.includes("android.intent.category.LAUNCHER")) continue;
      if (kind.startsWith("activity")) add("warning", "exported", c.attrs.name, `${c.attrs.name} can be opened by any app${categories.includes("android.intent.category.BROWSABLE") ? " and by a link" : ""}: check what it does with its input`);
      else add("error", "exported", c.attrs.name, `${kind} ${c.attrs.name} is open to every app on the phone; set exported to false or require a permission`);
    }
  const asked = [...all(manifest, "uses-permission"), ...all(manifest, "uses-permission-sdk-23")].map((p) => p.attrs.name);
  for (const p of new Set(asked)) if (SENSITIVE.has(p) && !allowed.includes(p)) add("error", "permission", p, `${p} is in the build and not in appsec.mobile.permissions; a library or a template may have added it`);
  for (const p of allowed) if (!asked.includes(p)) add("warning", "permission", p, `${p} is listed in appsec.mobile.permissions, but the build does not ask for it`);
  return found;
}

export function judgeIos(info, provision) {
  const found = [];
  const add = (level, rule, name, text) => found.push({ level, rule, name, text });
  const ats = info.NSAppTransportSecurity ?? {};
  // NSAllowsLocalNetworking, NSAllowsArbitraryLoadsInWebContent and …ForMedia make iOS ignore NSAllowsArbitraryLoads.
  const narrowed = ["NSAllowsLocalNetworking", "NSAllowsArbitraryLoadsInWebContent", "NSAllowsArbitraryLoadsForMedia"].some((k) => ats[k] !== undefined);
  if (ats.NSAllowsArbitraryLoads === true) add(narrowed ? "warning" : "error", "cleartext", "NSAllowsArbitraryLoads", "App Transport Security is off: the app may talk to any host without encryption");
  if (ats.NSAllowsArbitraryLoadsInWebContent === true) add("warning", "cleartext", "NSAllowsArbitraryLoadsInWebContent", "web views may load unencrypted pages");
  for (const [host, rule] of Object.entries(ats.NSExceptionDomains ?? {}))
    if (rule.NSExceptionAllowsInsecureHTTPLoads === true) add(LOCAL.test(host) ? "warning" : "error", "cleartext", host, `App Transport Security allows unencrypted traffic to ${host}`);
  if (/<key>get-task-allow<\/key>\s*<true\/>/.test(provision ?? "")) add("error", "debuggable", "get-task-allow", "the build carries a development signature: a debugger can attach to it");
  if (info.UIFileSharingEnabled === true) add("warning", "backup", "UIFileSharingEnabled", "the app's Documents folder can be read from a computer");
  return found;
}

const SKIP = /\.(so|png|jpe?g|webp|gif|ttf|otf|woff2?|mp[34]|m4a|wav|ogg|car|dylib)$/i;
export function inspect(buf, allowed) {
  const { entries, beforeDirectory } = unzip(buf);
  const entry = (name) => entries.find((e) => (name instanceof RegExp ? name.test(e.name) : e.name === name));
  const found = [];
  let kind;
  const android = (parse, manifest, resources) => {
    const configs = entries.filter((e) => resources.test(e.name)).map((e) => {
      try {
        return parse(e.read());
      } catch {
        return null; // another kind of XML
      }
    }).filter((x) => x?.name === "network-security-config");
    found.push(...judgeAndroid(parse(manifest.read()), configs, allowed));
  };
  const infoPlist = entry(/^Payload\/[^/]+\.app\/Info\.plist$/);
  if (entry("AndroidManifest.xml")) {
    kind = "apk";
    android(binaryXml, entry("AndroidManifest.xml"), /^res\/.*\.xml$/);
    if (beforeDirectory.includes("Android Debug")) found.push({ level: "warning", rule: "signature", name: "debug key", text: "signed with Android's public debug key: fine for this check, never for a release" });
  } else if (entry("base/manifest/AndroidManifest.xml")) {
    kind = "aab";
    android(protoXml, entry("base/manifest/AndroidManifest.xml"), /^base\/res\/.*\.xml$/);
    if (entries.some((e) => /^META-INF\/.*\.(RSA|EC|DSA)$/.test(e.name) && e.read().includes("Android Debug"))) found.push({ level: "warning", rule: "signature", name: "debug key", text: "signed with Android's public debug key: fine for this check, never for a release" });
  } else if (infoPlist) {
    kind = "ipa";
    found.push(...judgeIos(plist(infoPlist.read()), entry(/^Payload\/[^/]+\.app\/embedded\.mobileprovision$/)?.read().toString("latin1")));
  } else throw new Error("this is neither an .apk, an .aab nor an .ipa file");

  let scanned = 0;
  for (const e of entries) {
    if (e.name.endsWith("/") || e.name.startsWith("BUNDLE-METADATA/")) continue; // for the store; it never reaches a phone
    if (/\.map$/.test(e.name)) found.push({ level: "error", rule: "source-map", name: e.name, text: `${e.name} gives away the source code` });
    if (/\.(jks|keystore|p12|p8|pfx)$/i.test(e.name) || /(^|\/)\.env(\.|$)/.test(e.name)) found.push({ level: "error", rule: "secret", name: e.name, text: `${e.name} is in the package` });
    if (SKIP.test(e.name)) continue;
    scanned++;
    for (const secret of secretsIn(e.read().toString("latin1"))) found.push({ level: "error", rule: "secret", name: e.name, text: `${secret} in ${e.name}: whoever has the app has it. Replace the key at its provider, then move the call to the server` });
  }
  return { kind, scanned, found };
}

export function main(argv, log = console.log) {
  const at = argv.indexOf("--config");
  const configFile = at === -1 ? ".claude/ideal-agentic-env.json" : argv[at + 1];
  const file = argv.find((a, i) => !a.startsWith("--") && (at === -1 || i !== at + 1));
  if (!file) throw new Error("name the built app: an .apk, .aab or .ipa file");
  const mobile = existsSync(configFile) ? JSON.parse(readFileSync(configFile, "utf8")).appsec?.mobile ?? {} : {};
  const accept = mobile.accept ?? [];
  if (!Array.isArray(accept) || accept.some((a) => !a?.rule || !a?.name || !String(a?.reason ?? "").trim())) throw new Error("every entry of appsec.mobile.accept needs a rule, a name and a reason");
  const { kind, scanned, found } = inspect(readFileSync(file), mobile.permissions ?? []);
  const accepted = (f) => f.rule !== "secret" && accept.some((a) => a.rule === f.rule && a.name === f.name);
  const open = found.filter((f) => !accepted(f));
  const errors = open.filter((f) => f.level === "error").length;
  if (argv.includes("--json")) log(JSON.stringify({ file, kind, findings: open, accepted: found.filter(accepted) }, null, 2));
  else {
    for (const f of [...open].sort((a, b) => a.level.localeCompare(b.level))) log(`${f.level.padEnd(7)} [${f.rule}] ${f.text}`);
    log(`mobile-release-check: ${kind}, ${scanned} file(s) searched for secrets, ${errors} error(s), ${open.length - errors} warning(s), ${found.length - open.length} accepted`);
  }
  return errors ? 1 : 0;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (e) {
    console.error(`mobile-release-check: ${e.message}`);
    process.exitCode = 2;
  }
}
