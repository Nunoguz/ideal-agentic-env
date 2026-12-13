// Experience verification (ideal-agentic-env/creative experience-verify). Chromium only: it uses the DevTools
// protocol for CPU throttling and reads WebGL from the page. Runs after design's ui-verify spec.
//
//   EXPERIENCE_VERIFY_ROUTES=/,/story npx playwright test experience-verify
//
// Evidence goes to artifacts/experience/: a frame strip per route and viewport at 0/25/50/75/100 % scroll, a video,
// and one JSON file of measurements per check. Budgets come from `creative.budget` in .claude/ideal-agentic-env.json
// (found by walking up from the working directory); missing values use the defaults below.
// EXPERIENCE_VERIFY_SKIP=perf skips the frame-rate and long-task checks (they show as skipped, never as passed).
// EXPERIENCE_VERIFY_SCENES=/,/story lists the routes that must render a WebGL canvas: a route that shows only its
// fallback (for example because a GPU probe chose it in headless Chromium) fails instead of passing with nothing checked.
// EXPERIENCE_VERIFY_PERF_RUNS (default 3): the performance check runs this many times and judges the median.
// EXPERIENCE_VERIFY_PERF=auto|enforce|report (default auto): on a software WebGL renderer (SwiftShader, llvmpipe: a CI
// runner without a GPU) a route that uses WebGL has its frame-rate and long-task budgets reported, not enforced, because
// the CPU draws the scene there. `enforce` always fails over budget; `report` never does.
// Headless Chromium draws WebGL in software by default, even on a machine with a GPU. This spec asks for the platform's
// GPU backend (Metal on macOS, Direct3D 11 on Windows); Chromium falls back to software where there is none.
// EXPERIENCE_VERIFY_GPU=0 keeps Chromium's default. On Linux the default stays; pass a GPU flag in playwright.config.
//
// Opting text out of the reduced-motion comparison (the page still has to show it, unless it is motion-only):
//   data-ev-live         text that changes with scroll or time (a scrubbed clock, a counter, a live readout)
//   data-ev-motion-only  text that only makes sense with motion (an instruction such as "Scroll to move the sun")
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { cpus, loadavg } from "node:os";
import { dirname, join, resolve } from "node:path";
import { type Browser, type BrowserContextOptions, type Page, expect, test } from "@playwright/test";

const OUT = "artifacts/experience";
const ROUTES = (process.env.EXPERIENCE_VERIFY_ROUTES ?? process.env.UI_VERIFY_ROUTES ?? "/").split(",").map((r) => r.trim()).filter(Boolean);
const SKIP = new Set((process.env.EXPERIENCE_VERIFY_SKIP ?? "").split(",").map((s) => s.trim()).filter(Boolean));
const SETTLE_MS = Number(process.env.EXPERIENCE_VERIFY_SETTLE_MS ?? 800);
const SCENES = new Set((process.env.EXPERIENCE_VERIFY_SCENES ?? "").split(",").map((r) => r.trim()).filter(Boolean));
const PERF_RUNS = Math.max(1, Number(process.env.EXPERIENCE_VERIFY_PERF_RUNS ?? 3));
const PERF_MODE = (process.env.EXPERIENCE_VERIFY_PERF ?? "auto").trim().toLowerCase();
const SOFTWARE_RENDERER = /swiftshader|llvmpipe|softpipe|software|basic render driver/i;
const GPU_ANGLE = process.env.EXPERIENCE_VERIFY_GPU === "0" ? undefined : ({ darwin: "metal", win32: "d3d11" } as Record<string, string>)[process.platform];
const STEPS = [0, 25, 50, 75, 100];
const CLS_LIMIT = 0.1;
// Console warnings that point at a WebGL or GPU problem. Plain warnings from the app are reported, not failed.
// "GPU stall due to ReadPixels" comes from software GL when this spec takes screenshots, so it is not the app's.
const WEBGL_WARNING = /webgl|GL_[A-Z_]+|THREE\.|shader|GPU stall|context lost|too many active/i;
const HARNESS_WARNING = /GPU stall due to ReadPixels/;
// Deprecation notices from three.js itself are reported in the JSON, not failed: "THREE.Clock: This module has been
// deprecated" comes from React Three Fiber 9.8 with three r183 and newer on every page, and the app cannot change it.
const UPSTREAM_DEPRECATION = /^THREE\.[\w.]+: .*\bdeprecated\b/i;

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
} satisfies Record<string, BrowserContextOptions>;
type ViewportName = keyof typeof VIEWPORTS;

