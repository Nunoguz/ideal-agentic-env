// Experience verification (ideal-agentic-env/creative experience-verify). Chromium only: it uses the DevTools
// protocol for CPU throttling and reads WebGL from the page. Runs after design's ui-verify spec.
//
//   EXPERIENCE_VERIFY_ROUTES=/,/story npx playwright test experience-verify
//
// Evidence goes to artifacts/experience/: a frame strip per route and viewport at 0/25/50/75/100 % scroll, a video,
// and one JSON file of measurements per check. Budgets come from `creative.budget` in .claude/ideal-agentic-env.json
// (found by walking up from the working directory); missing values use the defaults below.
// EXPERIENCE_VERIFY_SKIP=perf skips the frame-rate and long-task checks (they show as skipped, never as passed).
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { type Browser, type BrowserContextOptions, type Page, expect, test } from "@playwright/test";

const OUT = "artifacts/experience";
const ROUTES = (process.env.EXPERIENCE_VERIFY_ROUTES ?? process.env.UI_VERIFY_ROUTES ?? "/").split(",").map((r) => r.trim()).filter(Boolean);
const SKIP = new Set((process.env.EXPERIENCE_VERIFY_SKIP ?? "").split(",").map((s) => s.trim()).filter(Boolean));
const SETTLE_MS = Number(process.env.EXPERIENCE_VERIFY_SETTLE_MS ?? 800);
const STEPS = [0, 25, 50, 75, 100];
const CLS_LIMIT = 0.1;
// Console warnings that point at a WebGL or GPU problem. Plain warnings from the app are reported, not failed.
// "GPU stall due to ReadPixels" comes from software GL when this spec takes screenshots, so it is not the app's.
const WEBGL_WARNING = /webgl|GL_[A-Z_]+|THREE\.|shader|GPU stall|context lost|too many active/i;
const HARNESS_WARNING = /GPU stall due to ReadPixels/;

const VIEWPORTS = {
  desktop: { viewport: { width: 1280, height: 800 } },
  mobile: { viewport: { width: 375, height: 812 }, isMobile: true, hasTouch: true, deviceScaleFactor: 2 },
} satisfies Record<string, BrowserContextOptions>;
type ViewportName = keyof typeof VIEWPORTS;

type Budget = { webglContexts: number; fps: { desktop: number; mobile: number }; longTasksMs: { desktop: number; mobile: number } };
const DEFAULTS: Budget = { webglContexts: 1, fps: { desktop: 50, mobile: 30 }, longTasksMs: { desktop: 300, mobile: 1200 } };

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
  page.on("pageerror", (e) => errors.push(`pageerror: ${e.message}`));
  page.on("console", (m) => {
    if (m.type() === "error") errors.push(m.text());
    else if (m.type() === "warning" && WEBGL_WARNING.test(m.text()) && !HARNESS_WARNING.test(m.text())) warnings.push(m.text());
  });
  return { context, page, errors, warnings };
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

