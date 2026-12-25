// The examples of creative's 2.5D reference, in real browsers: what a reader would try by hand.
import { expect, test, type Page } from "@playwright/test";

const middle = async (page: Page, selector: string) => {
  const b = (await page.locator(selector).boundingBox())!;
  return { x: b.x + b.width / 2, y: b.y + b.height / 2 };
};
const left = (page: Page, n: number) => page.locator(".depth-layer").nth(n).evaluate((e) => e.getBoundingClientRect().x);

/** Waits until `read` gives the same twice, 400 ms apart. A slow machine needs longer; what never comes to rest fails. */
async function atRest<T>(page: Page, read: () => Promise<T>): Promise<T> {
  let last = await read();
  for (let i = 0; i < 20; i++) {
    await page.waitForTimeout(400);
    const now = await read();
    if (JSON.stringify(now) === JSON.stringify(last)) return now;
    last = now;
  }
  throw new Error(`it does not come to rest: ${JSON.stringify(last)}`);
}

test("layers: near ones move more than far ones, and then nothing runs", async ({ page }) => {
  await page.goto("/");
  const before = [await left(page, 0), await left(page, 1), await left(page, 2)];
  await page.mouse.move(980, 300);
  await expect.poll(async () => Math.abs((await left(page, 2)) - before[2]!)).toBeGreaterThan(1);
  const after = await atRest(page, () => Promise.all([left(page, 0), left(page, 1), left(page, 2)]));
  const [far, mid, near] = after.map((x, i) => Math.abs(x - before[i]!));
  expect(far!).toBeGreaterThan(1);
  expect(mid!).toBeGreaterThan(far! * 2);
  expect(near!).toBeGreaterThan(mid! * 1.8);
  const writes = await page.evaluate(async () => {
    let n = 0;
    const seen = new MutationObserver((m) => (n += m.length));
    seen.observe(document.getElementById("layers")!, { attributes: true });
    await new Promise((r) => setTimeout(r, 400));
    return n;
  });
  expect(writes).toBe(0);
  // No layer makes the page wider, and none can be clicked instead of the link.
  expect(await page.evaluate(() => document.scrollingElement!.scrollWidth <= innerWidth)).toBe(true);
  await page.getByRole("link", { name: "See the box" }).click();
  await expect(page).toHaveURL(/#box$/);
});

test("layers: with reduced motion nothing moves, also when it is switched on later", async ({ page }) => {
  await page.goto("/");
  await page.mouse.move(980, 300);
  await page.waitForTimeout(300);
  await page.emulateMedia({ reducedMotion: "reduce" });
  await page.waitForTimeout(100);
  const x = await left(page, 2);
  await page.mouse.move(20, 300);
  await page.waitForTimeout(300);
  expect(await left(page, 2)).toBe(x);
  expect(await page.locator("#layers").getAttribute("style")).toBeFalsy();
});

for (const [side, text] of [["Front", "Pebble"], ["Right", "420 g"], ["Back", "What is inside"], ["Left", "Made to be repaired"]] as const)
  test(`box: ${side} shows its own face, and only that one can have the focus`, async ({ page }) => {
    await page.goto("/");
    await page.getByRole("button", { name: side, exact: true }).click();
    await expect(page.getByRole("button", { name: side, exact: true })).toHaveAttribute("aria-pressed", "true");
    await atRest(page, () => page.locator(".box-body").evaluate((e) => getComputedStyle(e).transform));
    const at = await middle(page, ".box");
    expect(await page.evaluate(({ x, y }) => document.elementFromPoint(x, y)?.closest(".face")?.textContent, at)).toBe(text);
    expect(await page.locator(".face:not([inert]):not([aria-hidden])").count()).toBe(1);
  });

test("box: turned by 90 degrees it catches no click that is meant for something else", async ({ page }) => {
  await page.setViewportSize({ width: 700, height: 560 });
  await page.goto("/");
  await page.getByRole("button", { name: "Right", exact: true }).click();
  await atRest(page, () => page.locator(".box-body").evaluate((e) => getComputedStyle(e).transform));
  await page.getByRole("button", { name: "Take it apart" }).click({ timeout: 3000 }); // it stands exactly under the edge
});

test("box: it follows the pointer and comes to rest on the nearest side", async ({ page }) => {
  await page.goto("/");
  await page.locator(".box").scrollIntoViewIfNeeded();
  const { x, y } = await middle(page, ".box");
  await page.mouse.move(x, y);
  await page.mouse.down();
  await page.mouse.move(x - 150, y, { steps: 5 });
  expect(await page.locator(".box-body").evaluate((e: HTMLElement) => e.style.getPropertyValue("--turn"))).toBe("-75deg");
  await page.mouse.up();
  await expect(page.locator(".box")).toHaveAttribute("data-view", "right");
});

test("isometric: all three directions are equally long, and the names stand upright", async ({ page }) => {
  await page.goto("/");
  const flat = (s: string) => page.locator(s).evaluate((e) => {
    const b = e.getBoundingClientRect();
    return { w: b.width, h: b.height, y: b.y };
  });
  const part = await flat(".iso-part:nth-child(1)");
  // A square seen isometrically is a rhombus, √3 times as wide as high.
  expect(part.w / part.h).toBeCloseTo(Math.sqrt(3), 1);
  const gap = async () => (await flat(".iso-part:nth-child(1)")).y - (await flat(".iso-part:nth-child(2)")).y;
  const close = await gap();
  await page.getByRole("button", { name: "Take it apart" }).click();
  await atRest(page, gap);
  // 4.5 rem upwards look like 4.5 · √(2/3) rem.
  expect(await gap()).toBeCloseTo(72 * Math.sqrt(2 / 3), 0);
  expect(close).toBeCloseTo(19.2 * Math.sqrt(2 / 3), 0);
  const name = await flat(".iso-part:nth-child(1) span");
  expect(name.h).toBeLessThan(30);
  expect(name.w).toBeGreaterThan(name.h);
});

test("room: few draw calls, drawn only when something changes, and it turns only so far", async ({ page }) => {
  const errors: string[] = [];
  page.on("console", (m) => ["error", "warning"].includes(m.type()) && !/GPU stall|software/i.test(m.text()) && errors.push(m.text()));
  await page.goto("/");
  await page.locator("#diorama").scrollIntoViewIfNeeded();
  await expect(page.locator("body")).toHaveAttribute("data-room", "scene");
  expect((await page.locator(".diorama-still").boundingBox())!.width).toBe(1); // under the canvas nothing may show through
  const info = () => page.evaluate(() => (globalThis as any).__depth.room().info());
  const still = await atRest(page, info);
  expect(still.calls).toBeLessThan(20); // twice the meshes: once for the shadow

  const picture = () => page.locator("#diorama canvas").screenshot();
  const before = await picture();
  for (let i = 0; i < 4; i++) await page.getByRole("button", { name: "From the left" }).click();
  expect((await atRest(page, info)).drawn).toBeGreaterThan(still.drawn);
  const turned = await picture();
  expect(turned.equals(before)).toBe(false);
  expect(new Set(turned).size).toBeGreaterThan(50);
  await page.getByRole("button", { name: "From the left" }).click();
  await atRest(page, info);
  expect((await picture()).equals(turned)).toBe(true);
  expect(errors).toEqual([]);

  await page.evaluate(() => (globalThis as any).__depth.end());
  expect(await page.locator("canvas").count()).toBe(0);
  await expect(page.locator(".diorama-still")).toBeVisible();
});

test("room: without WebGL the still picture stays, and the page has no error", async ({ page }) => {
  const errors: string[] = [];
  page.on("pageerror", (e) => errors.push(e.message));
  await page.addInitScript(() => {
    HTMLCanvasElement.prototype.getContext = () => null;
  });
  await page.goto("/");
  await page.locator("#diorama").scrollIntoViewIfNeeded();
  await expect(page.locator("body")).toHaveAttribute("data-room", "still");
  await expect(page.locator(".diorama-still")).toBeVisible();
  expect(errors).toEqual([]);
});

test("without scripts every word is there", async ({ browser }) => {
  const context = await browser.newContext({ javaScriptEnabled: false });
  const page = await context.newPage();
  await page.goto("http://127.0.0.1:4328/");
  for (const text of ["Pebble. A lamp for the last hour.", "Battery", "A lamp on a small table"]) await expect(page.getByText(text).first()).toBeVisible();
  await context.close();
});
