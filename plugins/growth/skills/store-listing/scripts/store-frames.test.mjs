import { test } from "node:test";
import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { contrast, plan, png, TARGETS } from "./store-frames.mjs";

const root = mkdtempSync(join(tmpdir(), "iae-frames-"));
for (const l of ["en-US", "tr"]) {
  mkdirSync(join(root, "screens", l), { recursive: true });
  writeFileSync(join(root, "screens", l, "home.png"), "x");
}
const shot = { id: "1-home", screen: "screens/{locale}/home.png", caption: { "en-US": "Keep it", tr: "Koru" } };
const base = { background: "#0b5cad", text: "#ffffff", locales: ["en-US", "tr"], targets: ["iphone", "play-phone"], shots: [shot] };
const problems = (over) => plan({ ...base, ...over }, root).problems;

test("one picture per target, locale and shot, in the store's size", () => {
  const { jobs, problems: none } = plan(base, root);
  assert.deepEqual(none, []);
  assert.deepEqual(jobs.map((j) => [j.target, j.locale, j.width, j.height]), [["iphone", "en-US", 1206, 2622], ["iphone", "tr", 1206, 2622], ["play-phone", "en-US", 1080, 1920], ["play-phone", "tr", 1080, 1920]]);
  assert.ok(jobs[1].file.replaceAll("\\", "/").endsWith("store-screenshots/iphone/tr/1-home.png"));
  assert.ok(jobs[1].screen.replaceAll("\\", "/").endsWith("screens/tr/home.png"));
});

test("a missing caption or screen, weak colors, too many pictures and unknown targets are named", () => {
  assert.match(problems({ locales: ["en-US", "de"] }).join(), /no caption for de.*screens\/de\/home\.png does not exist/);
  assert.match(problems({ background: "#8ab4f8" }).join(), /needs 4\.5:1/);
  assert.match(problems({ background: "blue" }).join(), /color like/);
  assert.match(problems({ targets: ["android"] }).join(), /unknown target/);
  const many = Array.from({ length: 9 }, (_, i) => ({ ...shot, id: `s${i}` }));
  assert.deepEqual(problems({ shots: many }), ["play-phone takes 8 picture(s), there are 9"], "the App Store takes ten");
  assert.deepEqual(problems({ shots: many.map((s, i) => (i ? s : { ...s, targets: ["iphone"] })) }), [], "a shot can be for one store only");
  assert.match(problems({ shots: [shot, shot] }).join(), /its own id/);
  assert.match(problems({ locales: [], shots: [] }).join(), /locales is empty.*shots is empty/);
  assert.match(problems({ font: "x;} body{" }).join(), /font/);
});

test("sizes follow the stores' limits, and contrast is the WCAG one", () => {
  for (const [name, t] of Object.entries(TARGETS)) assert.ok(t.width >= 320 && t.height >= 320 && t.height <= 3840 && t.max <= 10, name);
  assert.equal(contrast("#ffffff", "#000000").toFixed(0), "21");
});

test("the header of a PNG tells size and alpha", () => {
  const head = Buffer.alloc(33);
  head.write("\x89PNG\r\n\x1a\n", 0, "latin1");
  head.writeUInt32BE(1206, 16);
  head.writeUInt32BE(2622, 20);
  head[25] = 2;
  assert.deepEqual(png(head), { width: 1206, height: 2622, alpha: false });
  head[25] = 6;
  assert.equal(png(head).alpha, true);
  assert.throws(() => png(Buffer.from("GIF89a")), /not a PNG/);
});
