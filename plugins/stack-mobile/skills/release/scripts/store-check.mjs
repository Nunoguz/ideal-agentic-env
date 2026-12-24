#!/usr/bin/env node
// Compares an Expo app's resolved configuration with what the stores require today and soon (store-facts.mjs).
// Reads only: `expo config --type introspect` runs the config plugins in memory and writes nothing. No network.
//
//   node store-check.mjs [--app <dir>] [--profile production] [--today YYYY-MM-DD] [--json]
//
// Levels: fail (a store rejects it today, exit 1), warn (it starts within 90 days, or needs a look), ask (no file can
// show it: a person answers). A permission whose declaration was accepted in Play Console is listed by name in
// "store": { "declared": ["android.permission.…"] } of .claude/ideal-agentic-env.json.
import { spawnSync } from "node:child_process";
import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { ANDROID, BY_HAND, CHECKED, IOS, PERMISSIONS, SOURCES, STALE_DAYS } from "./store-facts.mjs";

const SOON_DAYS = 90;
const DAY = 86_400_000;
const text = (p) => {
  try {
    return readFileSync(p, "utf8");
  } catch {
    return "";
  }
};
const json = (p) => {
  const raw = text(p);
  if (!raw) return null;
  try {
    return JSON.parse(raw);
  } catch {
    throw new Error(`${p} is not valid JSON`);
  }
};
/** The first `rel` that exists in `dir` or one of its parents: node_modules is often hoisted to the workspace root. */
function upwards(dir, rel) {
  for (let d = resolve(dir); ; d = dirname(d)) {
    if (existsSync(join(d, rel))) return join(d, rel);
    if (d === dirname(d)) return null;
  }
}

/** A build profile of eas.json with everything it `extends`. */
export function easProfile(eas, name, seen = new Set()) {
  const p = eas?.build?.[name];
  if (!p || seen.has(name)) return {};
  const base = p.extends ? easProfile(eas, p.extends, new Set([...seen, name])) : {};
  return { ...base, ...p, env: { ...base.env, ...p.env }, ios: { ...base.ios, ...p.ios }, android: { ...base.android, ...p.android } };
}

/** Permissions in an AndroidManifest.xml that a build keeps; `tools:node="remove"` ones are returned apart. */
export function manifestPermissions(xml) {
  const kept = [];
  const removed = [];
  for (const [tag] of xml.replace(/<!--[\s\S]*?-->/g, "").matchAll(/<uses-permission(?:-sdk-23)?\b[^>]*>/g)) {
    const name = /android:name="([^"]+)"/.exec(tag)?.[1];
    if (name) (/tools:node="remove"/.test(tag) ? removed : kept).push(name);
  }
  return { kept, removed };
}

/** { permission: package } for the app's own dependencies: Gradle merges a library's manifest into the app's. */
export function libraryPermissions(app) {
  const out = {};
  for (const name of Object.keys(json(join(app, "package.json"))?.dependencies ?? {})) {
    const dir = upwards(app, `node_modules/${name}`);
    if (!dir) continue;
    for (const p of manifestPermissions(text(join(dir, "android/src/main/AndroidManifest.xml"))).kept) out[p] ??= name;
  }
  return out;
}

