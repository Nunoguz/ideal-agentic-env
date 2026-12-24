import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, expect, test, vi } from "vitest";
import { type Choice, type ConsentRules, createConsent, type Page } from "../src/consent.ts";
import { ConsentNotice } from "../src/consent-notice.tsx";

afterEach(cleanup);
const RULES: ConsentRules = { version: "1", purposes: ["statistics", "marketing"], askAgainAfterDays: 180, traces: { statistics: ["_stats"], marketing: ["_ad"] } };

/** A browser that keeps cookies per name and domain, as a real one does. */
function browser() {
  const jar = new Map<string, string>();
  let time = Date.parse("2026-12-24T10:00:00Z");
  const reload = vi.fn<() => void>();
  const page: Page = {
    get cookie() { return [...jar].map(([k, v]) => `${k.split("@")[0]}=${v}`).join("; "); },
    set cookie(text: string) {
      const [pair, ...attributes] = text.split("; ");
      const [name, value] = pair!.split("=") as [string, string];
      const key = `${name}@${attributes.find((a) => a.startsWith("domain="))?.slice(7) ?? ""}`;
      if (attributes.includes("max-age=0")) jar.delete(key);
      else jar.set(key, value);
    },
    storage: [localStorage],
    hostname: "shop.example.com",
    reload,
    now: () => new Date(time),
  };
  return { page, jar, pass: (days: number) => (time += days * 86_400_000) };
}

test("nothing starts before an answer; a yes starts only its purpose, once, and is remembered", () => {
  const { page } = browser();
  const consent = createConsent(RULES, page);
  const [statistics, marketing] = [vi.fn(), vi.fn()];
  consent.whenAllowed("statistics", statistics);
  consent.whenAllowed("marketing", marketing);
  expect([consent.choice(), statistics.mock.calls.length, marketing.mock.calls.length]).toEqual([null, 0, 0]);
  consent.decide(["statistics"]);
  consent.decide(["statistics"]);
  expect([statistics.mock.calls.length, marketing.mock.calls.length]).toEqual([1, 0]);
  const next = createConsent(RULES, page);
  const again = vi.fn();
  next.whenAllowed("statistics", again);
  expect(again).toHaveBeenCalledTimes(1);
  expect(next.allows("marketing")).toBe(false);
});

test("a no is kept too: the next page does not ask again", () => {
  const { page } = browser();
  createConsent(RULES, page).decide([]);
  expect(createConsent(RULES, page).choice()).toMatchObject({ granted: [] });
  expect(page.reload).not.toHaveBeenCalled();
});

test("withdrawing removes what the purpose left, on parent domains too, and loads the page without it", () => {
  const { page, jar } = browser();
  const consent = createConsent(RULES, page);
  consent.whenAllowed("statistics", () => {
    page.cookie = "_stats_id=1; domain=example.com";
    page.cookie = "_stats_here=1";
    localStorage.setItem("_stats_queue", "x");
  });
  page.cookie = "session=abc";
  consent.decide(["statistics"]);
  expect(page.cookie).toContain("_stats_id");
  consent.decide([]);
  expect([...jar.keys()].sort()).toEqual(["consent@", "session@"]);
  expect(localStorage.getItem("_stats_queue")).toBeNull();
  expect(page.reload).toHaveBeenCalledTimes(1);
});

test("asks again with a new version, after the period, and when the cookie is damaged or from the future", () => {
  const { page, pass } = browser();
  createConsent(RULES, page).decide(["statistics"]);
  expect(createConsent({ ...RULES, version: "2" }, page).choice()).toBeNull();
  pass(-1);
  expect(createConsent(RULES, page).choice()).toBeNull();
  pass(182);
  expect(createConsent(RULES, page).choice()).toBeNull();
  page.cookie = "consent=%7Bbroken";
  expect(createConsent(RULES, page).choice()).toBeNull();
});

test("the choice goes to the server as proof, and holds when the server does not answer", async () => {
  const { page } = browser();
  const sent: Choice[] = [];
  const consent = createConsent(RULES, page, async (choice) => (sent.push(choice), Promise.reject(new Error("offline"))));
  consent.decide(["marketing"]);
  expect(sent).toEqual([{ version: "1", at: "2026-12-24T10:00:00.000Z", granted: ["marketing"] }]);
  expect(consent.allows("marketing")).toBe(true);
});

test("the question: nothing is ticked, reject takes one click, and the settings stay reachable", () => {
  const consent = createConsent(RULES, browser().page);
  render(<ConsentNotice consent={consent} purposes={RULES.purposes} />);
  expect(screen.getAllByRole<HTMLInputElement>("checkbox").map((c) => c.checked)).toEqual([false, false]);
  const [reject, accept] = [screen.getByRole("button", { name: "Reject all" }), screen.getByRole("button", { name: "Accept all" })];
  expect(reject.className).toBe(accept.className);
  fireEvent.click(reject);
  expect(consent.choice()?.granted).toEqual([]);
  fireEvent.click(screen.getByRole("button", { name: "Cookie settings" }));
  fireEvent.click(screen.getByLabelText("Statistics"));
  fireEvent.click(screen.getByRole("button", { name: "Save my choice" }));
  expect(consent.choice()?.granted).toEqual(["statistics"]);
});
