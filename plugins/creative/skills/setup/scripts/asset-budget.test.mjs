// The asset-budget script creative:setup installs, rendered as setup renders it, and creative's contract.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();

function put(root, rel, content) {
  mkdirSync(dirname(join(root, rel)), { recursive: true });
  writeFileSync(join(root, rel), Buffer.isBuffer(content) || typeof content === "string" ? content : JSON.stringify(content, null, 2));
}
const GIT_ID = ["-c", "user.name=t", "-c", "user.email=t@example.invalid", "-c", "commit.gpgsign=false"];
function git(cwd, ...args) {
  const r = spawnSync("git", [...GIT_ID, ...args], { cwd, encoding: "utf8" });
  if (r.status !== 0) throw new Error(r.stderr);
  return r.stdout.trim();
}
function repo(files) {
  const root = mkdtempSync(join(tmpdir(), "iae-assets-"));
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "core.autocrlf", "false");
  for (const [rel, content] of Object.entries(files)) put(root, rel, content);
  git(root, "add", "-A");
  git(root, "commit", "-q", "--allow-empty", "-m", "base");
  git(root, "switch", "-q", "-c", "feat/assets");
  return root;
}

// ---------- binary fixtures (headers only, padded to a size) ----------

const pad = (head, bytes = head.length) => Buffer.concat([head, Buffer.alloc(Math.max(0, bytes - head.length))]);
function png(w, h, bytes) {
  const b = Buffer.alloc(33);
  Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32BE(13, 8);
  b.write("IHDR", 12, "ascii");
  b.writeUInt32BE(w, 16);
  b.writeUInt32BE(h, 20);
  return pad(b, bytes);
}
function jpeg(w, h) {
  const app0 = Buffer.from([0xff, 0xe0, 0x00, 0x04, 0x00, 0x00]);
  const sof = Buffer.from([0xff, 0xc0, 0x00, 0x11, 0x08, h >> 8, h & 0xff, w >> 8, w & 0xff, 0x03, 0, 0, 0, 0, 0, 0, 0, 0, 0]);
  return Buffer.concat([Buffer.from([0xff, 0xd8]), app0, sof, Buffer.alloc(16)]);
}
function webpX(w, h) {
  const b = Buffer.alloc(30);
  b.write("RIFF", 0, "ascii");
  b.write("WEBP", 8, "ascii");
  b.write("VP8X", 12, "ascii");
  b.writeUIntLE(w - 1, 24, 3);
  b.writeUIntLE(h - 1, 27, 3);
  return b;
}
function ktx2(w, h, bytes) {
  const b = Buffer.alloc(80);
  Buffer.from([0xab, 0x4b, 0x54, 0x58, 0x20, 0x32, 0x30, 0xbb, 0x0d, 0x0a, 0x1a, 0x0a]).copy(b, 0);
  b.writeUInt32LE(w, 20);
  b.writeUInt32LE(h, 24);
  return pad(b, bytes);
}
const KB = 1024;

// ---------- the rendered script ----------

const project = mkdtempSync(join(tmpdir(), "iae-creative-"));
put(project, "package.json", { dependencies: { three: "0.187.0", react: "19.2.0" } });
put(project, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] } });
const plan = buildStackPlan(PLUGIN_ROOT, plugin, contract, project);
const SCRIPT = join(mkdtempSync(join(tmpdir(), "iae-asset-budget-")), "asset-budget.mjs");
writeFileSync(SCRIPT, plan.actions.find((a) => a.rel === ".github/scripts/asset-budget.mjs").content);
const ab = await import(pathToFileURL(SCRIPT).href);
const LOCAL = { GITHUB_ACTIONS: "", GITHUB_BASE_REF: "" };

const complete = (extra = {}) => ({ source: "in-house", author: "Studio team", license: "LicenseRef-Proprietary", date: "2026-12-13", ai: false, ...extra });
const errors = (r) => r.lines.filter((l) => l.startsWith("error"));
const rulesOf = (r) => errors(r).map((l) => /^error {3}(\S+): \[([a-z-]+)\]/.exec(l)).map((m) => `${m[1]}: ${m[2]}`).sort();