type Budget = { webglContexts: number; fps: { desktop: number; mobile: number }; longTasksMs: { desktop: number; mobile: number } };
const DEFAULTS: Budget = { webglContexts: 1, fps: { desktop: 50, mobile: 30 }, longTasksMs: { desktop: 400, mobile: 1200 } };

function loadBudget(): Budget {
  for (let dir = resolve(process.cwd()); ; dir = dirname(dir)) {
    const file = join(dir, ".claude", "ideal-agentic-env.json");
    if (existsSync(file)) {
      const b = JSON.parse(readFileSync(file, "utf8"))?.creative?.budget ?? {};
      return {
        webglContexts: b.webglContexts ?? DEFAULTS.webglContexts,
        fps: { ...DEFAULTS.fps, ...b.fps },
        longTasksMs: { ...DEFAULTS.longTasksMs, ...b.longTasksMs },
      };
    }
    if (dirname(dir) === dir) return DEFAULTS;
  }
}
const BUDGET = loadBudget();

const slug = (route: string) => route.replace(/^\//, "").replace(/[^a-z0-9]+/gi, "-").replace(/^-|-$/g, "") || "home";
const pct = (n: number) => String(n).padStart(3, "0");

function report(route: string, check: string, data: unknown) {
  mkdirSync(OUT, { recursive: true });
  writeFileSync(join(OUT, `${slug(route)}-${check}.json`), `${JSON.stringify({ route, check, budget: BUDGET, ...(data as object) }, null, 2)}\n`);
  test.info().annotations.push({ type: check, description: JSON.stringify(data) });
}

// Installed before any page script: counts WebGL contexts per canvas, and records layout shifts and long tasks.
function instrument() {
  const ev = { canvases: [] as HTMLCanvasElement[], offscreen: 0, shifts: [] as { t: number; v: number }[], longTasks: [] as number[] };
  (window as any).__ev = ev;
  const wrap = (proto: any, isOffscreen: boolean) => {
    const original = proto.getContext;
    proto.getContext = function (this: any, type: string, ...rest: unknown[]) {
      const ctx = original.call(this, type, ...rest);
      if (ctx && /webgl/i.test(type)) {
        if (isOffscreen) ev.offscreen++;
        else if (!ev.canvases.includes(this)) ev.canvases.push(this);
      }
      return ctx;
    };
  };
  wrap(HTMLCanvasElement.prototype, false);
  if (typeof OffscreenCanvas !== "undefined") wrap(OffscreenCanvas.prototype, true);
  try {
    new PerformanceObserver((list) => {
      for (const e of list.getEntries() as any[]) if (!e.hadRecentInput) ev.shifts.push({ t: e.startTime, v: e.value });
    }).observe({ type: "layout-shift", buffered: true });
    new PerformanceObserver((list) => {
      for (const e of list.getEntries()) ev.longTasks.push(e.duration);
    }).observe({ type: "longtask", buffered: true });
  } catch {
    /* not supported: the checks that need it report it */
  }
}

async function open(browser: Browser, name: ViewportName, extra: BrowserContextOptions = {}) {
  const context = await browser.newContext({ baseURL: test.info().project.use.baseURL, ...VIEWPORTS[name], ...extra });
  await context.addInitScript(instrument);
  const page = await context.newPage();
  const errors: string[] = [];
  const warnings: string[] = [];
  const deprecations: string[] = [];
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    else if (m.type() !== "warning" || !WEBGL_WARNING.test(m.text()) || HARNESS_WARNING.test(m.text())) return;
    else if (UPSTREAM_DEPRECATION.test(m.text())) {
      if (!deprecations.includes(m.text())) deprecations.push(m.text());
    }
    else warnings.push(m.text());
  });
  return { context, page, errors, warnings, deprecations };
}

