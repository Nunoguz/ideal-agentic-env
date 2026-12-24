#!/usr/bin/env node
// Proof of appsec's mobile-release-check.mjs on files that Google's own aapt2 wrote, not on our test's: the manifest and
// network configuration of a clean and of a bad app, linked as .apk and as the protobuf form of an .aab. Needs the Android SDK
// (ANDROID_HOME; GitHub's Ubuntu runners have it) and `zip`. CI runs it (fixtures.yml).
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import { homedir, tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHECK = join(dirname(fileURLToPath(import.meta.url)), "../plugins/appsec/skills/mobile-security/scripts/mobile-release-check.mjs");
const sdk = [process.env.ANDROID_HOME, process.env.ANDROID_SDK_ROOT, join(homedir(), "Library/Android/sdk")].find((d) => d && existsSync(d));
if (!sdk) throw new Error("no Android SDK: set ANDROID_HOME");
const newest = (dir) => readdirSync(join(sdk, dir)).filter((d) => /\d/.test(d)).sort((a, b) => a.localeCompare(b, "en", { numeric: true })).at(-1);
const aapt2 = join(sdk, "build-tools", newest("build-tools"), "aapt2");
const jar = join(sdk, "platforms", newest("platforms"), "android.jar");
const sh = (cmd, args, cwd) => {
  const r = spawnSync(cmd, args, { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(`${cmd} ${args.join(" ")}: ${r.stderr || r.stdout || r.error}`);
};
const NS = 'xmlns:android="http://schemas.android.com/apk/res/android"';
const manifest = (app, inside = "", outside = "") => `<manifest ${NS} package="dev.example.proof"><uses-sdk android:minSdkVersion="24" android:targetSdkVersion="36"/>${outside}<application ${app}><activity android:name=".Main" android:exported="true"><intent-filter><action android:name="android.intent.action.MAIN"/><category android:name="android.intent.category.LAUNCHER"/></intent-filter></activity>${inside}</application></manifest>`;
const key = `sk_${"live_"}51Hq8ZkLmNoPqRsTuVwXyZ01`; // put together here, so that no scanner takes it for a leak
const APPS = {
  clean: {
    manifest: manifest('android:allowBackup="false" android:networkSecurityConfig="@xml/net"', '<receiver android:name=".Push" android:exported="true" android:permission="com.google.android.c2dm.permission.SEND"/>', '<uses-permission android:name="android.permission.INTERNET"/>'),
    net: '<network-security-config><base-config cleartextTrafficPermitted="false"/><debug-overrides><trust-anchors><certificates src="user"/></trust-anchors></debug-overrides></network-security-config>',
    bundle: "const greeting = 'hello';",
    expect: [],
  },
  bad: {
    manifest: manifest('android:debuggable="true" android:networkSecurityConfig="@xml/net"', '<receiver android:name=".Wipe" android:exported="true"/><provider android:name=".Files" android:authorities="dev.example.files" android:exported="true"/>', '<uses-permission android:name="android.permission.CAMERA"/>'),
    net: '<network-security-config><base-config cleartextTrafficPermitted="true"><trust-anchors><certificates src="user"/></trust-anchors></base-config><domain-config cleartextTrafficPermitted="true"><domain includeSubdomains="true">api.shop.test</domain></domain-config></network-security-config>',
    bundle: `\0loading${key}tryAgain`,
    expect: ["backup application", "cleartext api.shop.test", "cleartext base-config", "debuggable application", "exported .Files", "exported .Wipe", "permission android.permission.CAMERA", "secret assets/index.android.bundle", "user-certificates user"],
  },
};
const root = mkdtempSync(join(tmpdir(), "iae-mobile-proof-"));
let failed = 0;
for (const [name, app] of Object.entries(APPS))
  for (const kind of ["apk", "aab"]) {
    const dir = join(root, `${name}-${kind}`);
    const module = kind === "aab" ? join(dir, "out/base") : join(dir, "out");
    for (const d of [join(dir, "res/xml"), join(module, "assets"), ...(kind === "aab" ? [join(module, "manifest")] : [])]) mkdirSync(d, { recursive: true });
    writeFileSync(join(dir, "AndroidManifest.xml"), app.manifest);
    writeFileSync(join(dir, "res/xml/net.xml"), app.net);
    sh(aapt2, ["compile", "--dir", "res", "-o", "res.zip"], dir);
    sh(aapt2, ["link", ...(kind === "aab" ? ["--proto-format"] : []), "-I", jar, "--manifest", "AndroidManifest.xml", "-o", "linked.zip", "res.zip"], dir);
    sh("unzip", ["-q", join(dir, "linked.zip"), "-d", module], dir);
    if (kind === "aab") sh("mv", ["AndroidManifest.xml", "manifest/"], module);
    writeFileSync(join(module, "assets/index.android.bundle"), app.bundle);
    sh("zip", ["-q", "-r", join(dir, `app.${kind}`), "."], join(dir, "out"));
    const r = spawnSync(process.execPath, [CHECK, `app.${kind}`, "--json"], { cwd: dir, encoding: "utf8" });
    const found = r.status === 2 ? [r.stderr] : JSON.parse(r.stdout).findings.filter((f) => f.level === "error").map((f) => `${f.rule} ${f.name.replace("base/", "").replace("dev.example.proof", "")}`).sort();
    const ok = JSON.stringify(found) === JSON.stringify(app.expect) && r.status === (app.expect.length ? 1 : 0);
    console.log(`${ok ? "ok  " : "FAIL"} ${name}.${kind}: ${app.expect.length} planted defect(s)`);
    if (!ok) {
      failed++;
      console.log({ found, expected: app.expect });
    }
  }
rmSync(root, { recursive: true, force: true });
process.exitCode = failed ? 1 : 0;
