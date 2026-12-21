// The AI pass without a model (U4): PNG and crops, the jobs and their prompts, the output contract, caps and balance,
// the merge with rule findings, and the CLI from prepare to merge with recorded answers. The canvas crop in a real
// browser is checked by browser-fixtures.mjs.
import { test } from "node:test";
import assert from "node:assert/strict";
import { existsSync, mkdtempSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { dirname, join } from "node:path";
import { load } from "./engine.mjs";

const { decodePng, encodePng, pngSize, cropRgba } = await load("core/png.mjs");
const { cropRect, sections, toImage, toPage, verifyCrop, nodeCropper, cropChecked } = await load("core/crop.mjs");
const review = await load("core/review.mjs");
const { runAudit } = await load("core/run.mjs");
const { resolveConfig } = await load("core/config.mjs");
const { baselineOf, buildFindings, gateFailures } = await load("core/findings.mjs");
const { main } = await load("cli.mjs");

/** A test image whose every pixel is different, so a crop at the wrong offset cannot match. */
function pattern(w, h) {
  const data = Buffer.alloc(w * h * 4);
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) data.set([(x * 53) % 256, (y * 37) % 256, (x * 7 + y * 11) % 256, 255], (y * w + x) * 4);
  return { w, h, data };
}

test("png: encode and decode round trip; size from the header; RGB and grey decode to RGBA", () => {
  const img = pattern(37, 23);
  const png = encodePng(img);
  assert.deepEqual(pngSize(png), { w: 37, h: 23 });
  const back = decodePng(png);
  assert.equal(back.w, 37);
  assert.ok(back.data.equals(img.data));
  assert.throws(() => decodePng(Buffer.from("not a png at all, really not")), /not a PNG/);
});

test("crop: rect padding and clamping, page and image coordinates, sections of a long page", () => {
  assert.deepEqual(cropRect({ x: 10, y: 10, w: 20, h: 20 }, { w: 100, h: 100 }, 5), { x: 5, y: 5, w: 30, h: 30 });
  assert.deepEqual(cropRect({ x: 90, y: -5, w: 30, h: 20 }, { w: 100, h: 100 }), { x: 90, y: 0, w: 10, h: 15 });
  assert.equal(cropRect({ x: 200, y: 0, w: 10, h: 10 }, { w: 100, h: 100 }), null);
  assert.equal(cropRect({ x: 0, y: 0, w: 0, h: 10 }, { w: 100, h: 100 }), null);
  const page = { x: 20, y: 320, w: 120, h: 20 };
  const img = toImage(page, 2, { x: 0, y: 300 });
  assert.deepEqual(img, { x: 40, y: 40, w: 240, h: 40 });
  assert.deepEqual(toPage(img, 2, { x: 0, y: 300 }), page);
  const s = sections({ w: 800, h: 1400 }, 300, 2);
  assert.deepEqual(s.map((x) => [x.rect.y, x.rect.h, x.offset.y]), [[0, 600, 0], [600, 600, 300], [1200, 200, 600]]);
  assert.equal(sections({ w: 100, h: 100000 }, 100, 1, 6).length, 6);
});