async function settle(page: Page, ms = SETTLE_MS) {
  await page.evaluate(() => new Promise((r) => requestAnimationFrame(() => requestAnimationFrame(r))));
  await page.waitForTimeout(ms);
}

const maxScroll = (page: Page) => page.evaluate(() => Math.max(0, document.documentElement.scrollHeight - window.innerHeight));

async function scrollTo(page: Page, percent: number) {
  const max = await maxScroll(page);
  await page.evaluate((y) => window.scrollTo({ top: y, behavior: "instant" }), Math.round((max * percent) / 100));
  await settle(page);
}

/** WebGL canvases in the document right now (a throwaway feature-detection canvas is never attached, so it does not count). */
const liveContexts = (page: Page) => page.evaluate(() => (window as any).__ev.canvases.filter((c: HTMLCanvasElement) => c.isConnected).length + (window as any).__ev.offscreen);

/** CLS as Web Vitals defines it: the largest session window (gaps under 1 s, at most 5 s long). */
const cls = (page: Page) =>
  page.evaluate(() => {
    let best = 0;
    let sum = 0;
    let first = 0;
    let last = 0;
    for (const s of (window as any).__ev.shifts as { t: number; v: number }[]) {
      if (sum && (s.t - last > 1000 || s.t - first > 5000)) {
        best = Math.max(best, sum);
        sum = 0;
      }
      if (!sum) first = s.t;
      sum += s.v;
      last = s.t;
    }
    return Math.max(best, sum);
  });

/** A blank page in its own context that decodes PNGs: no app CSP in the way, and no video recorded for it. */
async function luminanceProbe(browser: Browser) {
  const context = await browser.newContext();
  const probe = await context.newPage();
  /** Luminance standard deviation of a PNG. Under ~1 the image is one flat colour. */
  const stddev = async (png: Buffer) => {
    const v = await probe.evaluate(async (bytes) => {
      const bmp = await createImageBitmap(new Blob([new Uint8Array(bytes)], { type: "image/png" }));
      const c = new OffscreenCanvas(bmp.width, bmp.height).getContext("2d")!;
      c.drawImage(bmp, 0, 0);
      const d = c.getImageData(0, 0, bmp.width, bmp.height).data;
      let n = 0, mean = 0, m2 = 0;
      for (let p = 0; p < d.length; p += 16) {
        const y = 0.2126 * d[p] + 0.7152 * d[p + 1] + 0.0722 * d[p + 2];
        n++;
        const delta = y - mean;
        mean += delta / n;
        m2 += delta * (y - mean);
      }
      return n > 1 ? Math.sqrt(m2 / (n - 1)) : 0;
    }, [...png]);
    return Math.round(v * 100) / 100;
  };
  return { stddev, close: () => context.close() };
}

/**
 * Each live WebGL canvas in view now (at least half of it, or half the viewport, on screen), shown alone (everything else hidden) and clipped to the viewport, with its
 * luminance standard deviation. Sampled at every frame-strip step, so a canvas that is blank on its first frame fails too.
 */
async function canvasesInView(page: Page, stddev: (png: Buffer) => Promise<number>) {
  const rects = await page.evaluate(() => {
    const live = ((window as any).__ev.canvases as HTMLCanvasElement[]).filter((c) => c.isConnected && c.width > 0 && c.height > 0);
    const out: { canvas: number; x: number; y: number; width: number; height: number }[] = [];
    live.forEach((c, i) => {
      const r = c.getBoundingClientRect();
      const x = Math.max(0, r.left), y = Math.max(0, r.top);
      const width = Math.min(window.innerWidth, r.right) - x, height = Math.min(window.innerHeight, r.bottom) - y;
      // In view on the same rule as text: at least half of the canvas, or half the viewport, on screen in each axis. A
      // sliver of a scene at the viewport edge is often one flat colour (sky, floor) and would fail as "blank".
      const half = (shown: number, size: number, view: number) => shown >= 16 && shown >= Math.min(size, view) / 2;
      if (half(width, r.width, window.innerWidth) && half(height, r.height, window.innerHeight) && getComputedStyle(c).visibility === "visible") {
        c.setAttribute("data-ev-canvas", String(i));
        out.push({ canvas: i, x, y, width, height });
      }
    });
    if (out.length) {
      const style = document.createElement("style");
      style.id = "ev-only-canvas";
      style.textContent = "body * { visibility: hidden !important; } canvas[data-ev-canvas] { visibility: visible !important; }";
      document.head.append(style);
    }
    return out;
  });
  const result: { canvas: number; stddev: number }[] = [];
  try {
    for (const { canvas, ...clip } of rects) result.push({ canvas, stddev: await stddev(await page.screenshot({ clip, animations: "allow" })) });
  } finally {
    await page.evaluate(() => document.getElementById("ev-only-canvas")?.remove());
  }
  return result;
}

