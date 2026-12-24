#!/usr/bin/env node
// Renders store screenshots with captions from a local HTML page (ideal-agentic-env, growth:store-listing; experimental).
//   node store-frames.mjs [store-screenshots.json] [--modules <folder whose node_modules has playwright>] [--template <html>]
// The file, in the project:
//   { "background": "#0b5cad", "text": "#ffffff", "font": "system-ui", "locales": ["en-US", "tr"], "targets": ["iphone", "play-phone"],
//     "out": "store-screenshots",
//     "shots": [{ "id": "1-streak", "screen": "screens/{locale}/streak.png", "caption": { "en-US": "Keep your streak", "tr": "Serini koru" } }] }
// `screen` is a picture of the real app (from the Maestro flow). It writes <out>/<target>/<locale>/<id>.png in exactly the size
// the store accepts, without an alpha channel.
// It fails on: a missing caption or screen, a caption that does not fit or is too weak against the background, more pictures than the
// store takes. It uploads nothing. Exit: 0 done, 1 problems, 2 wrong use. Node >= 20, and Playwright with Chromium.
import { existsSync, mkdirSync, readFileSync, realpathSync, writeFileSync } from "node:fs";
import { createRequire } from "node:module";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

// Read on 2026-12-24: Apple's screenshot specifications (App Store Connect Help) and Google's preview assets page
// (support.google.com/googleplay/android-developer/answer/9866151). references/aso.md of the skill has the details.
export const TARGETS = {
  iphone: { width: 1206, height: 2622, max: 10, note: "iPhone with Dynamic Island, medium display: the required one" },
  "iphone-large": { width: 1320, height: 2868, max: 10 },
  "iphone-duo-outer": { width: 1398, height: 2034, max: 10, note: "required for apps built with the iOS 27.1 SDK from April 2027 on" },
  "iphone-duo-inner": { width: 2007, height: 2853, max: 10 },
  ipad: { width: 2064, height: 2752, max: 10, note: "13 inch: required when the app runs on iPad" },
  "play-phone": { width: 1080, height: 1920, max: 8 },
  "play-tablet": { width: 1600, height: 2560, max: 8 },
  "play-feature-graphic": { width: 1024, height: 500, max: 1, note: "required for every Play listing" },
};
const MOST_LINES = 3;

const luminance = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
export const contrast = (a, b) => {
  const [x, y] = [luminance(a), luminance(b)].sort((p, q) => q - p);
  return (x + 0.05) / (y + 0.05);
};

