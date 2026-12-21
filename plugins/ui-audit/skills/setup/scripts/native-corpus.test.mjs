// The native clean corpus (quality plan Q6): real recorded trees, run through every rule that applies to the
// platform, must give no finding but the ones a test names. A rule opened to native has to stay silent here first.
import { test } from "node:test";
import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { load } from "./engine.mjs";

const FIX = join(dirname(fileURLToPath(import.meta.url)), "..", "fixtures");
const { toNodes } = await load("drivers/android-tree.mjs");
const { toIosNodes } = await load("drivers/ios-tree.mjs");
const { normalizeSnapshot } = await load("core/snapshot.mjs");
const { RULES, runRules } = await load("rules/index.mjs");

const snapOf = (platform, viewport, nodes) => normalizeSnapshot({ screen: "native", combo: { id: `${platform}-phone`, platform, cls: `${platform}:compact`, theme: "light" }, viewport, nodes });

test("Android Settings (a real recorded tree): no rule reports anything", () => {
  const nodes = toNodes(readFileSync(join(FIX, "android/app-info-1.0.xml"), "utf8"), { density: 420 });
  const issues = runRules(snapOf("android", { w: 411, h: 838 }, nodes), { rules: { override: {} } });
  assert.deepEqual(issues.map((i) => `${i.rule}: ${i.observation}`), []);
  assert.ok(RULES.filter((r) => r.platforms.includes("android")).length >= 30, "the corpus runs the native rules");
});

test("generic-link-text on native: a vague button from a real iOS tree shape is reported, a named one is not", () => {
  const xml = (labels) => `<?xml version="1.0" encoding="UTF-8"?><AppiumAUT><XCUIElementTypeApplication type="XCUIElementTypeApplication" name="T" label="T" enabled="true" visible="true" accessible="false" x="0" y="0" width="402" height="874" traits=""><XCUIElementTypeWindow type="XCUIElementTypeWindow" enabled="true" visible="true" accessible="false" x="0" y="0" width="402" height="874" traits="">${labels.map((l, i) => `<XCUIElementTypeButton type="XCUIElementTypeButton" name="${l}" label="${l}" enabled="true" visible="true" accessible="true" x="16" y="${120 + i * 80}" width="300" height="44" traits="Button"/>`).join("")}</XCUIElementTypeWindow></XCUIElementTypeApplication></AppiumAUT>`;
  const run = (labels) => runRules(snapOf("ios", { w: 402, h: 874 }, toIosNodes(xml(labels))), { rules: { override: {} } }).filter((i) => i.rule === "generic-link-text");
  const bad = run(["Click here", "Save"]);
  assert.equal(bad.length, 1);
  assert.match(bad[0].observation, /button named "Click here"/);
  assert.deepEqual(run(["Save", "Read the delivery terms"]), []);
});