/** Everything the rules look at, from the project. `introspected` is the output of expo config --type introspect. */
export function facts(app, introspected, profile = {}) {
  const mods = introspected._internal?.modResults ?? {};
  const props = Object.fromEntries((mods.android?.gradleProperties ?? []).filter((p) => p.type === "property").map((p) => [p.key, p.value]));
  const entries = mods.android?.manifest?.manifest?.["uses-permission"] ?? [];
  const named = (list) => list.map((p) => p.$?.["android:name"]).filter(Boolean);
  const isRemoved = (p) => p.$?.["tools:node"] === "remove";
  const catalog = upwards(app, "node_modules/react-native/gradle/libs.versions.toml");
  const gradle = text(join(app, "android/build.gradle"));
  const fromProps = props["android.targetSdkVersion"];
  const fromGradle = /targetSdkVersion\s*=?\s*(\d+)/.exec(gradle)?.[1];
  const fromCatalog = /^targetSdk\s*=\s*"(\d+)"/m.exec(catalog ? text(catalog) : "")?.[1];
  return {
    platforms: introspected.platforms ?? ["ios", "android"],
    targetSdk: Number(fromProps ?? fromGradle ?? fromCatalog) || null,
    minify: props["android.enableMinifyInReleaseBuilds"] === "true",
    permissions: named(entries.filter((p) => !isRemoved(p))),
    removed: named(entries.filter(isRemoved)),
    libraries: libraryPermissions(app),
    deploymentTarget: introspected.ios?.deploymentTarget ?? mods.ios?.podfileProperties?.["ios.deploymentTarget"] ?? null,
    infoPlist: mods.ios?.infoPlist ?? introspected.ios?.infoPlist ?? {},
    privacyManifest: Boolean(introspected.ios?.privacyManifests) || (existsSync(join(app, "ios")) && readdirSync(join(app, "ios"), { recursive: true }).some((f) => /^(?!Pods).*PrivacyInfo\.xcprivacy$/.test(String(f)))),
    xcodeImage: profile.ios?.image ?? null,
  };
}

/** [{ level, store, text, source }] for the given facts. */
export function check(f, { today, declared = [] }) {
  const out = [];
  const soon = new Date(Date.parse(today) + SOON_DAYS * DAY).toISOString().slice(0, 10);
  const add = (level, store, message, source) => out.push({ level, store, text: message, source });
  const ask = (store) => {
    for (const q of BY_HAND.filter((x) => x.store === store && (!x.since || x.since <= soon))) add("ask", store, `${q.text}${q.since ? ` (since ${q.since})`.replace("since", q.since > today ? "from" : "since") : ""}`, q.source);
  };
  const age = Math.floor((Date.parse(today) - Date.parse(CHECKED)) / DAY);
  if (age > STALE_DAYS) add("warn", "both", `the store facts were last checked on ${CHECKED}, ${age} days ago: read the source pages again before trusting this list`, SOURCES.update);

  if (f.platforms.includes("android")) {
    const rule = ANDROID.targetSdk;
    if (!f.targetSdk) add("warn", "Play", `the target API level could not be read; Play asks for ${rule.min} or newer`, rule.source);
    else if (f.targetSdk < rule.min) add("fail", "Play", `the app targets API ${f.targetSdk}; since ${rule.since} a new app or an update must target ${rule.min} or newer`, rule.source);
    const all = new Map(Object.entries(f.libraries).filter(([p]) => !f.removed.includes(p)));
    for (const p of f.permissions) all.set(p, null);
    for (const rulePermission of PERMISSIONS.filter((p) => all.has(p.name) && !declared.includes(p.name))) {
      const { name, instead, since, minTarget, source } = rulePermission;
      if (minTarget && (f.targetSdk ?? 0) < minTarget) continue;
      const pkg = all.get(name);
      const how = pkg ? `block it with android.blockedPermissions, or use ${instead}` : `use ${instead}`;
      const when = since && since > today ? `from ${since} ` : "";
      add(when ? "warn" : "fail", "Play", `${name}${pkg ? ` (added by ${pkg})` : ""} ${when}needs a declaration in Play Console: ${how}, or send the declaration and list the permission in store.declared`, source);
    }
    if (!f.minify && ANDROID.codeOptimization.since <= soon) add("warn", "Play", `release builds do not use R8 (android.enableMinifyInReleaseBuilds of expo-build-properties); from ${ANDROID.codeOptimization.since} Play measures apps with over 10 MB of DEX code (games: 50 MB)`, ANDROID.codeOptimization.source);
    ask("Play");
  }

  if (f.platforms.includes("ios")) {
    const { deploymentTarget: target, xcode } = IOS;
    if (f.deploymentTarget && Number.parseInt(f.deploymentTarget, 10) < target.min) add("fail", "App Store", `the app targets iOS ${f.deploymentTarget}; since ${target.since} it must target iOS ${target.min} or later`, target.source);
    const image = /xcode-(\d+)/.exec(f.xcodeImage ?? "")?.[1];
    if (image && Number(image) < xcode.min) add("fail", "App Store", `eas.json builds with ${f.xcodeImage}; since ${xcode.since} an upload must be built with Xcode ${xcode.min} or later`, xcode.source);
    for (const [key, value] of Object.entries(f.infoPlist).filter(([k]) => /^NS.*UsageDescription$/.test(k))) {
      if (!String(value ?? "").trim()) add("fail", "App Store", `${key} is empty: say what the feature does with the access`, SOURCES.appleReview);
      else if (/^Allow \$\(PRODUCT_NAME\) to\b/.test(value)) add("warn", "App Store", `${key} is the library's default text: say what this app does with the access`, SOURCES.appleReview);
    }
    if (f.infoPlist.ITSAppUsesNonExemptEncryption === undefined) add("warn", "App Store", "ios.config.usesNonExemptEncryption is not set: every upload waits for the export compliance question", "https://developer.apple.com/documentation/security/complying-with-encryption-export-regulations");
    if (!f.privacyManifest) add("warn", "App Store", "no ios.privacyManifests: the libraries bring their own, but the data and the required-reason APIs of this app's own code are not declared", SOURCES.appleUpcoming);
    ask("App Store");
  }
  return out;
}

