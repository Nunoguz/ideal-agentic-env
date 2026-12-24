// The store-reviews script growth:setup installs for apps, rendered as setup renders it. All reviews are invented.
import { test } from "node:test";
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { pathToFileURL } from "node:url";
import { loadPlugin, PLUGIN_ROOT } from "./setup.mjs";
import { buildStackPlan } from "./stack-lib.mjs";

const { plugin, contract } = loadPlugin();
const folder = () => mkdtempSync(join(tmpdir(), "iae-reviews-"));
const put = (root, rel, content) => (mkdirSync(dirname(join(root, rel)), { recursive: true }), writeFileSync(join(root, rel), content));
const app = folder();
put(app, "package.json", JSON.stringify({ dependencies: { expo: "56.0.0", "react-native": "0.85.0" } }));
const script = join(folder(), "store-reviews.mjs");
writeFileSync(script, buildStackPlan(PLUGIN_ROOT, plugin, contract, app).actions.find((a) => a.rel === ".github/scripts/store-reviews.mjs").content);
const sr = await import(pathToFileURL(script).href);

const HEAD = "Package Name,App Version Code,App Version Name,Reviewer Language,Device,Review Submit Date and Time,Review Submit Millis Since Epoch,Star Rating,Review Title,Review Text,Developer Reply Text,Review Link";
const play = (version, language, date, stars, text, reply = "") => `com.example.app,1,${version},${language},pixel,${date}T10:00:00Z,0,${stars},,"${text}",${reply},https://play.google.com/x`;
const CSV = [HEAD, play("2.1.0", "tr", "2026-12-10", 1, "Güncellemeden sonra uygulama çöküyor, bana ada@example.com yazın"), play("2.1.0", "en", "2026-12-11", 2, "Crashes at start, call me +90 555 111 22 33", "Sorry"), play("2.0.0", "en", "2026-11-02", 5, "Love it, \"\"great\"\" app"), play("2.0.0", "en", "2026-11-03", 3, "meh")].join("\n");
const APPLE = { data: [{ type: "customerReviews", attributes: { rating: 1, title: "Refund", body: "I was charged twice, see https://x.example/me @adalove", reviewerNickname: "Ada L.", createdDate: "2026-12-12T08:00:00-08:00", territory: "TUR" }, relationships: { response: { data: null } } }] };

test("reads Google's UTF-16 export and Apple's API answer into one report without texts or names", () => {
  const root = folder();
  put(root, "exports/reviews_com.example.app_202612.csv", Buffer.concat([Buffer.from([0xff, 0xfe]), Buffer.from(CSV, "utf16le")]));
  put(root, "exports/apple.json", JSON.stringify(APPLE));
  put(root, "exports/other.csv", "a,b\n1,2\n");
  const r = sr.run(["exports", "--date", "2026-12-24"], root);
  assert.equal(r.code, 0, r.lines.join("\n"));
  assert.match(r.lines[0], /other\.csv holds no reviews/);
  const md = readFileSync(join(root, "docs/growth/reviews-2026-12-24.md"), "utf8");
  assert.match(md, /5 reviews, 2\.4 on average/);
  assert.match(md, /\| 2\.1\.0 \| 2 \| 1\.5 \| 2 \|\n\| 2\.0\.0 \| 2 \| 4\.0 \| 1 \|/);
  assert.match(md, /\| crashes or does not open \| 2 \| 2\.1\.0 \| 2026-12-11 \|/);
  assert.match(md, /\| payment or price \| 1 \|/);
  assert.match(md, /## By store/);
  for (const secret of ["ada", "Ada", "555", "çöküyor", "charged"]) assert.ok(!md.includes(secret), secret);
});

test("--texts masks addresses, numbers, links and handles, and refuses a file that git would take", () => {
  const root = folder();
  put(root, "r.csv", CSV);
  put(root, "a.json", JSON.stringify(APPLE));
  spawnSync("git", ["init", "-q"], { cwd: root });
  assert.match(sr.run(["r.csv", "--texts", "low.json"], root).lines[0], /not ignored by git/);
  assert.ok(!existsSync(join(root, "low.json")));
  put(root, ".gitignore", "exports/\n");
  assert.equal(sr.run(["r.csv", "a.json", "--texts", "exports/low.json"], root).code, 0);
  const text = readFileSync(join(root, "exports/low.json"), "utf8");
  assert.equal(JSON.parse(text).length, 4);
  assert.doesNotMatch(text, /ada@|555|x\.example|adalove|Ada L/);
  assert.match(text, /\[email\][\s\S]*\[number\][\s\S]*\[link\] \[handle\]/);
});

test("topics in English and Turkish", () => {
  assert.deepEqual(sr.topicsOf("Uygulama açılmıyor, şifre istiyor"), ["crashes or does not open", "sign-in or account"]);
  assert.deepEqual(sr.topicsOf("Too many ads and it drains my battery"), ["advertising", "slow or uses battery"]);
  assert.deepEqual(sr.topicsOf("Reklamlar çok, iade istiyorum"), ["payment or price", "advertising"]);
  assert.deepEqual(sr.topicsOf("nice"), []);
});

test("since, duplicates between monthly exports, answers, and wrong use", () => {
  const root = folder();
  put(root, "a.csv", CSV);
  put(root, "b.csv", CSV);
  const json = (...args) => JSON.parse(sr.run([...args, "--json"], root).lines.at(-1));
  assert.equal(json("a.csv", "b.csv").total, 4);
  assert.equal(json("a.csv").low.unanswered, 2);
  assert.equal(json("a.csv", "--since", "2026-12-01").total, 2);
  assert.equal(json("a.csv", "--low", "1").low.count, 1);
  put(root, "empty.csv", `${HEAD}\n`);
  for (const bad of [[], ["a.csv", "--low", "9"], ["a.csv", "--since", "soon"], ["a.csv", "--x"], ["empty.csv"]]) assert.equal(sr.run(bad, root).code, 2, bad.join(" "));
  assert.throws(() => sr.run(["none.csv"], root), /does not exist/);
});
