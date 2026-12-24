import { fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { ApiError } from "../src/api.ts";
import { ErrorBoundary } from "../src/error-boundary.tsx";
import { scrub, scrubText } from "../src/scrub.ts";

const DSN = "https://publickey@errors.example.com/1";
let sent: string[];
let asked: string[];
beforeEach(() => {
  vi.resetModules(); // reports start once per page
  sent = [];
  asked = [];
  vi.stubGlobal("fetch", vi.fn(async (url: string, init: RequestInit) => {
    asked.push(url);
    sent.push(String(init.body));
    return new Response("{}");
  }));
});
afterEach(() => vi.unstubAllGlobals());
const load = () => import("../src/error-reports.ts");
const arrived = (count: number) => vi.waitFor(() => expect(sent.length).toBe(count));
const events = () => sent.map((body) => JSON.parse(body.split("\n")[2]!));

test("texts lose addresses, tokens, queries and long numbers, and keep what helps", () => {
  expect(scrubText("GET https://a.example/orders?q=ada failed for ada@example.com")).toBe("GET https://a.example/orders failed for [email]");
  expect(scrubText("/reset#token=abc, Bearer abc.def and ada%40example.com")).toBe("/reset [credential] and [email]");
  expect(scrubText("card 4111 1111 1111 1111, line 42 of 1280 in http://a.example/x.js:1:2345")).toBe("card [number], line 42 of 1280 in http://a.example/x.js:1:2345");
  expect(scrub({ release: "web@1.0.0", tags: { by: "ada@example.com" }, user: { id: "u1", email: "x" } })).toEqual({ release: "web@1.0.0", tags: { by: "[email]" }, user: { id: "u1" } });
});

test("without an address nothing is loaded or sent", async () => {
  const { startErrorReports, reportError } = await load();
  await startErrorReports({ dsn: undefined, release: "web@1" });
  reportError(new Error("x"));
  expect(sent).toEqual([]);
});

test("an error before the SDK is there is sent too, to this site, without personal data", async () => {
  const { startErrorReports, reportError } = await load();
  history.replaceState(null, "", "/orders?customer=ada@example.com");
  vi.spyOn(console, "log").mockImplementation(() => {});
  console.log("typed: ada@example.com");
  const started = startErrorReports({ dsn: DSN, release: "web@1.0.0" });
  window.dispatchEvent(new ErrorEvent("error", { error: new Error("early, for ada@example.com") }));
  await started;
  reportError(new Error("later"));
  await arrived(2);
  expect(events().map((e) => e.exception.values[0].value)).toEqual(["early, for [email]", "later"]);
  expect(asked).toEqual(["/error-reports", "/error-reports"]);
  expect(sent.join()).not.toMatch(/ada(?:@|%40)|customer=|typed/); // not just "ada": an id in the report may hold it
  const [event] = events();
  expect(event.release).toBe("web@1.0.0");
  expect(JSON.parse(sent[0]!.split("\n")[0]!).trace.release).toBe("web@1.0.0"); // the message's header names it too
  expect(event.request.headers).toEqual({ "User-Agent": navigator.userAgent });
  expect(event.contexts?.culture).toBeUndefined();
});

test("what the screen already explains is not reported, a changed contract is", async () => {
  const { startErrorReports, reportError } = await load();
  await startErrorReports({ dsn: DSN, release: "web@1" });
  const { ApiError: Loaded } = await import("../src/api.ts"); // the module was loaded again for this test
  for (const [status, code] of [[0, "offline"], [401, "signed-out"], [422, "invalid"]] as const) reportError(new Loaded(status, code));
  reportError(new DOMException("gone", "AbortError"));
  reportError(new Loaded(200, "contract"));
  reportError(new Loaded(502, "unexpected"));
  await arrived(2);
  expect(events().map((e) => e.exception.values[0].value)).toEqual(["200 contract", "502 unexpected"]);
});

test("an error in a loop stops after 20 reports", async () => {
  const { startErrorReports, reportError } = await load();
  await startErrorReports({ dsn: DSN, release: "web@1" });
  for (let i = 0; i < 50; i++) reportError(new Error(`loop ${"x".repeat(i)}`));
  await arrived(20);
  await new Promise((r) => setTimeout(r, 50));
  expect(sent.length).toBe(20);
});

test("a part that fails leaves the rest of the page, and can be tried again", () => {
  vi.spyOn(console, "error").mockImplementation(() => {}); // React logs what the boundary caught
  let broken = true;
  const Part = () => {
    if (broken) throw new ApiError(200, "contract");
    return <p>Orders</p>;
  };
  render(<><p>Menu</p><ErrorBoundary><Part /></ErrorBoundary></>);
  expect(screen.getByText("Menu")).toBeTruthy();
  expect(screen.getByRole("alert").textContent).toContain("has a problem");
  broken = false;
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  expect(screen.getByText("Orders")).toBeTruthy();
});