function introspect(app, env) {
  const bin = upwards(app, "node_modules/expo/bin/cli");
  if (!bin) throw new Error(`${app} has no installed expo package; run the install first (this check covers Expo apps only)`);
  const r = spawnSync(process.execPath, [bin, "config", "--type", "introspect", "--json"], { cwd: app, encoding: "utf8", windowsHide: true, timeout: 120000, maxBuffer: 32 * 1024 * 1024, env: { ...process.env, ...env, EXPO_OFFLINE: "1" } });
  if (r.status !== 0) throw new Error(`expo config failed (exit ${r.status}):\n${(r.stderr || r.stdout || "").slice(-1500)}`);
  // A config that logs prints before the JSON.
  return JSON.parse(r.stdout.slice(r.stdout.search(/^\{/m)));
}

export function main(argv) {
  const opts = { app: ".", profile: "production", today: new Date().toISOString().slice(0, 10), json: false };
  for (let i = 0; i < argv.length; i++) {
    if (argv[i] === "--json") opts.json = true;
    else if (["--app", "--profile", "--today"].includes(argv[i]) && argv[i + 1]) opts[argv[i].slice(2)] = argv[++i];
    else throw new Error(`unknown or incomplete argument: ${argv[i]}`);
  }
  if (!/^\d{4}-\d{2}-\d{2}$/.test(opts.today) || Number.isNaN(Date.parse(opts.today))) throw new Error("--today is a date: YYYY-MM-DD");
  const app = resolve(opts.app);
  const eas = json(join(app, "eas.json"));
  if (eas && !eas.build?.[opts.profile]) throw new Error(`eas.json has no build profile "${opts.profile}"; pass --profile`);
  const profile = easProfile(eas, opts.profile);
  const env = Object.fromEntries(Object.entries(profile.env ?? {}).map(([k, v]) => [k, String(v)]));
  const configFile = upwards(app, ".claude/ideal-agentic-env.json");
  const declared = (configFile && json(configFile)?.store?.declared) || [];
  const f = facts(app, introspect(app, env), profile);
  const results = check(f, { today: opts.today, declared });
  if (opts.json) console.log(JSON.stringify({ checked: CHECKED, facts: { ...f, infoPlist: undefined }, results }, null, 2));
  else {
    console.log(`store-check: ${eas ? `profile ${opts.profile}` : "no eas.json, so no build profile"}, target API ${f.targetSdk ?? "unknown"}, store facts of ${CHECKED}`);
    for (const level of ["fail", "warn", "ask"]) for (const r of results.filter((x) => x.level === level)) console.log(`${level.toUpperCase().padEnd(4)} ${r.store}: ${r.text}\n     ${r.source}`);
  }
  return results.some((r) => r.level === "fail") ? 1 : 0;
}

if (process.argv[1] && existsSync(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url))) {
  try {
    process.exitCode = main(process.argv.slice(2));
  } catch (err) {
    console.error(`store-check: ${err.message}`);
    process.exitCode = 2;
  }
}
