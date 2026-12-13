// creative's profile detection through the shared setup (shared/stack-lib.mjs is tested in scripts/): the web rules
// never load in a React Native package, and rn-creative loads only there (ADR-0026).
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function project(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-creative-"));
  spawnSync("git", ["init", "-q", "-b", "main"], { cwd: root });
  for (const [rel, content] of Object.entries(files)) {
    mkdirSync(dirname(join(root, rel)), { recursive: true });
    writeFileSync(join(root, rel), typeof content === "string" ? content : JSON.stringify(content, null, 2));
  }
  return root;
}
const config = { ".claude/ideal-agentic-env.json": { verify: { fast: [], full: [] }, format: [] } };
const app = (dependencies) => project({ "package.json": { name: "app", private: true, dependencies }, "package-lock.json": "{}", ...config });
const rules = (plan) => plan.actions.filter((a) => a.rel.startsWith(".claude/rules/creative/")).map((a) => a.rel.split("/").pop()).sort();
const RN = { expo: "~58.0.0", "react-native": "0.88.2", react: "19.2.0" };

test("an Expo app with Reanimated and Gesture Handler gets rn-creative and no web rule", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ ...RN, "react-native-reanimated": "4.7.1", "react-native-gesture-handler": "~3.3.0" }));
  assert.deepEqual(plan.profiles, ["rn-creative"]);
  assert.deepEqual(rules(plan), ["rn-creative.md"]);
});

test("each React Native creative library alone is enough, in a bare React Native app too", () => {
  for (const dep of ["@shopify/react-native-skia", "@react-three/fiber", "expo-gl", "rive-react-native", "@rive-app/react-native", "lottie-react-native"]) {
    const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ "react-native": "0.88.2", [dep]: "1.0.0" }));
    assert.deepEqual(plan.profiles, ["rn-creative"], dep);
  }
});

test("React Three Fiber and Rive's web runtime in a React Native app load no web rule", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ ...RN, "@react-three/fiber": "9.8.2", three: "0.187.0", "expo-gl": "~58.0.4", "@rive-app/canvas": "2.39.0", "@rive-app/react-native": "0.5.20" }));
  assert.deepEqual(plan.profiles, ["rn-creative"]);
  assert.deepEqual(rules(plan), ["rn-creative.md"]);
});

test("a React Native app without a creative library gets nothing", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ ...RN, "expo-router": "~6.0.0" }));
  assert.deepEqual(plan.profiles, []);
  assert.deepEqual(rules(plan), []);
});

test("a web app never gets rn-creative, even with React Three Fiber", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ react: "19.2.0", "react-dom": "19.2.0", "@react-three/fiber": "9.8.2", three: "0.187.0", gsap: "3.13.0" }));
  assert.ok(!plan.profiles.includes("rn-creative"));
  assert.deepEqual(rules(plan), ["creative.md", "motion.md", "webgl.md"]);
});

test("in a monorepo each package gets its own rules", () => {
  const root = project({
    "package.json": { name: "mono", private: true, workspaces: ["apps/*"] },
    "package-lock.json": "{}",
    "apps/web/package.json": { name: "@acme/web", dependencies: { react: "19.2.0", gsap: "3.13.0" } },
    "apps/mobile/package.json": { name: "@acme/mobile", dependencies: { ...RN, "@shopify/react-native-skia": "2.14.0" } },
    ...config,
  });
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, root);
  assert.deepEqual(plan.profiles.sort(), ["creative (apps/web)", "motion (apps/web)", "rn-creative (apps/mobile)"]);
  const rn = plan.actions.find((a) => a.rel.endsWith("rn-creative.md")).content;
  assert.match(rn, /"apps\/mobile\/\*\*\/\*\.tsx"/);
  assert.doesNotMatch(rn, /apps\/web/);
  assert.doesNotMatch(plan.actions.find((a) => a.rel.endsWith("/motion.md")).content, /apps\/mobile/);
});