test("setup installs the managed script, the provenance file, the verify.full step and the asset budget", () => {
  const script = plan.actions.find((a) => a.rel === ".github/scripts/asset-budget.mjs");
  assert.equal(script.action, "create");
  assert.match(script.content, /Managed by creative \S+ \(ideal-agentic-env\)/);
  const prov = plan.actions.find((a) => a.rel === "assets/PROVENANCE.json");
  assert.deepEqual(JSON.parse(prov.content).assets, {});
  const cfg = JSON.parse(plan.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.deepEqual(cfg.verify.full, [{ name: "asset-budget", run: "node .github/scripts/asset-budget.mjs" }]);
  const { provenance, textureMaxPx, textureMaxKb, glbMaxKb, fontMaxKb } = ab.DEFAULTS;
  assert.deepEqual(cfg.creative.budget.assets, { provenance, textureMaxPx, textureMaxKb, glbMaxKb, fontMaxKb });
  assert.equal(cfg.creative.budget.webglContexts, 1);
});

test("setup adds creative.budget.assets next to an existing creative.budget and never changes a value", () => {
  const root = mkdtempSync(join(tmpdir(), "iae-creative-"));
  put(root, "package.json", { dependencies: { gsap: "3.13.0" } });
  put(root, ".claude/ideal-agentic-env.json", {
    verify: { fast: [], full: [] },
    creative: { budget: { webglContexts: 2, fps: { desktop: 40 }, longTasksMs: { desktop: 300, mobile: 1200 } } },
  });
  const p = buildStackPlan(PLUGIN_ROOT, plugin, contract, root);
  const action = p.actions.find((a) => a.rel === ".claude/ideal-agentic-env.json");
  assert.equal(action.action, "merge");
  assert.match(action.note, /creative\.budget\.assets, creative\.budget\.fps\.mobile/);
  const cfg = JSON.parse(action.content);
  assert.equal(cfg.creative.budget.webglContexts, 2);
  assert.equal(cfg.creative.budget.longTasksMs.desktop, 300, "the 0.7.0 default (400) never replaces a value the project has");
  assert.deepEqual(cfg.creative.budget.fps, { desktop: 40, mobile: 30 });
  assert.equal(cfg.creative.budget.assets.textureMaxPx, 2048);

  put(root, ".claude/ideal-agentic-env.json", { verify: { fast: [], full: [] }, creative: { budget: { ...cfg.creative.budget, assets: { textureMaxPx: 4096 } } } });
  const again = JSON.parse(buildStackPlan(PLUGIN_ROOT, plugin, contract, root).actions.find((a) => a.rel === ".claude/ideal-agentic-env.json").content);
  assert.equal(again.creative.budget.assets.textureMaxPx, 4096, "an existing threshold is kept");
  assert.equal(again.creative.budget.assets.fontMaxKb, 150, "a missing one is added");
});

test("imageSize reads PNG, JPEG, WebP, KTX2, GIF, Radiance HDR and AVIF headers", () => {
  assert.deepEqual(ab.imageSize(png(4096, 2048), "png"), { width: 4096, height: 2048 });
  assert.deepEqual(ab.imageSize(jpeg(1920, 1080), "jpg"), { width: 1920, height: 1080 });
  assert.deepEqual(ab.imageSize(webpX(3000, 200), "webp"), { width: 3000, height: 200 });
  assert.deepEqual(ab.imageSize(ktx2(1024, 512), "ktx2"), { width: 1024, height: 512 });
  const gif = Buffer.alloc(13);
  gif.write("GIF89a", 0, "ascii");
  gif.writeUInt16LE(320, 6);
  gif.writeUInt16LE(240, 8);
  assert.deepEqual(ab.imageSize(gif, "gif"), { width: 320, height: 240 });
  assert.deepEqual(ab.imageSize(Buffer.from("#?RADIANCE\nFORMAT=32-bit_rle_rgbe\n\n-Y 2048 +X 4096\n"), "hdr"), { width: 4096, height: 2048 });
  const ispe = Buffer.alloc(20);
  ispe.write("ispe", 4, "ascii");
  ispe.writeUInt32BE(2560, 12);
  ispe.writeUInt32BE(1440, 16);
  assert.deepEqual(ab.imageSize(Buffer.concat([Buffer.alloc(40), ispe]), "avif"), { width: 2560, height: 1440 });
  assert.equal(ab.imageSize(Buffer.from("not an image"), "png"), null);
});

test("provenance records: complete, AI-generated and incomplete", () => {
  assert.deepEqual(ab.recordProblems(complete()), []);
  assert.deepEqual(ab.recordProblems(complete({ ai: true, author: undefined, model: "image model 3.1", prompt: "docs/prompts/hero.md" })), []);
  assert.match(ab.recordProblems(complete({ ai: true, author: "me" })).join(), /`model`.*`prompt`/);
  assert.match(ab.recordProblems(complete({ license: "unknown", date: "13.12.2026" })).join(), /`license`.*`date`/);
  assert.match(ab.recordProblems({ source: "https://example.com" }).join(), /`license`/);
});

const SMALL = { creative: { budget: { assets: { textureMaxPx: 2048, textureMaxKb: 64, glbMaxKb: 32, fontMaxKb: 16 } } } };

test("block: new assets without provenance, over budget or uncompressed in a 3D folder turn red", () => {
  const root = repo({ ".claude/ideal-agentic-env.json": SMALL, "assets/PROVENANCE.json": { version: 1, assets: { "public/models/old.glb": complete() } } });
  put(root, "public/images/hero.avif", Buffer.alloc(10));
  put(root, "public/models/robot.glb", Buffer.alloc(40 * KB));
  put(root, "public/models/textures/albedo.png", png(4096, 4096, 2 * KB));
  put(root, "public/env/sky.ktx2", ktx2(1024, 1024, 100 * KB));
  put(root, "public/fonts/Display.woff2", Buffer.alloc(20 * KB));
  put(root, "public/anim/intro.riv", "version https://git-lfs.github.com/spec/v1\noid sha256:abc\nsize 12\n");
  put(root, "public/sounds/click.mp3", Buffer.alloc(10));
  put(root, "assets/PROVENANCE.json", {
    version: 1,
    assets: {
      "public/models/robot.glb": complete(),
      "public/models/textures/*.png": complete(),
      "public/env/sky.ktx2": complete(),
      "public/fonts/Display.woff2": complete({ license: "OFL-1.1", source: "https://fonts.example/display" }),
      "public/sounds/click.mp3": complete({ ai: true, model: "audio model 2" }),
    },
  });
  const r = ab.run(root, { env: LOCAL });
  assert.equal(r.code, 1, r.lines.join("\n"));
  assert.deepEqual(rulesOf(r), [
    "public/anim/intro.riv: lfs-pointer",
    "public/env/sky.ktx2: texture-bytes",
    "public/fonts/Display.woff2: font-bytes",
    "public/images/hero.avif: provenance-missing",
    "public/models/robot.glb: model-bytes",
    "public/models/textures/albedo.png: texture-dimensions",
    "public/models/textures/albedo.png: texture-uncompressed",
    "public/sounds/click.mp3: provenance-invalid",
  ]);
});

test("allow: complete records and assets within budget pass; old assets wait for --all; CI pushes are skipped", () => {
  const root = repo({ "public/legacy/logo.png": png(64, 64) });
  put(root, ".claude/ideal-agentic-env.json", SMALL);
  put(root, "public/models/robot.glb", Buffer.alloc(8 * KB));
  put(root, "public/models/textures/albedo.ktx2", ktx2(2048, 2048, 32 * KB));
  put(root, "public/fonts/Display-Regular.woff2", Buffer.alloc(12 * KB));
  put(root, "public/fonts/Display-Bold.woff2", Buffer.alloc(12 * KB));
  put(root, "public/images/hero.avif", Buffer.alloc(10));
  put(root, "docs/screenshot.png", png(3000, 2000));
  put(root, "e2e/home.spec.ts-snapshots/home.png", png(1280, 800));
  put(root, "assets/PROVENANCE.json", {
    version: 1,
    assets: {
      "public/models/robot.glb": complete({ source: "https://models.example/robot", author: "A. Modeler", license: "CC-BY-4.0" }),
      "public/models/textures/albedo.ktx2": complete(),
      "public/fonts/Display-*.woff2": complete({ license: "OFL-1.1", author: "Example Foundry", source: "https://fonts.example/display" }),
      "public/images/hero.avif": complete({ ai: true, author: undefined, model: "image model 3.1", prompt: "a quiet harbour at dawn, art direction v2" }),
    },
  });
  const r = ab.run(root, { env: LOCAL });
  assert.equal(r.code, 0, r.lines.join("\n"));
  assert.match(r.lines.at(-1), /5 asset\(s\) checked, 0 problem/);
  git(root, "add", "-A");
  const all = ab.run(root, { all: true });
  assert.deepEqual(rulesOf(all), ["public/legacy/logo.png: provenance-missing"], "--all checks the tracked legacy logo too");
  assert.match(ab.run(root, { env: { GITHUB_ACTIONS: "true", GITHUB_EVENT_NAME: "push" } }).lines[0], /skipped/);
});

test("exceptions need a reason and lift only budget rules, never provenance", () => {
  const root = repo({});
  put(root, "public/models/hero.glb", Buffer.alloc(40 * KB));
  put(root, "public/models/textures/hero.ktx2", ktx2(4096, 4096, 10));
  put(root, "assets/PROVENANCE.json", { version: 1, assets: { "public/models/hero.glb": complete() } });
  const allow = [{ match: "public/models/**", reason: "the hero scene is the whole page; agreed in the experience plan", rules: ["model-bytes", "texture-dimensions"] }];
  put(root, ".claude/ideal-agentic-env.json", { creative: { budget: { assets: { glbMaxKb: 32, allow } } } });
  const r = ab.run(root, { env: LOCAL });
  assert.deepEqual(rulesOf(r), ["public/models/textures/hero.ktx2: provenance-missing"]);
  assert.equal(r.lines.filter((l) => l.startsWith("allowed")).length, 2);

  put(root, ".claude/ideal-agentic-env.json", { creative: { budget: { assets: { allow: [{ match: "public/**" }], glbMaxKb: -1 } } } });
  const bad = ab.run(root, { env: LOCAL });
  assert.equal(bad.code, 1);
  assert.match(bad.lines.join("\n"), /glbMaxKb must be a positive number[\s\S]*allow\[0\] \(public\/\*\*\) needs a `reason`/);
  put(root, ".claude/ideal-agentic-env.json", { creative: { budget: { assets: { allow: [{ match: "public/**", reason: "provenance is someone else's job", rules: ["provenance-missing"] }] } } } });
  assert.match(ab.run(root, { env: LOCAL }).lines[0], /`rules` may list only texture-dimensions/);
});

test("a missing or broken provenance file fails closed once an asset changes", () => {
  const root = repo({ "src/app.ts": "export {};\n" });
  put(root, "src/app.ts", "export const x = 1;\n");
  assert.equal(ab.run(root, { env: LOCAL }).code, 0, "no asset changed");
  put(root, "public/images/hero.webp", webpX(1600, 900));
  const missing = ab.run(root, { env: LOCAL });
  assert.deepEqual(rulesOf(missing), ["public/images/hero.webp: provenance-missing"]);
  put(root, "assets/PROVENANCE.json", "{ not json");
  const broken = ab.run(root, { env: LOCAL });
  assert.equal(broken.code, 1);
  assert.match(broken.lines[0], /PROVENANCE\.json is not valid JSON/);
});

test("the script runs from the command line with the exit code of the check", () => {
  const root = repo({});
  put(root, "public/images/hero.webp", webpX(1600, 900));
  const r = spawnSync(process.execPath, [SCRIPT], { cwd: root, encoding: "utf8", env: { ...process.env, ...LOCAL, GITHUB_ACTIONS: "", GITHUB_BASE_REF: "" } });
  assert.equal(r.status, 1, r.stdout + r.stderr);
  assert.match(r.stdout, /public\/images\/hero\.webp: \[provenance-missing\]/);
});