/**
 * Text nodes of the whole page (header, hero, main, footer) that are in view now, with their visibility: effective
 * opacity below 0.05, `visibility: hidden` or a zero-size box counts as hidden. `display: none` and `[hidden]` subtrees
 * are deliberate and skipped. An `aria-hidden` subtree is skipped too, unless an ancestor has an `aria-label`: that is
 * split kinetic type (the label carries the words for assistive technology, the hidden pieces show them), so the pieces
 * are checked. A node is in view when at least half of it (or half the viewport) is on screen.
 */
const textInView = (page: Page) =>
  page.evaluate(() => {
    const out: { key: string; text: string; visible: boolean; why: string; live: boolean; motionOnly: boolean }[] = [];
    const count = new Map<string, number>();
    const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      const text = n.textContent?.trim().replace(/\s+/g, " ") ?? "";
      if (!el || !text || el.closest("script,style,noscript,template,[hidden]")) continue;
      const hiddenRoot = el.closest("[aria-hidden='true']");
      if (hiddenRoot && !hiddenRoot.parentElement?.closest("[aria-label]")) continue;
      const seen = (count.get(text) ?? 0) + 1;
      count.set(text, seen);
      let opacity = 1;
      let displayNone = false;
      for (let a: Element | null = el; a; a = a.parentElement) {
        const s = getComputedStyle(a);
        if (s.display === "none") displayNone = true;
        opacity *= Number(s.opacity);
      }
      if (displayNone) continue;
      const range = document.createRange();
      range.selectNodeContents(n);
      const r = range.getBoundingClientRect();
      const onScreen = Math.min(r.bottom, window.innerHeight) - Math.max(r.top, 0);
      if (onScreen < Math.min(r.height, window.innerHeight) / 2 || onScreen <= 0) continue;
      const why = opacity < 0.05 ? `opacity ${opacity.toFixed(2)}` : getComputedStyle(el).visibility !== "visible" ? `visibility ${getComputedStyle(el).visibility}` : r.width * r.height === 0 ? "zero size" : "";
      out.push({ key: `${text}#${seen}`, text: text.slice(0, 80), visible: !why, why, live: Boolean(el.closest("[data-ev-live]")), motionOnly: Boolean(el.closest("[data-ev-motion-only]")) });
    }
    return out;
  });

/** Scroll from top to bottom in half-viewport steps; each text node keeps the state it had the last time it was in view. */
async function textThroughScroll(page: Page) {
  const last = new Map<string, Awaited<ReturnType<typeof textInView>>[number]>();
  const max = await maxScroll(page);
  const step = Math.max(1, Math.round((await page.evaluate(() => window.innerHeight)) / 2));
  for (let y = 0; ; y = Math.min(max, y + step)) {
    await page.evaluate((top) => window.scrollTo({ top, behavior: "instant" }), y);
    await settle(page);
    for (const t of await textInView(page)) last.set(t.key, t);
    if (y >= max) break;
  }
  return [...last.values()];
}

/** Wait until `read()` satisfies `ok` and holds still (keyboard scrolling is animated), or the timeout passes; return the last value. */
async function waitFor<T>(read: () => Promise<T>, ok: (v: T) => boolean, timeout = 3000) {
  const until = Date.now() + timeout;
  let prev = await read();
  for (;;) {
    await new Promise((r) => setTimeout(r, 150));
    const v = await read();
    if ((ok(v) && v === prev) || Date.now() > until) return v;
    prev = v;
  }
}