test("crop check: a true crop passes; a crop at the wrong offset or size is rejected (plan §4.9)", async () => {
  const src = encodePng(pattern(200, 300));
  const rect = { x: 30, y: 120, w: 50, h: 40 };
  const [good] = await nodeCropper().crop(src, [rect]);
  assert.deepEqual(verifyCrop(src, good, rect), { ok: true, reason: "" });
  const shifted = encodePng(cropRgba(decodePng(src), { ...rect, y: rect.y + 1 }));
  assert.equal(verifyCrop(src, shifted, rect).ok, false);
  assert.match(verifyCrop(src, good, { ...rect, w: 51 }).reason, /expected 51×40/);
  const offByOne = { kind: "broken", crop: async (s, rects) => rects.map((r) => encodePng(cropRgba(decodePng(s), { ...r, x: r.x + 2 }))) };
  const problems = [];
  assert.deepEqual(await cropChecked(offByOne, src, [rect], problems, "x"), []);
  assert.match(problems[0], /rejected \(pixel/);
});

// ---------- a recorded audit with screenshots ----------

const VIEW = { w: 400, h: 300, dpr: 2 };
const SNAP = {
  viewport: VIEW,
  scroll: { pageHeight: 700, scrollWidth: 400, overflowX: false },
  nodes: [
    { path: "body", id: 0, parent: -1, tag: "body", bounds: { x: 0, y: 0, w: 400, h: 700 } },
    { path: "role=heading[name=\"Orders\"]", id: 1, parent: 0, role: "heading", text: "Orders", bounds: { x: 20, y: 60, w: 200, h: 30 } },
    { path: "[data-testid=\"price-note\"]", id: 2, parent: 0, text: "Prices include VAT and shipping to every city", bounds: { x: 20, y: 20, w: 120, h: 20 }, metrics: { scrollW: 120, clientW: 120, scrollH: 60, clientH: 20 } },
    { path: "[data-testid=\"customer\"]", id: 3, parent: 0, text: "•••• •••••", masked: true, bounds: { x: 20, y: 120, w: 160, h: 20 } },
    { path: "[data-testid=\"footer-cta\"]", id: 4, parent: 0, role: "button", interactive: true, name: "Load more", text: "Load more", bounds: { x: 20, y: 500, w: 120, h: 44 } },
  ],
};

function recordedDriver(root) {
  let screen = null;
  let combo = null;
  return {
    async open(_t, c) {
      combo = c;
    },
    async navigate(s) {
      screen = s;
    },
    async settle() {},
    async applyState() {},
    async snapshot() {
      const base = `ui-audit/out/shots/${screen.key}--${combo.id}`;
      mkdirSync(join(root, "ui-audit/out/shots"), { recursive: true });
      writeFileSync(join(root, `${base}-full.png`), encodePng(pattern(800, 1400)));
      writeFileSync(join(root, `${base}-first.png`), encodePng(cropRgba(pattern(800, 1400), { x: 0, y: 0, w: 800, h: 600 })));
      return { ...structuredClone(SNAP), screenshot: { full: `${base}-full.png`, firstScreen: `${base}-first.png` } };
    },
    async runA11yEngine() {
      return [];
    },
    async close() {},
  };
}

const project = () => mkdtempSync(join(tmpdir(), "iae-ui-audit-review-"));
async function audited(extra = {}) {
  const root = project();
  const raw = { targets: { web: { baseUrl: "http://localhost:3000" } }, matrix: { web: [{ size: "400x300", theme: ["light"] }] }, screens: [{ key: "orders", route: "/orders" }, { key: "account", route: "/account" }], output: { report: { type: null, locale: "tr-TR" } }, ...extra };
  mkdirSync(join(root, "ui-audit"), { recursive: true });
  writeFileSync(join(root, "ui-audit/config.json"), JSON.stringify(raw, null, 2));
  const { config, missing } = resolveConfig(raw, {});
  const { results } = await runAudit({ root, config, missing, driver: recordedDriver(root), now: "2026-01-15", generatedAt: "2026-01-15T10:00:00.000Z" });
  return { root, config, results };
}

test("screen summary: name, primary element and visible text; masked text never goes in", async () => {
  const { normalizeSnapshot } = await load("core/snapshot.mjs");
  const snap = normalizeSnapshot({ ...structuredClone(SNAP), screen: "orders", combo: { id: "web-400x300-light", theme: "light", platform: "web" }, primary: { selector: "#x", found: false } });
  const s = review.screenSummary(snap, { key: "orders", primary: "#x" });
  assert.equal(s.screen, "orders");
  assert.deepEqual(s.primary, { selector: "#x", found: false });
  assert.deepEqual(s.visibleText, ["# Orders", "Prices include VAT and shipping to every city", "Load more (below the first screen)"]);
});

test("prepare: one job per screen × combination × eye, the page sections cut and checked, prompts with the contract", async () => {
  const { root, config, results } = await audited();
  const m = await review.prepareReview({ root, config, results, cropper: nodeCropper(), generatedAt: "g" });
  assert.equal(m.jobs.length, 4);
  assert.deepEqual(m.eyes, ["bugs", "design"]);
  assert.equal(m.locale, "tr-TR");
  const job = m.jobs.find((j) => j.screen === "orders" && j.eye === "bugs");
  assert.deepEqual(job.images.map((i) => [i.name, i.size.h, i.offset.y]), [["first", 600, 0], ["full-2", 600, 300], ["full-3", 200, 600]]);
  for (const i of job.images.slice(1)) assert.deepEqual(decodePng(readFileSync(join(root, i.path))).data, cropRgba(pattern(800, 1400), { x: 0, y: i.offset.y * 2, w: 800, h: i.size.h }).data);
  const prompt = readFileSync(join(root, job.prompt), "utf8");
  assert.match(prompt, /Write every title, observation and recommendation in tr-TR/);
  assert.match(prompt, /A finding without a box\s+is dropped/);
  assert.match(prompt, /Give no design advice/);
  assert.match(prompt, /"evidence"/);
  assert.match(prompt, /Orders/);
  assert.match(prompt, /Load more \(below the first screen\)/);
  assert.doesNotMatch(prompt, /•/, "masked text stays out of the prompt");
  assert.doesNotMatch(prompt, /text-spill|Text overflows|price-note/, "no rule result goes to the model");
  assert.ok(existsSync(join(root, "ui-audit/out/review/base-results.json")));
});

test("prepare: gate-like runs use the bug eye only; --eyes narrows; the design agent is recorded", async () => {
  const { root, config, results } = await audited();
  assert.deepEqual((await review.prepareReview({ root, config, results, cropper: nodeCropper(), gateLike: true })).eyes, ["bugs"]);
  const m = await review.prepareReview({ root, config, results, cropper: nodeCropper(), eyes: ["design"], designAgent: "design:design-critic" });
  assert.deepEqual([...new Set(m.jobs.map((j) => j.agent))], ["design:design-critic"]);
  assert.throws(() => review.eyesFor(config, { eyes: ["taste"] }), /unknown eye/);
  assert.throws(() => review.eyesFor({ ...config, ai: { enabled: false } }), /AI review is off/);
});

test("prepare: screens in safety.aiExcludeScreens are never sent", async () => {
  const { root, config, results } = await audited({ safety: { aiExcludeScreens: ["account"] } });
  const m = await review.prepareReview({ root, config, results, cropper: nodeCropper() });
  assert.deepEqual(m.excluded, ["account"]);
  assert.ok(m.jobs.every((j) => j.screen === "orders"));
  assert.doesNotMatch(JSON.stringify(m), /account--/);
  const only = await audited({ safety: { aiExcludeScreens: ["account", "orders"] } });
  await assert.rejects(review.prepareReview({ ...only, cropper: nodeCropper() }), /every screen is in safety.aiExcludeScreens/);
});

test("prepare --changed: screens that look the same as their baseline image are left out (Q5)", async () => {
  const { baselineImageName } = await load("core/visual.mjs");
  const { root, config, results } = await audited();
  // The first run's screenshots become the baseline images; "account" has none, so it is always reviewed.
  mkdirSync(join(root, "ui-audit/baseline-images"), { recursive: true });
  const combo = "web-400x300-light";
  writeFileSync(join(root, "ui-audit/baseline-images", baselineImageName("orders", combo)), readFileSync(join(root, `ui-audit/out/shots/orders--${combo}-full.png`)));
  const { results: again } = await runAudit({ root, config, missing: [], driver: recordedDriver(root), now: "2026-01-16", generatedAt: "2026-01-16T10:00:00.000Z" });
  const all = await review.prepareReview({ root, config, results: again, cropper: nodeCropper() });
  assert.equal(all.jobs.length, 4, "without --changed every screen is reviewed");
  assert.equal(all.unchanged, undefined);
  const m = await review.prepareReview({ root, config, results: again, cropper: nodeCropper(), changed: true });
  assert.deepEqual(m.unchanged, [`orders ${combo}`]);
  assert.ok(m.jobs.length === 2 && m.jobs.every((j) => j.screen === "account"));
  writeFileSync(join(root, "ui-audit/baseline-images", baselineImageName("account", combo)), readFileSync(join(root, `ui-audit/out/shots/account--${combo}-full.png`)));
  const { results: third } = await runAudit({ root, config, missing: [], driver: recordedDriver(root), now: "2026-01-17", generatedAt: "2026-01-17T10:00:00.000Z" });
  await assert.rejects(review.prepareReview({ root, config, results: third, cropper: nodeCropper(), changed: true }), /every screen looks the same as its baseline image/);
});

test("cap: screens × combinations × eyes over ai.maxScreenCombos stops with exit 4 until --allow covers it", async () => {
  const { root, config, results } = await audited({ ai: { maxScreenCombos: 3 } });
  await assert.rejects(review.prepareReview({ root, config, results, cropper: nodeCropper() }), (e) => e instanceof review.CapError && e.count === 4 && e.cap === 3);
  await assert.rejects(review.prepareReview({ root, config, results, cropper: nodeCropper(), allow: 3 }), review.CapError);
  assert.equal((await review.prepareReview({ root, config, results, cropper: nodeCropper(), allow: 4 })).jobs.length, 4);
  const lines = [];
  assert.equal(await main(["review", "prepare", "--root", root], { out: (l) => lines.push(l), err: (l) => lines.push(l), cropper: nodeCropper() }), review.EXIT_CAP);
  assert.match(lines.join("\n"), /over the cap of 3.*--allow 4/);
});

const JOB = { id: "j", eye: "bugs", screen: "orders", combo: "web-400x300-light", images: [{ name: "first", path: "a.png", offset: { x: 0, y: 0 }, dpr: 2, size: { w: 800, h: 600 } }] };
const finding = (o = {}) => ({ class: "bug", category: "overflow", severity: "high", title: "Price note spills", observation: "The note runs out of its box.", recommendation: "Let it wrap.", evidence: { image: "first", box: { x: 40, y: 40, w: 240, h: 40 } }, confidence: 0.9, ...o });

test("contract: findings without an evidence box, with an unknown image, out of the image or of the other eye are dropped", () => {
  const raw = {
    screen: "orders",
    combo: "web-400x300-light",
    findings: [
      finding(),
      finding({ evidence: { image: "first" } }),
      finding({ evidence: { image: "full-9", box: { x: 0, y: 0, w: 5, h: 5 } } }),
      finding({ evidence: { image: "first", box: { x: 900, y: 0, w: 5, h: 5 } } }),
      finding({ category: "hierarchy" }),
      finding({ severity: "critical" }),
      finding({ confidence: 2 }),
      finding({ class: "visual", category: "contrast" }),
    ],
  };
  const { findings, dropped } = review.checkAnswer(raw, JOB);
  assert.deepEqual(findings.map((f) => [f.category, f.class]), [["overflow", "bug"], ["contrast", "a11y"]], "the category fixes the class");
  assert.equal(dropped.length, 6);
  assert.match(dropped[0].reason, /box is required/);
  assert.match(dropped[1].reason, /not one of this job's images/);
  assert.match(dropped[2].reason, /outside its image/);
  assert.match(dropped[3].reason, /not one of the bugs eye's/);
  assert.match(dropped[5].reason, /at most 1/);
  assert.match(review.checkAnswer({ ...raw, screen: "cart" }, JOB).dropped[0].reason, /not orders/);
  assert.match(review.checkAnswer({ findings: [] }, JOB).dropped[0].reason, /screen is required/);
});

test("answers: a bare object, one in a fence and one wrapped in prose all parse", () => {
  assert.deepEqual(review.parseAnswer('{"a":1}'), { a: 1 });
  assert.deepEqual(review.parseAnswer('Here:\n```json\n{"a":2}\n```'), { a: 2 });
  assert.deepEqual(review.parseAnswer('Sure. {"a":3} Done.'), { a: 3 });
  assert.throws(() => review.parseAnswer("no json"), /no JSON/);
});

test("balance: the cap per screen takes turns across categories, most severe first", () => {
  const f = (category, severity, confidence, title) => ({ category, severity, confidence, title });
  const all = [f("overflow", "high", 0.9, "a"), f("overflow", "high", 0.8, "b"), f("overflow", "medium", 0.9, "c"), f("overlap", "low", 0.9, "d"), f("contrast", "medium", 0.5, "e")];
  const { kept, over } = review.balance(all, 3);
  assert.deepEqual(kept.map((x) => x.title), ["a", "e", "d"]);
  assert.deepEqual(over.map((x) => x.title).sort(), ["b", "c"]);
});

/** Write a job's answer as a subagent's reply would be stored by the review skill. */
const answer = (root, job, findings) => {
  mkdirSync(dirname(join(root, job.answer)), { recursive: true });
  writeFileSync(join(root, job.answer), `\`\`\`json\n${JSON.stringify({ screen: job.screen, combo: job.combo, findings })}\n\`\`\``);
};

test("collect and merge: an AI box on a rule finding merges into rule+ai; others stay unverified; ids, fingerprints and the baseline of rule findings do not move", async () => {
  const { root, config, results } = await audited();
  const ruleOnly = structuredClone(results);
  const m = await review.prepareReview({ root, config, results, cropper: nodeCropper() });
  const job = (screen, eye) => m.jobs.find((j) => j.screen === screen && j.eye === eye);
  // The price note at page (20,20) 120×20 is a text-spill rule finding; in the first image (dpr 2) it is (40,40) 240×40.
  answer(root, job("orders", "bugs"), [finding(), finding({ category: "mobile", severity: "medium", title: "Footer button far down", evidence: { image: "full-2", box: { x: 40, y: 400, w: 240, h: 88 } }, confidence: 0.7 })]);
  answer(root, job("orders", "design"), [finding({ class: "visual", category: "hierarchy", severity: "high", title: "No focal point", evidence: { image: "first", box: { x: 40, y: 120, w: 400, h: 60 } }, confidence: 0.8 })]);
  answer(root, job("account", "bugs"), [finding({ category: "overlap", title: "Ghost overlap", evidence: { image: "first", box: { x: 600, y: 500, w: 100, h: 50 } } })]);
  const c = await review.collectReview({ root, config, cropper: nodeCropper(), model: "claude-opus-5-5" });
  assert.equal(c.candidates.length, 4);
  assert.deepEqual(c.missing, [job("account", "design").id]);
  const footer = c.candidates.find((x) => x.title === "Footer button far down");
  assert.deepEqual(footer.box, { x: 20, y: 500, w: 120, h: 44 }, "a box on a lower section maps back to the page");
  assert.equal(footer.path, '[data-testid="footer-cta"]', "the box's element anchors the fingerprint");
  for (const cand of c.candidates) {
    const crop = decodePng(readFileSync(join(root, cand.crop)));
    assert.ok(crop.w > 0 && crop.h > 0);
  }
  assert.deepEqual(c.verify, c.candidates.filter((x) => x.severity === "high").map((x) => x.id));
  const verifyMd = readFileSync(join(root, c.verifyPrompt), "utf8");
  assert.match(verifyMd, /scrollH/, "the verifier sees the measurements");
  // The verifier confirms the price note and the focal point, rejects the ghost overlap.
  const ghost = c.candidates.find((x) => x.title === "Ghost overlap").id;
  const focal = c.candidates.find((x) => x.title === "No focal point").id;
  const spill = c.candidates.find((x) => x.title === "Price note spills").id;
  writeFileSync(join(root, c.verifyAnswer), JSON.stringify({ verdicts: [{ id: spill, verdict: "confirmed", reason: "ok" }, { id: focal, verdict: "confirmed", reason: "ok" }, { id: ghost, verdict: "rejected", reason: "nothing overlaps there" }] }));
  const merged = review.mergeReviewFiles({ root, config, model: "claude-opus-5-5", now: "2026-01-15" });

  const spillOn = (list) => list.find((f) => f.rule === "text-spill" && f.screens.includes("orders"));
  const rule = spillOn(merged.findings);
  const before = spillOn(ruleOnly.findings);
  assert.equal(rule.source, "rule+ai");
  assert.equal(rule.fingerprint, before.fingerprint);
  assert.equal(rule.id, before.id);
  assert.ok(rule.confidence >= before.confidence);
  assert.equal(rule.ai[0].title, "Price note spills");
  const ai = merged.findings.filter((f) => f.source === "ai");
  assert.deepEqual(ai.map((f) => f.title).sort(), ["Footer button far down", "No focal point"]);
  for (const f of ai) {
    assert.equal(f.unverified, true);
    assert.equal(f.gate, "warning");
    assert.ok(f.confidence < 1);
    assert.ok(f.evidence[0].crop);
  }
  assert.equal(ai.find((f) => f.title === "No focal point").verifier, "confirmed");
  assert.ok(ai.find((f) => f.title === "No focal point").confidence > ai.find((f) => f.title === "Footer button far down").confidence);
  assert.equal(merged.ai.rejected[0].title, "Ghost overlap");
  assert.equal(merged.ai.model, "claude-opus-5-5");
  assert.deepEqual(merged.ai.agents, { bugs: "ui-audit:visual-reviewer", design: "ui-audit:visual-reviewer" });
  assert.deepEqual(merged.ai.verifier, { checked: 3, confirmed: 2, rejected: 1, unsure: 0, unanswered: 0, passRate: 0.67 });
  // Rule ids stay; AI ids continue after them.
  for (const f of ruleOnly.findings) assert.equal(merged.findings.find((x) => x.fingerprint === f.fingerprint).id, f.id);
  assert.equal(new Set(merged.findings.map((f) => f.id)).size, merged.findings.length);
  // The baseline and the gate are those of the rule findings alone.
  assert.deepEqual(baselineOf(merged.findings, "2026-01-15"), baselineOf(ruleOnly.findings, "2026-01-15"));
  assert.deepEqual(gateFailures(merged.findings).map((f) => f.fingerprint), gateFailures(ruleOnly.findings).map((f) => f.fingerprint));
  assert.deepEqual(merged.summary, ruleOnly.summary);
  const md = readFileSync(join(root, "ui-audit/out/findings.md"), "utf8");
  assert.match(md, /## AI review/);
  assert.match(md, /verifier: 2 of 3 high-severity confirmed/);
  // Merging again starts from the rule-only results: the same output.
  assert.deepEqual(review.mergeReviewFiles({ root, config, model: "claude-opus-5-5", now: "2026-01-15" }), merged);
});

test("merge refuses stale boxes after a new audit run", async () => {
  const { root, config, results } = await audited();
  const m = await review.prepareReview({ root, config, results, cropper: nodeCropper() });
  answer(root, m.jobs[0], [finding()]);
  await review.collectReview({ root, config, cropper: nodeCropper() });
  const { config: c2, missing } = resolveConfig(JSON.parse(readFileSync(join(root, "ui-audit/config.json"), "utf8")), {});
  await runAudit({ root, config: c2, missing, driver: recordedDriver(root), now: "2026-01-16", generatedAt: "2026-01-16T10:00:00.000Z" });
  assert.throws(() => review.mergeReviewFiles({ root, config }), /prepare the review again/);
});

test("AI findings: one defect in two combinations is one finding, and never part of the baseline", () => {
  const issue = (combo) => ({ rule: "ai/design/hierarchy", class: "visual", source: "ai", gate: "warning", severity: "medium", confidence: 0.4, platform: "web", screen: "home", combo, comboClass: "web:expanded", path: "main", signature: "main", bounds: { x: 0, y: 0, w: 10, h: 10 }, title: "t", observation: "o", recommendation: "r", evidence: { image: "x", box: null } });
  const f = buildFindings([issue("web-1440x900-light"), issue("web-1440x900-dark")], { now: "2026-01-15" });
  assert.equal(f.length, 1);
  assert.deepEqual(baselineOf(f, "2026-01-15").findings, []);
});

test("cli: prepare, collect and merge end to end with recorded answers", async () => {
  const { root } = await audited();
  const out = [];
  const io = { out: (l) => out.push(l), err: (l) => out.push(l), cropper: nodeCropper() };
  assert.equal(await main(["review", "prepare", "--root", root, "--eyes", "bugs", "--screens", "orders"], io), 0);
  assert.match(out.join("\n"), /1 job\(s\) \(bugs\)/);
  const m = JSON.parse(readFileSync(join(root, "ui-audit/out/review/manifest.json"), "utf8"));
  answer(root, m.jobs[0], [finding({ severity: "medium" })]);
  assert.equal(await main(["review", "collect", "--root", root, "--model", "claude-opus-5-5"], io), 0);
  assert.equal(await main(["review", "merge", "--root", root], io), 0);
  assert.match(out.join("\n"), /0 AI finding\(s\), 1 merged into rule findings/);
  const results = JSON.parse(readFileSync(join(root, "ui-audit/out/results.json"), "utf8"));
  assert.equal(results.ai.model, "claude-opus-5-5");
  assert.equal(results.findings.find((f) => f.rule === "text-spill" && f.screens.includes("orders")).source, "rule+ai");
});
