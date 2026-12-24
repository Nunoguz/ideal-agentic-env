// The screens as a person uses them. Only `fetch` is replaced.
import { QueryClientProvider } from "@tanstack/react-query";
import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import type { ReactNode } from "react";
import { afterEach, beforeEach, expect, test, vi } from "vitest";
import { OrderForm } from "../src/order-form.tsx";
import { OrdersScreen } from "../src/orders-screen.tsx";
import { createQueryClient } from "../src/queries.ts";

type Call = { url: string; method: string; headers: Record<string, string>; signal: AbortSignal };
let calls: Call[];
let answer: (call: Call) => Response | Promise<Response>;
const signedOut = vi.fn();
const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status });
const list = (...items: string[]) => json({ items: items.map((item, i) => ({ id: `${item}-${i}`, item, status: "open" })), total: items.length });

beforeEach(() => {
  calls = [];
  signedOut.mockReset();
  vi.stubGlobal("fetch", (url: string, init: RequestInit) => {
    const call = { url, method: init.method!, headers: init.headers as Record<string, string>, signal: init.signal! };
    calls.push(call);
    return new Promise<Response>((resolve, reject) => {
      call.signal.addEventListener("abort", () => reject(call.signal.reason));
      Promise.resolve(answer(call)).then(resolve, reject);
    });
  });
});
afterEach(() => {
  cleanup();
  vi.useRealTimers();
});

function show(ui: ReactNode, client = createQueryClient(signedOut)) {
  const wrap = (node: ReactNode) => <QueryClientProvider client={client}>{node}</QueryClientProvider>;
  const view = render(wrap(ui));
  return { client, update: (node: ReactNode) => view.rerender(wrap(node)) };
}
const open = { status: "open", page: 1 } as const;
const posts = () => calls.filter((c) => c.method === "POST");

test("a list: loading, then the rows", async () => {
  answer = () => list("lamp", "chair");
  show(<OrdersScreen filter={open} />);
  expect(screen.getByRole("status").textContent).toBe("Loading orders…");
  expect((await screen.findAllByRole("listitem")).map((li) => li.textContent)).toEqual(["lamp", "chair"]);
  expect(calls[0]!.url).toBe("/orders?status=open&page=1");
});

test("a list: a refusal that can be tried again, then an empty list", async () => {
  answer = () => json({ title: "no" }, 403);
  show(<OrdersScreen filter={open} />);
  expect((await screen.findByRole("alert")).textContent).toMatch(/could not be loaded/);
  expect(calls.length, "a refusal is not repeated").toBe(1);
  answer = () => list();
  fireEvent.click(screen.getByRole("button", { name: "Try again" }));
  await screen.findByText(/No open orders/);
});

test("a failure of the server is tried three times, an answer that breaks the contract once", async () => {
  vi.useFakeTimers({ shouldAdvanceTime: true, advanceTimeDelta: 200 });
  answer = () => new Response("<html>Bad gateway</html>", { status: 502 });
  show(<OrdersScreen filter={open} />);
  await screen.findByRole("alert", {}, { timeout: 5000 });
  expect(calls.length).toBe(3);
  cleanup();
  calls = [];
  answer = () => json({ orders: [] });
  show(<OrdersScreen filter={open} />);
  await screen.findByRole("alert");
  expect(calls.length).toBe(1);
});

test("the answer to an older filter never replaces the newer one, and its request is cancelled", async () => {
  let slow!: (response: Response) => void;
  answer = (call) => (call.url.includes("page=1") ? new Promise((resolve) => (slow = resolve)) : list("page two"));
  const { update } = show(<OrdersScreen filter={open} />);
  await waitFor(() => expect(calls.length).toBe(1));
  update(<OrdersScreen filter={{ ...open, page: 2 }} />);
  await screen.findByText("page two");
  expect(calls[0]!.signal.aborted).toBe(true);
  await act(async () => slow(list("page one")));
  expect(screen.queryByText("page one")).toBeNull();
});

test("when a refresh fails the old rows stay, with a note", async () => {
  answer = () => list("lamp");
  const { client } = show(<OrdersScreen filter={open} />);
  await screen.findByText("lamp");
  answer = () => json({ title: "no" }, 403);
  await act(() => client.refetchQueries());
  await screen.findByText(/may be old/);
  expect(screen.getByText("lamp")).toBeTruthy();
});