if (GPU_ANGLE) test.use({ launchOptions: { args: [`--use-angle=${GPU_ANGLE}`] } });

test.describe("experience-verify", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "Chromium only (DevTools protocol, WebGL instrumentation)");
  test.describe.configure({ timeout: 120_000 });

  for (const route of ROUTES) {
    for (const name of Object.keys(VIEWPORTS) as ViewportName[]) {
      test(`frames, console, contexts, canvas and CLS ${route} ${name}`, async ({ browser }) => {
        const size = VIEWPORTS[name].viewport;
        const { context, page, errors, warnings, deprecations } = await open(browser, name, { recordVideo: { dir: join(OUT, ".video"), size } });
        const probe = await luminanceProbe(browser);
        await page.goto(route);
        await page.waitForLoadState("networkidle");
        await settle(page);
        let peak = 0;
        const frames: { step: number; stddev: number }[] = [];
        const canvases: { step: number; canvas: number; stddev: number }[] = [];
        try {
          for (const step of STEPS) {
            await scrollTo(page, step);
            peak = Math.max(peak, await liveContexts(page));
            const png = await page.screenshot({ path: join(OUT, `${slug(route)}-${name}-scroll-${pct(step)}.png`) });
            frames.push({ step, stddev: await probe.stddev(png) });
            for (const c of await canvasesInView(page, probe.stddev)) canvases.push({ step, ...c });
          }
        } finally {
          await probe.close();
        }
        const shift = await cls(page);
        const video = page.video();
        await context.close();
        await video?.saveAs(join(OUT, `${slug(route)}-${name}.webm`));
        await video?.delete();
        const scene = SCENES.has(route);
        report(route, `evidence-${name}`, { errors, webglWarnings: warnings, upstreamDeprecations: deprecations, webglContextsPeak: peak, cls: shift, frames, canvases, sceneExpected: scene });

        expect.soft(errors, "console errors and uncaught exceptions").toEqual([]);
        expect.soft(warnings, "WebGL warnings in the console").toEqual([]);
        expect.soft(peak, `WebGL contexts alive at once (creative.budget.webglContexts = ${BUDGET.webglContexts})`).toBeLessThanOrEqual(BUDGET.webglContexts);
        expect.soft(shift, "cumulative layout shift").toBeLessThan(CLS_LIMIT);
        for (const f of frames) expect.soft(f.stddev, `the frame at ${f.step} % scroll is one flat colour (blank page)`).toBeGreaterThanOrEqual(1);
        for (const c of canvases) expect.soft(c.stddev, `WebGL canvas ${c.canvas} is blank at ${c.step} % scroll (luminance standard deviation)`).toBeGreaterThanOrEqual(1);
        if (scene) expect.soft(canvases.length, "no WebGL canvas rendered in view on a route listed in EXPERIENCE_VERIFY_SCENES (only the fallback?)").toBeGreaterThan(0);
      });

      test(`reduced motion keeps content and end state ${route} ${name}`, async ({ browser }) => {
        const pass = async (reducedMotion: "reduce" | "no-preference") => {
          const { context, page } = await open(browser, name, { reducedMotion });
          await page.goto(route);
          await page.waitForLoadState("networkidle");
          await settle(page);
          const state = await textThroughScroll(page);
          if (reducedMotion === "reduce") await page.screenshot({ path: join(OUT, `${slug(route)}-${name}-reduced-motion.png`), fullPage: true });
          await context.close();
          return state;
        };
        const reduced = await pass("reduce");
        const normal = await pass("no-preference");
        // Motion-only text may disappear under reduced motion; live text may change, so it is not compared, only checked.
        const hidden = reduced.filter((t) => !t.visible && !t.motionOnly).map((t) => `${t.why}: "${t.text}"`);
        // Compared as text, not as nodes: split-text effects turn one sentence into many nodes under full motion.
        const flat = (s: string) => s.replace(/\s+/g, "");
        const reducedText = flat(reduced.filter((t) => t.visible).map((t) => t.text).join(""));
        const compared = normal.filter((t) => !t.live && !t.motionOnly);
        const missing = [...new Set(compared.filter((t) => t.visible && !reducedText.includes(flat(t.text))).map((t) => `"${t.text}"`))];
        const optedOut = { live: [...new Set(normal.filter((t) => t.live).map((t) => t.text))], motionOnly: [...new Set(normal.filter((t) => t.motionOnly).map((t) => t.text))] };
        report(route, `reduced-motion-${name}`, { textNodes: reduced.length, hidden, missingComparedToFullMotion: missing, notCompared: optedOut });

        expect(reduced.length, "the page has text").toBeGreaterThan(0);
        expect.soft(hidden, "text left hidden under prefers-reduced-motion: reduce").toEqual([]);
        expect.soft(missing, "text visible with full motion but not under reduced motion").toEqual([]);
      });
    }

    test(`keyboard and wheel scrolling work ${route}`, async ({ browser }) => {
      const { context, page } = await open(browser, "desktop");
      await page.goto(route);
      await page.waitForLoadState("networkidle");
      await settle(page);
      const doc = await page.evaluate(() => {
        const locked = [document.documentElement, document.body].some((e) => ["hidden", "clip"].includes(getComputedStyle(e).overflowY));
        return { locked, content: document.body.scrollHeight, viewport: window.innerHeight };
      });
      const max = await maxScroll(page);
      const y = () => page.evaluate(() => Math.round(window.scrollY));
      const moves: Record<string, number> = {};
      if (max > 0) {
        await page.mouse.move(640, 400);
        await page.evaluate(() => (document.activeElement as HTMLElement | null)?.blur?.());
        await page.keyboard.press("PageDown");
        moves.pageDown = await waitFor(y, (v) => v > 0);
        await page.keyboard.press("End");
        moves.end = await waitFor(y, (v) => v >= max - 2, 4000);
        await page.keyboard.press("Home");
        moves.home = await waitFor(y, (v) => v <= 2, 4000);
        await page.mouse.wheel(0, 400);
        moves.wheel = await waitFor(y, (v) => v > 0);
      }
      await context.close();
      report(route, "scrolling", { maxScroll: max, ...doc, moves });

      expect.soft(doc.locked && doc.content > doc.viewport, "document scrolling disabled (overflow hidden on html or body) while the content is taller than the viewport").toBe(false);
      if (max > 0) {
        expect.soft(moves.pageDown, "PageDown scrolls the page").toBeGreaterThan(0);
        expect.soft(moves.end, "End reaches the bottom").toBeGreaterThanOrEqual(max - 2);
        expect.soft(moves.home, "Home returns to the top").toBeLessThanOrEqual(2);
        expect.soft(moves.wheel, "the mouse wheel scrolls the page").toBeGreaterThan(0);
      }
    });

    for (const name of Object.keys(VIEWPORTS) as ViewportName[]) {
      test(`frame rate and long tasks ${route} ${name}`, async ({ browser }) => {
        test.skip(SKIP.has("perf"), "EXPERIENCE_VERIFY_SKIP=perf");
        test.setTimeout(60_000 + PERF_RUNS * 45_000);
        const throttle = name === "mobile" ? 4 : 1;
        // Throttling is set before navigation, so it covers loading too (checked: 4x slows the page's own load work
        // about 4x). It slows the page's main thread only: GPU work such as shader compilation is not throttled.
        const measure = async () => {
          const { context, page } = await open(browser, name);
          if (throttle > 1) await (await context.newCDPSession(page)).send("Emulation.setCPUThrottlingRate", { rate: throttle });
          await page.goto(route);
          await page.waitForLoadState("networkidle");
          await settle(page);
          // Scroll from top to bottom over 4 s, one step per frame, and record every frame's duration.
          const frames = await page.evaluate(
            () =>
              new Promise<number[]>((done) => {
                const max = Math.max(0, document.documentElement.scrollHeight - window.innerHeight);
                const deltas: number[] = [];
                const start = performance.now();
                let last = start;
                const tick = (now: number) => {
                  deltas.push(now - last);
                  last = now;
                  const t = Math.min(1, (now - start) / 4000);
                  window.scrollTo({ top: max * t, behavior: "instant" });
                  if (t < 1) requestAnimationFrame(tick);
                  else done(deltas.slice(1));
                };
                requestAnimationFrame(tick);
              }),
          );
          const longTasks = await page.evaluate(() => (window as any).__ev.longTasks as number[]);
          const webgl = await page.evaluate(() => (window as any).__ev.canvases.length + (window as any).__ev.offscreen > 0);
          await context.close();
          const sorted = [...frames].sort((a, b) => a - b);
          const medianFrame = sorted[Math.floor(sorted.length / 2)] ?? Infinity;
          return { frames: frames.length, medianFrameMs: Math.round(medianFrame * 100) / 100, fps: Math.round((1000 / medianFrame) * 10) / 10, longTasks: longTasks.length, longTaskMs: Math.round(longTasks.reduce((a, b) => a + b, 0)), webgl };
        };
        const load = { loadAverage1m: Math.round(loadavg()[0] * 100) / 100, cpus: cpus().length };
        const runs: Awaited<ReturnType<typeof measure>>[] = [];
        for (let i = 0; i < PERF_RUNS; i++) runs.push(await measure());
        // The median run of each measure: one noisy run (a busy machine, a first shader compile) does not decide it.
        const median = (xs: number[]) => [...xs].sort((a, b) => a - b)[Math.floor((xs.length - 1) / 2)];
        const fps = median(runs.map((r) => r.fps));
        const longTaskMs = median(runs.map((r) => r.longTaskMs));
        // Which WebGL renderer this browser has, read in a page of its own (a probe canvas there touches no app count).
        const probe = await browser.newPage();
        const renderer = await probe.evaluate(() => {
          const gl = document.createElement("canvas").getContext("webgl");
          if (!gl) return "none";
          const info = gl.getExtension("WEBGL_debug_renderer_info");
          return String(gl.getParameter(info ? info.UNMASKED_RENDERER_WEBGL : gl.RENDERER));
        });
        await probe.close();
        const usesWebGL = runs.some((r) => r.webgl);
        const software = renderer === "none" || SOFTWARE_RENDERER.test(renderer);
        const enforced = PERF_MODE === "enforce" || (PERF_MODE !== "report" && !(usesWebGL && software));
        report(route, `performance-${name}`, { cpuThrottle: throttle, runs, fps, longTaskMs, machine: load, renderer, enforced, note: "fps and longTaskMs are the medians of the runs; a local result on a busy machine (load average near or above the CPU count) is not evidence. enforced is false where WebGL is drawn in software (no GPU): the numbers are recorded, not judged" });

        if (!enforced) {
          const over = [fps < BUDGET.fps[name] ? `fps ${fps} < ${BUDGET.fps[name]}` : "", longTaskMs > BUDGET.longTasksMs[name] ? `long tasks ${longTaskMs} ms > ${BUDGET.longTasksMs[name]} ms` : ""].filter(Boolean).join(", ");
          const why = PERF_MODE === "report" ? "EXPERIENCE_VERIFY_PERF=report" : `software WebGL renderer (${renderer})`;
          const message = `performance ${route} ${name}: budgets reported, not enforced (${why}); ${over || "within budget"}. Enforce them on a machine with a GPU.`;
          test.info().annotations.push({ type: "warning", description: message });
          console.log(process.env.GITHUB_ACTIONS ? `::warning title=experience-verify::${message}` : `warning: ${message}`);
          return;
        }

        expect.soft(fps, `median frame rate while scrolling, median of ${PERF_RUNS} run(s), ${name}${throttle > 1 ? ` with ${throttle}x CPU throttle` : ""} (creative.budget.fps.${name})`).toBeGreaterThanOrEqual(BUDGET.fps[name]);
        expect.soft(longTaskMs, `total long-task time from load through scroll, median of ${PERF_RUNS} run(s), ${name} (creative.budget.longTasksMs.${name})`).toBeLessThanOrEqual(BUDGET.longTasksMs[name]);
      });
    }
  }
});
