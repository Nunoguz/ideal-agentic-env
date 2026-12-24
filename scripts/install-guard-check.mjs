#!/usr/bin/env node
// Proof of the install protection (shared/install-guard.mjs.tmpl) with the real package managers and the public registry:
// after --init, a release younger than the limit is refused, an install script nobody reviewed stops the install, and a
// reviewed project installs. npm also refuses a git address. Runs in fixtures.yml; locally it needs npm 11.17+, and pnpm and corepack for the other two.
//
//   node scripts/install-guard-check.mjs [npm,pnpm,yarn]
import { spawn, spawnSync } from "node:child_process";
import { cpSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";

const REPO = join(dirname(fileURLToPath(import.meta.url)), "..");
const FRESH = "typescript"; // publishes a development version nearly every day
const SCRIPTED = "esbuild@0.28.2"; // has a postinstall script and is older than the limit
const ENV = { ...process.env, COREPACK_ENABLE_DOWNLOAD_PROMPT: "0", CI: "" };
delete ENV.npm_config_min_release_age;

const run = (cwd, cmd, ...args) =>
  new Promise((done) => {
    const p = spawn(cmd, args, { cwd, env: ENV });
    let out = "";
    p.stdout.on("data", (d) => (out += d));
    p.stderr.on("data", (d) => (out += d));
    p.on("error", (e) => done({ status: -1, out: e.message }));
    p.on("close", (status) => done({ status, out }));
  });

function freshVersion() {
  const r = spawnSync("npm", ["view", FRESH, "time", "--json"], { encoding: "utf8", env: ENV });
  const [version, date] = Object.entries(JSON.parse(r.stdout)).filter(([v]) => /^\d/.test(v)).sort((a, b) => a[1].localeCompare(b[1])).at(-1);
  if (Date.now() - Date.parse(date) > 13 * 86_400_000) throw new Error(`${FRESH} has no version younger than 13 days; choose another package`);
  return `${FRESH}@${version}`;
}

const CASES = {
  npm: { lock: "package-lock.json", empty: '{"name":"t","version":"1.0.0","lockfileVersion":3,"packages":{"":{"name":"t","version":"1.0.0"}}}', add: (p) => ["npm", "install", p, "--no-audit", "--no-fund"], tooNew: /ETARGET/, blocked: /ESTRICTALLOWSCRIPTS/, review: { allowScripts: { [SCRIPTED]: true } }, clean: ["npm", "ci", "--no-audit", "--no-fund"], git: "github:vercel/ms#2.1.3", gitRefused: /Refusing to fetch|have been disabled/ },
  pnpm: { lock: "pnpm-lock.yaml", empty: "lockfileVersion: '9.0'\n", add: (p) => ["pnpm", "add", p], tooNew: /NO_MATURE_MATCHING_VERSION/, blocked: /ERR_PNPM_IGNORED_BUILDS/, reviewFile: ["pnpm-workspace.yaml", "allowBuilds:\n  esbuild: true\n"], clean: ["pnpm", "install", "--frozen-lockfile"] },
  // Yarn skips an unreviewed build script and goes on, which is its own way of blocking it.
  yarn: { lock: "yarn.lock", empty: "", extra: { packageManager: "yarn@4.12.0" }, add: (p) => ["corepack", "yarn", "add", p], tooNew: /YN0082/, blocked: /YN0004.*esbuild|esbuild.*build scripts have been disabled/, skips: true, review: { dependenciesMeta: { esbuild: { built: true } } }, clean: ["corepack", "yarn", "install", "--immutable"] },
};

async function prove(name, fresh) {
  const c = CASES[name];
  const base = mkdtempSync(join(tmpdir(), `iae-install-${name}-`));
  const make = (sub) => {
    const dir = join(base, sub);
    mkdirSync(join(dir, ".claude"), { recursive: true });
    mkdirSync(join(dir, ".github/scripts"), { recursive: true });
    cpSync(join(REPO, "shared/install-guard.mjs.tmpl"), join(dir, ".github/scripts/install-guard.mjs"));
    writeFileSync(join(dir, ".claude/ideal-agentic-env.json"), "{}\n");
    writeFileSync(join(dir, "package.json"), JSON.stringify({ name: "t", version: "1.0.0", ...c.extra }));
    writeFileSync(join(dir, c.lock), c.empty);
    const init = spawnSync(process.execPath, [".github/scripts/install-guard.mjs", "--init"], { cwd: dir, encoding: "utf8", env: ENV });
    if (init.status !== 0) throw new Error(`${name}: --init failed\n${init.stdout}${init.stderr}`);
    return dir;
  };
  const expect = (what, ok, r) => {
    if (!ok) throw new Error(`${name}: ${what}\n(exit ${r.status}) ${r.out.slice(-1500)}`);
    console.log(`ok   ${name}: ${what}`);
  };
  try {
    const [young, scripted] = await Promise.all([
      (async () => run(make("young"), ...c.add(fresh)))(),
      (async () => {
        const dir = make("scripted");
        return { dir, ...(await run(dir, ...c.add(SCRIPTED))) };
      })(),
    ]);
    expect(`${fresh} is refused as too new`, young.status !== 0 && c.tooNew.test(young.out), young);
    expect(`the install script of ${SCRIPTED} does not run unreviewed`, c.blocked.test(scripted.out) && (c.skips || scripted.status !== 0), scripted);
    const { dir } = scripted;
    const pkgFile = join(dir, "package.json");
    if (c.review) writeFileSync(pkgFile, JSON.stringify({ ...JSON.parse(readFileSync(pkgFile, "utf8")), ...c.review }));
    if (c.reviewFile) {
      const f = join(dir, c.reviewFile[0]);
      // pnpm itself writes an undecided entry for the package; the review replaces it.
      writeFileSync(f, readFileSync(f, "utf8").replace(/^allowBuilds:\n(?:[ \t]+.*\n?)*/m, "") + c.reviewFile[1]);
    }
    const added = await run(dir, ...c.add(SCRIPTED));
    expect("it installs after the review", added.status === 0, added);
    rmSync(join(dir, "node_modules"), { recursive: true, force: true });
    const clean = await run(dir, ...c.clean);
    expect(`the locked install passes (${c.clean.join(" ")})`, clean.status === 0, clean);
    const guard = await run(dir, process.execPath, ".github/scripts/install-guard.mjs");
    if (c.git) {
      const git = await run(dir, ...c.add(c.git));
      expect("a package from a git address is refused", git.status !== 0 && c.gitRefused.test(git.out), git);
    }
    expect("the check passes", guard.status === 0 && /are guarded/.test(guard.out), guard);
  } finally {
    rmSync(base, { recursive: true, force: true });
  }
}

const names = (process.argv[2] ?? Object.keys(CASES).join(",")).split(",");
const fresh = freshVersion();
const results = await Promise.allSettled(names.map((n) => prove(n, fresh)));
for (const r of results) if (r.status === "rejected") console.error(`FAIL ${r.reason.message}`);
process.exitCode = results.some((r) => r.status === "rejected") ? 1 : 0;