test("a lost session leads to sign-in only when nothing is on the screen", async () => {
  answer = () => json({ title: "Sign in" }, 401);
  show(<OrdersScreen filter={open} />);
  await waitFor(() => expect(signedOut).toHaveBeenCalledTimes(1));
  cleanup();
  answer = () => list("lamp");
  const { client } = show(<OrdersScreen filter={open} />);
  await screen.findByText("lamp");
  answer = () => json({ title: "Sign in" }, 401);
  await act(() => client.refetchQueries());
  await screen.findByRole("link", { name: "Sign in again" });
  expect(signedOut).toHaveBeenCalledTimes(1);
});

const item = () => screen.getByLabelText<HTMLInputElement>("Item");
const size = () => screen.getByLabelText<HTMLSelectElement>("Size");
const button = () => screen.getByRole("button");
function fill(text: string) {
  fireEvent.change(item(), { target: { value: text } });
  fireEvent.change(size(), { target: { value: "large" } });
}
const send = () => fireEvent.click(button());
const describedBy = (field: HTMLElement) => document.getElementById(field.getAttribute("aria-describedby") ?? "")?.textContent;

test("a form: what is wrong stands at the field, the focus goes there, and the input stays", async () => {
  show(<OrderForm />);
  fill("x".repeat(101));
  send();
  await waitFor(() => expect(describedBy(item())).toBe("Use at most 100 characters."));
  await waitFor(() => expect(document.activeElement).toBe(item())); // an effect moves the focus after the message is there
  expect([item().value.length, size().value]).toEqual([101, "large"]);
  expect(calls.length).toBe(0);
  answer = () => json({ title: "Invalid", code: "invalid", errors: { item: "sold-out", secret_column: "x" } }, 422);
  fill("lamp");
  send();
  await waitFor(() => expect(describedBy(item())).toBe("This item is sold out. Choose another one."));
  expect([item().value, size().value]).toEqual(["lamp", "large"]);
  expect(document.body.textContent).not.toContain("secret_column");
  answer = () => json({ title: "Invalid", errors: { secret_column: "x" } }, 422);
  send();
  await screen.findByText("The order was not saved. Try again.");
});

test("a form: two clicks send one request, and the list is loaded again", async () => {
  let done!: (response: Response) => void;
  answer = (call) => (call.method === "GET" ? list("lamp") : new Promise((resolve) => (done = resolve)));
  show(<><OrderForm /><OrdersScreen filter={open} /></>);
  await screen.findByText("lamp");
  fill("chair");
  send();
  send();
  fireEvent.submit(document.querySelector("form")!);
  await waitFor(() => expect(button().textContent).toBe("Saving…"));
  send();
  answer = () => list("lamp", "chair");
  await act(async () => done(json({ id: "1" }, 201)));
  await screen.findByText("Order created.");
  await screen.findByText("chair");
  expect(posts().length).toBe(1);
  expect(item().value).toBe("");
});

test("a form: sending again after a timeout uses the same key, other content a new one", async () => {
  answer = () => Promise.reject(new TypeError("network"));
  show(<OrderForm />);
  fill("lamp");
  send();
  await screen.findByText(/created only once/);
  expect([item().value, size().value]).toEqual(["lamp", "large"]);
  send();
  await waitFor(() => expect(posts().length).toBe(2));
  await waitFor(() => expect(button().textContent).toBe("Create order"));
  fill("chair");
  answer = () => json({ id: "1" }, 201);
  send();
  await screen.findByText("Order created.");
  fill("chair");
  send();
  await waitFor(() => expect(posts().length).toBe(4));
  const keys = posts().map((c) => c.headers["idempotency-key"]);
  expect(keys[1]).toBe(keys[0]);
  expect(new Set(keys).size).toBe(3);
});

test("a form: a lost session keeps what was typed", async () => {
  answer = () => json({ title: "Sign in" }, 401);
  show(<OrderForm />);
  fill("lamp");
  send();
  await screen.findByText(/session has ended/);
  expect(item().value).toBe("lamp");
  expect(signedOut).not.toHaveBeenCalled();
});