/** Luminance standard deviation of each visible WebGL canvas, with everything else hidden. Under ~1 the canvas is one flat colour. */
async function canvasVariance(page: Page) {
  const count = await page.evaluate(() => {
    const live = ((window as any).__ev.canvases as HTMLCanvasElement[]).filter((c) => c.isConnected && c.width > 0 && c.height > 0);
    live.forEach((c, i) => c.setAttribute("data-ev-canvas", String(i)));
    const style = document.createElement("style");
    style.id = "ev-only-canvas";
    style.textContent = "body * { visibility: hidden !important; } canvas[data-ev-canvas] { visibility: visible !important; }";
    document.head.append(style);
    return live.length;
  });
  const result: { canvas: number; stddev: number }[] = [];
  // A blank page in its own context decodes the PNG: no app CSP in the way, and no video recorded for it.
  const probeContext = await page.context().browser()!.newContext();
  const probe = await probeContext.newPage();
  try {
    for (let i = 0; i < count; i++) {
      const el = page.locator(`canvas[data-ev-canvas="${i}"]`);
      await el.scrollIntoViewIfNeeded();
      await settle(page, 300);
      const png = await el.screenshot({ animations: "allow" });
      const stddev = await probe.evaluate(async (bytes) => {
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
      result.push({ canvas: i, stddev: Math.round(stddev * 100) / 100 });
    }
  } finally {
    await probeContext.close();
    await page.evaluate(() => document.getElementById("ev-only-canvas")?.remove());
  }
  return result;
}

/**
 * Text nodes of the main content (or the body) that are in view now, with their visibility: effective opacity below
 * 0.05, `visibility: hidden` or a zero-size box counts as hidden. `display: none`, `[hidden]` and `aria-hidden` subtrees
 * are deliberate and skipped. A node is in view when at least half of it (or half the viewport) is on screen.
 */
const textInView = (page: Page) =>
  page.evaluate(() => {
    const root = document.querySelector("main") ?? document.body;
    const out: { key: string; text: string; visible: boolean; why: string }[] = [];
    const count = new Map<string, number>();
    const walker = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
    for (let n = walker.nextNode(); n; n = walker.nextNode()) {
      const el = n.parentElement;
      const text = n.textContent?.trim().replace(/\s+/g, " ") ?? "";
      if (!el || !text || el.closest("script,style,noscript,template,[hidden],[aria-hidden='true']")) continue;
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
      out.push({ key: `${text}#${seen}`, text: text.slice(0, 80), visible: !why, why });
    }
    return out;
  });

/** Scroll from top to bottom in half-viewport steps; each text node keeps the state it had the last time it was in view. */
async function textThroughScroll(page: Page) {
  const last = new Map<string, { text: string; visible: boolean; why: string }>();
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

test.describe("experience-verify", () => {
  test.skip(({ browserName }) => browserName !== "chromium", "Chromium only (DevTools protocol, WebGL instrumentation)");
  test.describe.configure({ timeout: 120_000 });

  for (const route of ROUTES) {
    for (const name of Object.keys(VIEWPORTS) as ViewportName[]) {
      test(`frames, console, contexts, canvas and CLS ${route} ${name}`, async ({ browser }) => {
        const size = VIEWPORTS[name].viewport;
        const { context, page, errors, warnings } = await open(browser, name, { recordVideo: { dir: join(OUT, ".video"), size } });
        await page.goto(route);
        await page.waitForLoadState("networkidle");
        await settle(page);
        let peak = 0;
        for (const step of STEPS) {
          await scrollTo(page, step);
          peak = Math.max(peak, await liveContexts(page));
          await page.screenshot({ path: join(OUT, `${slug(route)}-${name}-scroll-${pct(step)}.png`) });
        }
        const shift = await cls(page);
        const canvases = await canvasVariance(page);
        const video = page.video();
        await context.close();
        await video?.saveAs(join(OUT, `${slug(route)}-${name}.webm`));
        await video?.delete();
        report(route, `evidence-${name}`, { errors, webglWarnings: warnings, webglContextsPeak: peak, cls: shift, canvases });

        expect.soft(errors, "console errors and uncaught exceptions").toEqual([]);
        expect.soft(warnings, "WebGL warnings in the console").toEqual([]);
        expect.soft(peak, `WebGL contexts alive at once (creative.budget.webglContexts = ${BUDGET.webglContexts})`).toBeLessThanOrEqual(BUDGET.webglContexts);
        expect.soft(shift, "cumulative layout shift").toBeLessThan(CLS_LIMIT);
        for (const c of canvases) expect.soft(c.stddev, `WebGL canvas ${c.canvas} is blank (luminance standard deviation)`).toBeGreaterThanOrEqual(1);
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
        const hidden = reduced.filter((t) => !t.visible).map((t) => `${t.why}: "${t.text}"`);
        // Compared as text, not as nodes: split-text effects turn one sentence into many nodes under full motion.
        const flat = (s: string) => s.replace(/\s+/g, "");
        const reducedText = flat(reduced.filter((t) => t.visible).map((t) => t.text).join(""));
        const missing = [...new Set(normal.filter((t) => t.visible && !reducedText.includes(flat(t.text))).map((t) => `"${t.text}"`))];
        report(route, `reduced-motion-${name}`, { textNodes: reduced.length, hidden, missingComparedToFullMotion: missing });

        expect(reduced.length, "main content has text").toBeGreaterThan(0);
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
        const { context, page } = await open(browser, name);
        const throttle = name === "mobile" ? 4 : 1;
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
        const sorted = [...frames].sort((a, b) => a - b);
        const median = sorted[Math.floor(sorted.length / 2)] ?? Infinity;
        const fps = Math.round((1000 / median) * 10) / 10;
        const longTasks = await page.evaluate(() => (window as any).__ev.longTasks as number[]);
        const longTaskMs = Math.round(longTasks.reduce((a, b) => a + b, 0));
        await context.close();
        report(route, `performance-${name}`, { cpuThrottle: throttle, frames: frames.length, medianFrameMs: Math.round(median * 100) / 100, fps, longTasks: longTasks.length, longTaskMs });

        expect.soft(fps, `median frame rate while scrolling, ${name}${throttle > 1 ? ` with ${throttle}x CPU throttle` : ""} (creative.budget.fps.${name})`).toBeGreaterThanOrEqual(BUDGET.fps[name]);
        expect.soft(longTaskMs, `total long-task time from load through scroll, ${name} (creative.budget.longTasksMs.${name})`).toBeLessThanOrEqual(BUDGET.longTasksMs[name]);
      });
    }
  }
});
