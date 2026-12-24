#!/usr/bin/env node
// Proof of stack-mobile's store-check.mjs with a real, installed Expo app: the app as it is passes, and each planted
// configuration fails for its own reason with the right official page. fixture-run.mjs runs it in the copy of
// fixtures/expo-app (fixture.json, "after"). It changes app.config.ts there and puts it back.
import { spawnSync } from "node:child_process";
import { readFileSync, writeFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const CHECK = join(dirname(fileURLToPath(import.meta.url)), "../plugins/stack-mobile/skills/release/scripts/store-check.mjs");
const FILE = "app.config.ts";
const END = "export default config;";
const original = readFileSync(FILE, "utf8");
if (!original.includes(END)) throw new Error(`${FILE} no longer ends with "${END}"`);

const CASES = [
  ["the app as it is", "", 0, null],
  ["target API 35", `config.plugins!.push(["expo-build-properties", { android: { targetSdkVersion: 35 } }]);`, 1, /FAIL Play: the app targets API 35.*\n.*requirements\/target-sdk/],
  ["an SMS permission", `config.android!.permissions = ["android.permission.READ_SMS"];`, 1, /FAIL Play: android\.permission\.READ_SMS needs a declaration.*\n.*answer\/16558241/],
  ["the same permission, blocked", `config.android!.permissions = ["android.permission.READ_SMS"]; config.android!.blockedPermissions = ["android.permission.READ_SMS"];`, 0, null],
  ["precise location", `config.android!.permissions = ["ACCESS_FINE_LOCATION"];`, null, /(WARN|FAIL) Play: android\.permission\.ACCESS_FINE_LOCATION .*needs a declaration.*\n.*answer\/18100766/],
  ["an empty purpose string", `config.ios!.infoPlist = { NSCameraUsageDescription: "" };`, 1, /FAIL App Store: NSCameraUsageDescription is empty/],
];
let failed = 0;
try {
  for (const [name, plant, status, pattern] of CASES) {
    writeFileSync(FILE, original.replace(END, `${plant}\n${END}`));
    const r = spawnSync(process.execPath, [CHECK], { encoding: "utf8" });
    const ok = (status === null ? r.status !== 2 : r.status === status) && (!pattern || pattern.test(r.stdout));
    console.log(`${ok ? "ok  " : "FAIL"} store-check: ${name}`);
    if (!ok) {
      failed++;
      console.log(`exit ${r.status}\n${r.stdout}${r.stderr}`);
    }
  }
} finally {
  writeFileSync(FILE, original);
}
process.exitCode = failed ? 1 : 0;