/** What to draw, and what is wrong with the file: { jobs: [{ target, locale, id, screen, caption, out }], problems }. */
export function plan(config, root) {
  const problems = [];
  const { background = "#0b5cad", text = "#ffffff", font = "system-ui", locales = [], targets = ["iphone", "play-phone"], shots = [], out = "store-screenshots" } = config;
  for (const [name, value] of Object.entries({ background, text })) if (!/^#[0-9a-f]{6}$/i.test(value)) problems.push(`${name} must be a color like #0b5cad, not "${value}"`);
  if (!problems.length && contrast(text, background) < 4.5) problems.push(`the caption has ${contrast(text, background).toFixed(1)}:1 to the background, needs 4.5:1: most people see it as a small picture`);
  if (!/^[\w ,"'-]+$/.test(font)) problems.push("font must be a list of font names");
  if (!locales.length) problems.push("locales is empty");
  if (!shots.length) problems.push("shots is empty");
  const ids = shots.map((s) => s.id);
  if (new Set(ids).size !== ids.length || ids.some((i) => !/^[\w-]+$/.test(i ?? ""))) problems.push("every shot needs its own id of letters, digits and dashes; the stores show them in this order");
  const jobs = [];
  for (const target of targets) {
    const size = TARGETS[target];
    if (!size) {
      problems.push(`unknown target "${target}"; there are ${Object.keys(TARGETS).join(", ")}`);
      continue;
    }
    const wanted = shots.filter((s) => !s.targets || s.targets.includes(target));
    if (wanted.length > size.max) problems.push(`${target} takes ${size.max} picture(s), there are ${wanted.length}`);
    for (const locale of locales)
      for (const s of wanted) {
        const caption = s.caption?.[locale];
        const screen = resolve(root, String(s.screen ?? "").replaceAll("{locale}", locale).replaceAll("{target}", target));
        if (!caption?.trim()) problems.push(`${s.id} has no caption for ${locale}`);
        if (!s.screen || !existsSync(screen)) problems.push(`${s.id}: ${String(s.screen).replaceAll("{locale}", locale).replaceAll("{target}", target)} does not exist (${locale})`);
        jobs.push({ target, ...size, locale, id: s.id, screen, caption, background, text, font, file: join(root, out, target, locale, `${s.id}.png`) });
      }
  }
  return { jobs, problems: [...new Set(problems)] };
}

/** Reads size and alpha from a PNG's header. */
export function png(buffer) {
  if (buffer.toString("latin1", 1, 4) !== "PNG") throw new Error("not a PNG");
  return { width: buffer.readUInt32BE(16), height: buffer.readUInt32BE(20), alpha: buffer[25] === 4 || buffer[25] === 6 };
}

/** Draws every job. Returns the problems found while drawing. */
export async function render(jobs, { chromium, template }) {
  const problems = [];
  const browser = await chromium.launch();
  try {
    for (const job of jobs) {
      const page = await browser.newPage({ viewport: { width: job.width, height: job.height } });
      await page.goto(pathToFileURL(template).href);
      const seen = await page.evaluate(
        async ({ job: j, image }) => {
          document.documentElement.lang = j.locale;
          document.documentElement.dir = /^(?:ar|he|fa|ur)\b/.test(j.locale) ? "rtl" : "ltr";
          for (const [k, v] of Object.entries({ background: j.background, text: j.text, font: j.font })) document.body.style.setProperty(`--${k}`, v);
          document.body.classList.toggle("wide", j.width > j.height);
          const caption = document.getElementById("caption");
          caption.textContent = j.caption;
          const screen = document.getElementById("screen");
          screen.src = image;
          await screen.decode();
          await document.fonts.ready;
          const range = document.createRange();
          range.selectNodeContents(caption);
          const box = range.getBoundingClientRect();
          return { lines: Math.round(box.height / parseFloat(getComputedStyle(caption).lineHeight)), left: box.left, right: box.right, own: screen.naturalWidth, shown: screen.getBoundingClientRect().width };
        },
        { job, image: `data:image/${/\.jpe?g$/i.test(job.screen) ? "jpeg" : "png"};base64,${readFileSync(job.screen).toString("base64")}` },
      );
      const where = `${job.target} ${job.locale} ${job.id}`;
      if (seen.lines > MOST_LINES || seen.left < 0 || seen.right > job.width) problems.push(`${where}: the caption takes ${seen.lines} lines or leaves the picture; shorten it`);
      if (seen.shown > seen.own * 1.1) problems.push(`${where}: the screen is ${seen.own} pixels wide and shown at ${Math.round(seen.shown)}: it gets blurred. Take it on a larger device`);
      const picture = await page.screenshot({ type: "png" });
      const { width, height, alpha } = png(picture);
      if (width !== job.width || height !== job.height || alpha) problems.push(`${where}: the picture is ${width}x${height}${alpha ? " with an alpha channel" : ""}, the store wants ${job.width}x${job.height} without`);
      mkdirSync(dirname(job.file), { recursive: true });
      writeFileSync(job.file, picture);
      await page.close();
    }
  } finally {
    await browser.close();
  }
  return problems;
}

const isMain = (() => {
  try {
    return Boolean(process.argv[1]) && realpathSync(process.argv[1]) === realpathSync(fileURLToPath(import.meta.url));
  } catch {
    return false;
  }
})();
if (isMain) {
  const fail = (code, ...lines) => {
    for (const l of lines) console.error(`store-frames: ${l}`);
    process.exit(code);
  };
  const args = process.argv.slice(2);
  const option = (name) => {
    const i = args.indexOf(name);
    return i < 0 ? undefined : args.splice(i, 2)[1];
  };
  const [modules = ".", template = join(dirname(fileURLToPath(import.meta.url)), "../assets/store-frame.html")] = [option("--modules"), option("--template")];
  const [file = "store-screenshots.json"] = args;
  if (args.length > 1 || file.startsWith("-") || !existsSync(file) || !existsSync(template)) fail(2, "usage: node store-frames.mjs [store-screenshots.json] [--modules <folder with node_modules/playwright>] [--template <html>]");
  let chromium;
  for (const name of ["playwright", "@playwright/test", "playwright-core"]) {
    try {
      ({ chromium } = createRequire(join(resolve(modules), "package.json"))(name));
      break;
    } catch {
      /* the next name */
    }
  }
  if (!chromium) fail(2, "Playwright is not installed in this project. Ask before adding it, or name a folder that has it with --modules");
  const { jobs, problems } = plan(JSON.parse(readFileSync(file, "utf8")), dirname(resolve(file)));
  if (problems.length) fail(1, ...problems);
  const found = await render(jobs, { chromium, template: resolve(template) });
  console.log(`store-frames: ${jobs.length} picture(s) written, look at them before anything is uploaded`);
  if (found.length) fail(1, ...found);
}
