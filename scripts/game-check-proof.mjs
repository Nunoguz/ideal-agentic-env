#!/usr/bin/env node
// Proves that game-check (plugin game) notices what it is for: the example game with one planted mistake at a time must fail
// for that mistake and nothing else. fixture-run.mjs calls it in the installed copy of fixtures/game-web.
//
//   node scripts/game-check-proof.mjs [folder of the installed fixture]
import { spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, symlinkSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const source = resolve(process.argv[2] ?? ".");
const check = join(REPO, "plugins/game/skills/setup/templates/.github/scripts/game-check.mjs.tmpl");

/** name, file, what is replaced, by what, the checks that must fail (and no others), what the message says, the page, a check that also fails when the machine is fast enough to show it */
const PLANTED = [
  ["one step per picture", "src/game/session.ts", "clock.advance(ms)", "clock.advance(1000 / STEPS_PER_SECOND)", ["speed at 30 pictures"], /count time/, "/", "speed at 120 pictures"],
  ["the drawing changes the world", "src/scenes/play.ts", "const { before, world } = session;", "const { before, world } = session; (world as World).vx *= 0.999;", ["replay"], /outside step/],
  ["a rule changed, the recording did not", "src/sim/world.ts", "const GRAVITY = 0.28;", "const GRAVITY = 0.29;", ["recordings"], /ends with/],
  ["keys stay held after blur", "src/game/input.ts", 'addEventListener("blur", release);', "", ["input"], /lost the focus/],
  ["a key reaches nothing", "src/games/hill.ts", "Space: Input.jump", "Enter: Input.jump", ["input"], /Space does not reach/],
  ["time passes in a hidden tab", "src/game/shell.ts", "session.pause(true);", "", ["pause"], /while the tab was hidden/],
  ["a damaged save stops the game", "src/main.ts", "const loaded = save.load();", 'const loaded = save.load(); JSON.parse(localStorage.getItem("moss-lantern") ?? "{}");', ["save"], /./],
  ["the page scrolls on a phone", "src/style.css", "height: 100dvh;", "min-height: 104dvh;", ["phone 390x844", "phone 844x390"], /scrolls/],
  ["nothing is drawn", "src/scenes/play.ts", "    this.drawMoving(world, ball);", "    void ball; this.children.removeAll();", ["start"], /one colour/],
  ["picking forgets the height of the tiles", "src/game/picture.ts", "const found = pick(px, py, heightAt, top);", "const found = pick(px, py, (x, y) => heightAt(x, y) && 0, 0);", ["tap 390x844", "tap 844x390"], /the game took it for/, "/?view=iso"],
  ["picking uses the canvas's own pixels", "src/games/courtyard.ts", "picture.tileAt(canvas.getBoundingClientRect(), e.clientX, e.clientY)", "picture.tileAt({ left: 0, top: 0, width: canvas.width, height: canvas.height }, e.offsetX, e.offsetY)", ["tap 390x844", "tap 844x390"], /the game took it for/, "/?view=iso"],
  ["far trees keep all their triangles", "src/game/crowd.ts", "distanceTo(eye) < distance", "distanceTo(eye) < Infinity", ["budget"], /triangles, over/, "/?view=ruin"],
  ["a shadow map that is far too sharp", "src/scenes/ruin-3d.ts", "mapSize.set(2048, 2048)", "mapSize.set(4096, 4096)", ["budget"], /textureMb, over/, "/?view=ruin"],
];
const { run } = await import(pathToFileURL(copyCheck()).href);
function copyCheck() {
  const dir = mkdtempSync(join(tmpdir(), "iae-game-check-"));
  cpSync(check, join(dir, "game-check.mjs"));
  return join(dir, "game-check.mjs");
}

async function plant([name, file, from, to, expected, message, path = "/", also], i) {
  const dir = mkdtempSync(join(tmpdir(), "iae-game-"));
  try {
    for (const f of ["src", "test", "public", "index.html", "package.json", "tsconfig.json", "vite.config.ts"]) cpSync(join(source, f), join(dir, f), { recursive: true });
    symlinkSync(join(source, "node_modules"), join(dir, "node_modules"), "dir");
    const text = readFileSync(join(dir, file), "utf8");
    if (text.split(from).length !== 2) return `${name}: "${from}" is not once in ${file}`;
    writeFileSync(join(dir, file), text.replace(from, () => to));
    const built = spawnSync(process.execPath, ["node_modules/vite/bin/vite.js", "build", "--logLevel", "error"], { cwd: dir, encoding: "utf8" });
    if (built.status !== 0) return `${name}: the build failed\n${built.stderr}`;
    const port = 4340 + i;
    const settings = { start: `"${process.execPath}" node_modules/vite/bin/vite.js preview --host 127.0.0.1 --port ${port} --strictPort`, url: `http://127.0.0.1:${port}`, path, begin: "#start", keys: ["ArrowRight", path === "/" ? "Space" : "ArrowUp"], replays: "test/replays", saveKey: "moss-lantern", ...(path === "/?view=ruin" ? { budget: { drawCalls: 30, triangles: 40000, textureMb: 20 } } : {}) };
    mkdirSync(join(dir, ".claude"));
    writeFileSync(join(dir, ".claude/ideal-agentic-env.json"), JSON.stringify({ game: { check: settings } }));
    const r = await run(dir);
    const failed = (r.results ?? []).filter((x) => x.problem);
    const names = failed.map((x) => x.name).filter((n) => n !== also).sort();
    const silent = also && r.results?.some((x) => x.name === also && !x.problem && !x.note); // it passed and did not say that it could not tell
    const ok = r.results && !silent && JSON.stringify(names) === JSON.stringify([...expected].sort()) && failed.every((x) => x.name === also || message.test(x.problem));
    console.log(`${ok ? "ok  " : "FAIL"} ${name}: ${failed.map((x) => `${x.name} (${x.problem})`).join("; ") || r.lines.join(" ")}`);
    return ok ? null : `${name}: expected ${expected.join(", ")}`;
  } finally {
    rmSync(dir, { recursive: true, force: true });
  }
}

const problems = [];
// Three at a time: the speeds are measured against the clock. The other pages alone and afterwards: a CI runner draws them without
// a graphics card, and with two other games beside it the game falls behind and fails for its speed.
const work = async (queue) => {
  while (queue.length) {
    const problem = await plant(...queue.shift());
    if (problem) problems.push(problem);
  }
};
const all = PLANTED.map((p, i) => [p, i]);
const light = all.filter(([p]) => !p[6] || p[6] === "/");
const alone = all.filter((x) => !light.includes(x));
await Promise.all([0, 1, 2].map(() => work(light)));
await work(alone);
if (problems.length) console.error(`\n${problems.join("\n")}`);
process.exit(problems.length ? 1 : 0);
