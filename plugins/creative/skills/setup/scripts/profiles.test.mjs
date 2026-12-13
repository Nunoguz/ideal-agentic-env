// creative's profile detection through the shared setup (shared/stack-lib.mjs is tested in scripts/): the web rules
// never load in a React Native package, and rn-creative loads only there (ADR-0026). The assets profile always applies.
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
const named = (plan) => plan.profiles.filter((p) => p !== "assets");
const budget = (plan) => JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content).creative.budget;
const RN = { expo: "~58.0.0", "react-native": "0.88.2", react: "19.2.0" };

test("an Expo app with Reanimated and Gesture Handler gets rn-creative and no web rule", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ ...RN, "react-native-reanimated": "4.7.1", "react-native-gesture-handler": "~3.3.0" }));
  assert.deepEqual(plan.profiles, ["assets", "rn-creative"]);
  assert.deepEqual(rules(plan), ["rn-creative.md"]);
  // The web budgets (WebGL contexts, frame rate, long tasks) are measured by the Playwright spec and do not apply here.
  assert.deepEqual(Object.keys(budget(plan)), ["assets"]);
});

test("each React Native creative library alone is enough, in a bare React Native app too", () => {
  for (const dep of ["@shopify/react-native-skia", "@react-three/fiber", "expo-gl", "rive-react-native", "@rive-app/react-native", "lottie-react-native"]) {
    const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ "react-native": "0.88.2", [dep]: "1.0.0" }));
    assert.deepEqual(named(plan), ["rn-creative"], dep);
  }
});

test("React Three Fiber and Rive's web runtime in a React Native app load no web rule", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ ...RN, "@react-three/fiber": "9.8.2", three: "0.187.0", "expo-gl": "~58.0.4", "@rive-app/canvas": "2.39.0", "@rive-app/react-native": "0.5.20" }));
  assert.deepEqual(named(plan), ["rn-creative"]);
  assert.deepEqual(rules(plan), ["rn-creative.md"]);
});

test("before any creative library: no rule, but the asset check, provenance file and asset budget, and a note to re-run", () => {
  for (const deps of [{ ...RN, "expo-router": "~6.0.0" }, { react: "19.2.0", "react-dom": "19.2.0" }]) {
    const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app(deps));
    assert.deepEqual(plan.profiles, ["assets"]);
    assert.deepEqual(rules(plan), []);
    const created = plan.actions.filter((a) => a.action === "create").map((a) => a.rel).sort();
    assert.deepEqual(created, [".github/scripts/asset-budget.mjs", "assets/PROVENANCE.json"]);
    assert.deepEqual(Object.keys(budget(plan)), ["assets"]);
    assert.ok(plan.notes.some((n) => /no creative library is installed yet[\s\S]*run \/creative:setup again/.test(n)));
  }
});

test("a library added later brings its rules, the web budgets and no re-run note", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ vue: "3.5.0", nuxt: "4.7.1", "@tresjs/nuxt": "5.10.0" }));
  assert.deepEqual(plan.profiles, ["assets", "creative", "webgl"]);
  assert.deepEqual(rules(plan), ["creative.md", "webgl.md"]);
  assert.deepEqual(budget(plan), {
    assets: { provenance: "assets/PROVENANCE.json", textureMaxPx: 2048, textureMaxKb: 2048, glbMaxKb: 4096, fontMaxKb: 150 },
    webglContexts: 1,
    fps: { desktop: 50, mobile: 30 },
    longTasksMs: { desktop: 400, mobile: 1200 },
  });
  assert.ok(!plan.notes.some((n) => /no creative library/.test(n)));
  assert.ok(plan.notes.some((n) => /no @playwright\/test yet/.test(n)));
  assert.ok(!plan.notes.some((n) => /GSAP's own licence/.test(n)));
});

test("gsap brings the licence note; @playwright/test removes the Playwright note", () => {
  const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, app({ react: "19.2.0", gsap: "3.15.1", "@gsap/react": "2.1.2", "@playwright/test": "1.65.1" }));
  assert.ok(plan.notes.some((n) => /GSAP's own licence[\s\S]*\[\[PackageOverrides\]\]/.test(n)));
  assert.ok(!plan.notes.some((n) => /no @playwright\/test yet/.test(n)));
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
  assert.deepEqual(plan.profiles.sort(), ["assets", "creative (apps/web)", "motion (apps/web)", "rn-creative (apps/mobile)"]);
  const rn = plan.actions.find((a) => a.rel.endsWith("rn-creative.md")).content;
  assert.match(rn, /"apps\/mobile\/\*\*\/\*\.tsx"/);
  assert.doesNotMatch(rn, /apps\/web/);
  assert.doesNotMatch(plan.actions.find((a) => a.rel.endsWith("/motion.md")).content, /apps\/mobile/);
});
