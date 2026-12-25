// game-sim-check on planted code, and game-check's settings. What game-check sees in a browser is proven in CI
// (scripts/game-check-proof.mjs on fixtures/game-web).
import { test } from "node:test";
import assert from "node:assert/strict";
import { copyFileSync, mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const TEMPLATES = join(dirname(fileURLToPath(import.meta.url)), "../templates/.github/scripts");
const dir = mkdtempSync(join(tmpdir(), "iae-game-scripts-"));
const load = (name) => {
  copyFileSync(join(TEMPLATES, `${name}.mjs.tmpl`), join(dir, `${name}.mjs`));
  return import(pathToFileURL(join(dir, `${name}.mjs`)).href);
};
const { run, codeOnly, importsOf } = await load("game-sim-check");
const { leaks, loadSettings, median, notTried, speedOk, speedProblem } = await load("game-check");

function project(files, game) {
  const root = mkdtempSync(join(tmpdir(), "iae-game-"));
  const all = { ...files, ...(game === undefined ? {} : { ".claude/ideal-agentic-env.json": JSON.stringify({ game }) }) };
  for (const [name, text] of Object.entries(all)) {
    mkdirSync(dirname(join(root, name)), { recursive: true });
    writeFileSync(join(root, name), text);
  }
  return root;
}
const sim = (code, game) => run(project({ "src/sim/world.ts": code }, game));

test("each thing that breaks a replay is found, with its line", () => {
  for (const [code, message] of [
    ["const r = Math.random();", /seeded generator/],
    ["const t = Date.now();", /count steps/],
    ["const t = new Date();", /count steps/],
    ["const t = performance.now();", /count steps/],
    ["setTimeout(jump, 100);", /timer/],
    ["const y = Math.sin(t);", /differently/],
    ["const y = Math . atan2(a, b);", /differently/],
    ["const y = v ** 2;", /multiply/],
    ["const { sin } = Math;", /another name/],
    ["const M = Math;", /another name/],
    ['const y = Math["sin"](t);', /hides/],
    ["const w = window.innerWidth;", /page/],
    ["localStorage.setItem(k, v);", /page/],
    ["const s = n.toLocaleString();", /language/],
    ["export async function step() {}", /cannot wait/],
    ["const s = `${Math.random()}`;", /seeded generator/],
    ['import Phaser from "phaser";', /imports phaser/],
    ['import "phaser";', /imports phaser/],
    ['export * from "../game/clock.ts";', /outside the simulation/],
    ['const p = await import("phaser");', /imports phaser/],
    ['import {\n  a,\n  b,\n} from "lodash";', /imports lodash/],
  ]) {
    const r = sim(`export const a = 1;\n${code}\n`);
    assert.equal(r.code, 1, code);
    assert.match(r.lines.join("\n"), message, code);
    assert.match(r.lines[0], /src\/sim\/world\.ts:[2-5] /, code);
  }
});

test("ordinary simulation code passes, also with those words in comments, texts and names", () => {
  const r = sim(`// Math.random and Date are not allowed here, window neither
/* setTimeout(
   Date.now() */
import type { Scene } from "phaser";
import { type Level } from "./level.ts";
import * as random from "./random.ts";
export { random };
const text = "Math.random" + 'window' + \`Date \${1 + 1} document\`;
type Box = { window: number; location?: string };
const box: Box = { window: 1 };
export const speed = Math.floor(box.window) + Math.sqrt(4) + Math.imul(2, 3) + Math.abs(-1);
export const place = level.location.x;
`);
  assert.deepEqual([r.code, r.lines.length], [0, 1], r.lines.join("\n"));
});

test("a line is excused with a reason only; a pure package can be named; tests are not read", () => {
  assert.equal(sim("const t = Date.now(); // sim-ok: seed of the first run, before step 1").code, 0);
  assert.equal(sim("const t = Date.now(); // sim-ok:").code, 1);
  assert.equal(sim('import { a } from "pure-grid";', { simImports: ["pure-grid"] }).code, 0);
  assert.equal(run(project({ "src/sim/a.ts": "export const a = 1;", "src/sim/a.test.ts": 'import { test } from "node:test";' })).code, 0);
});

test("no folder is a note, a wrong folder an error", () => {
  const none = run(project({ "src/main.ts": "" }));
  assert.equal(none.code, 0);
  assert.match(none.lines[0], /NOTHING CHECKED/);
  assert.match(run(project({ "src/main.ts": "" }, { sim: ["src/rules"] })).lines[0], /src\/rules: no code there/);
  assert.equal(run(project({}, { sim: "src/sim" })).code, 1);
  assert.equal(run(project({ "src/sim/a.ts": "" }, { simImports: "x" })).code, 1);
});

test("codeOnly keeps lines and nested templates, importsOf tells types from code", () => {
  const text = 'a(`x ${b({ c: "}" })} y`); // z\nd("it\\"s", 1);';
  assert.equal(codeOnly(text).split("\n").length, 2);
  assert.equal(codeOnly(text).replace(/\s+/g, ""), 'a(`${b({c:""})}`);d("",1);');
  assert.deepEqual(importsOf('import type { A } from "a";\nimport { type B, c } from "b";\nimport d from "d"; import "e";\nconst f = "g";').map((i) => [i.name, i.line]), [["b", 2], ["d", 3], ["e", 3]]);
});

test("game-check: no settings are a note, half-written ones an error", () => {
  const settings = (check) => loadSettings(project({}, { check }));
  assert.equal(loadSettings(project({})), null);
  assert.equal(loadSettings(project({}, { sim: ["src/sim"] })), null);
  for (const [check, message] of [
    [{}, /keys names at least one/],
    [[], /must be an object/],
    [{ keys: ["Space"], url: "https://example.com" }, /on this machine/],
    [{ keys: ["Space"], path: "//evil.example" }, /path starts/],
    [{ keys: ["Space"], path: ["/", "//evil.example"] }, /path starts/],
    [{ keys: ["Space"], path: [] }, /path starts/],
    [{ keys: ["Space"], browsers: ["safari"] }, /chromium, webkit, firefox/],
    [{ keys: ["Space"], downloadKb: 0 }, /positive/],
    [{ keys: ["Space"], downloadKb: { "/other": 5 } }, /one for each path/],
    [{ keys: ["Space"], budget: { drawCalls: 100 } }, /set replays/],
    [{ keys: ["Space"], replays: "r", budget: { drawcalls: 100 } }, /drawCalls, triangles, textureMb/],
    [{ keys: ["Space"], replays: "r", budget: { triangles: 0 } }, /positive numbers/],
    [{ keys: ["Space"], replays: "r", budget: {} }, /positive numbers/],
    [{ keys: ["Space"], limits: { frameMs: 5 } }, /set replays/],
    [{ keys: ["Space"], replays: "r", limits: { fps: 60 } }, /frameMs, memoryMb/],
    [{ keys: ["Space"], access: { remap: "#keys" } }, /access is/],
    [{ keys: ["Space"], access: { motion: ["/other"] } }, /access is/],
    [{ keys: ["Space"], access: {} }, /access is/],
    [{ keys: ["Space"], begins: "#a" }, /begins is unknown/],
    [{ keys: ["Space"], replays: "test/none" }, /no recording in/],
  ])
    assert.match(settings(check).error, message, JSON.stringify(check));
  const files = { "r/a.json": '{"hash":"1"}', "r/readme.md": "" };
  const good = loadSettings(project(files, { check: { keys: ["Space"], replays: "r" } }));
  assert.deepEqual([good.url, good.paths, good.browsers, good.recordings.map((r) => r.file)], ["http://127.0.0.1:4173", ["/"], ["chromium"], ["a.json"]]);
  const with3d = loadSettings(project(files, { check: { keys: ["Space"], path: ["/", "/?view=3d"], replays: "r", budget: { drawCalls: 100 }, downloadKb: { "/?view=3d": 1500 } } }));
  assert.deepEqual([with3d.budget, with3d.downloadKb], [{ drawCalls: 100 }, { "/?view=3d": 1500 }]);
  const played = { "r/a.json": '{"hash":"1","inputs":[[0,30],[1,20]]}' };
  const pictures = (at) => loadSettings(project(played, { check: { keys: ["Space"], replays: "r", pictures: { folder: "p", at } } }));
  assert.deepEqual(pictures(["a@50"]).pictures.at.map(({ name, step }) => [name, step]), [["a@50", 50]]);
  assert.match(pictures(["a@51"]).error, /ends after 50 steps/);
  assert.match(pictures(["b@5"]).error, /is not a recording/);
  assert.match(pictures(["../a@5"]).error, /is not a recording/);
  assert.match(pictures([]).error, /pictures is/);
  assert.match(loadSettings(project({ "r/a.json": "{}" }, { check: { keys: ["Space"], replays: "r" } })).error, /has no hash/);
  assert.match(loadSettings(project({ "r/a.json": "{" }, { check: { keys: ["Space"], replays: "r" } })).error, /not JSON/);
});

test("the speed has a tolerance of a fifth", () => {
  assert.deepEqual([[90, 1500], [75, 1500], [45, 1500], [180, 1500]].map(([steps, ms]) => speedOk(steps, ms, 60)), [true, true, false, false]);
});

test("a game that cannot keep up is told apart from one that counts pictures", () => {
  assert.equal(speedProblem(90, 1500, 60, 120), null);
  assert.match(speedProblem(180, 1500, 60, 120), /120 steps .* count time/);
  assert.match(speedProblem(45, 1500, 60, 30), /30 steps .* count time/);
  assert.match(speedProblem(44, 1500, 60, 120), /29 steps .* takes too long/);
  assert.match(speedProblem(60, 1500, 60, 30), /40 steps .* takes too long/);
  const late = speedProblem(39, 1500, 60, 120);
  assert.equal(notTried(late, 26, 60, 120), true, "the machine never showed a fast screen");
  assert.equal(notTried(late, 90, 60, 120), false, "it did, and the game was late");
  assert.equal(notTried(speedProblem(60, 1500, 60, 30), 26, 60, 30), false, "at 30 pictures a slow game fails");
  assert.equal(notTried(speedProblem(180, 1500, 60, 120), 40, 60, 120), false, "a step for each picture is never excused");
  assert.equal(notTried(null, 26, 60, 120), false);
});

test("a leak is what grows in every round, and more than the browser itself", () => {
  const rounds = (kb, more = () => ({})) => Array.from({ length: 8 }, (_, i) => ({ kb: 5000 + kb(i), graphics: 10, listeners: 5, elements: 9, wasm: 1536, ...more(i) }));
  assert.equal(leaks(rounds((i) => 25 * i)), null, "the browser's own growth");
  assert.equal(leaks(rounds((i) => (i > 3 ? 300 : 0))), null, "once is not a leak");
  assert.equal(leaks(rounds((i) => 90 * i)), "90 KB");
  assert.equal(leaks(rounds(() => 0, (i) => ({ listeners: i, graphics: 10 + 2 * i }))), "2 things on the graphics card and 1 event listeners");
  assert.match(leaks(rounds(() => 0, (i) => ({ wasm: 1536 + 256 * Math.floor(i / 2) }))), /WebAssembly/, "in large pieces");
  assert.equal(leaks(rounds(() => 0, (i) => ({ wasm: i > 3 ? 1920 : 1536 }))), null, "one piece more");
  assert.equal(leaks(rounds((i) => 90 * i).slice(0, 5)), null, "too few rounds to say");
  assert.deepEqual([median([9, 1, 2]), Number.isNaN(median([]))], [2, true]);
});
