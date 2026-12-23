import { expect, test, vi } from "vitest";
import { z } from "zod";
import { api, ApiError } from "../src/api.ts";
import { type Channel, createSession } from "../src/session.ts";

/** Tabs of one browser. */
function tabs(count: number) {
  const channels: Channel[] = Array.from({ length: count }, () => ({
    onmessage: null,
    postMessage(message) {
      for (const c of channels) if (c !== this) c.onmessage?.({ data: message } as MessageEvent);
    },
  }));
  return channels.map((channel, i) => {
    const page = { path: () => `/orders?page=${i}`, load: vi.fn(), reload: vi.fn(), onRestore: vi.fn() };
    return { page, session: createSession(page, channel) };
  });
}

test("sign-out leaves in every tab, but only when the server ended the session", async () => {
  const [a, b] = tabs(2);
  await expect(a!.session.signOut(() => Promise.reject(new Error("offline")))).rejects.toThrow("offline");
  expect([a!.page.load.mock.calls.length, b!.page.load.mock.calls.length]).toEqual([0, 0]);
  await a!.session.signOut(async () => {});
  expect(a!.page.load).toHaveBeenCalledWith("/sign-in");
  expect(b!.page.load).toHaveBeenCalledWith("/sign-in");
});

test("a tab of another user is loaded again, a tab of the same user is not", () => {
  const [a, b, fresh] = tabs(3);
  a!.session.started("ada");
  b!.session.started("ada");
  expect(a!.page.reload).not.toHaveBeenCalled();
  b!.session.started("bob");
  expect(a!.page.reload).toHaveBeenCalledTimes(1);
  expect(fresh!.page.reload).not.toHaveBeenCalled();
});

test("an expired session comes back to the same page; a page from the back/forward cache is loaded again", () => {
  const [a, b] = tabs(2);
  a!.session.expired();
  expect(a!.page.load).toHaveBeenCalledWith("/sign-in?return=%2Forders%3Fpage%3D0");
  expect(b!.page.load).not.toHaveBeenCalled();
  b!.page.onRestore.mock.calls[0]![0]();
  expect(b!.page.reload).toHaveBeenCalled();
});

test("every failure of a request becomes one kind of error, except when the caller went away", async () => {
  const answer = (response: () => Promise<Response>) => vi.stubGlobal("fetch", vi.fn(response));
  const call = (init = {}) => api("/x", { schema: z.object({ id: z.string() }), ...init }).then((v) => v, (e: unknown) => e);
  answer(async () => new Response('{"id":"1","more":true}'));
  expect(await call()).toEqual({ id: "1" });
  answer(async () => new Response(null, { status: 204 }));
  expect(await api("/x", { method: "DELETE", schema: z.undefined() })).toBeUndefined();
  for (const [response, status, code] of [
    [async () => new Response("<html>", { status: 502 }), 502, "unexpected"],
    [async () => new Response('{"title":"Taken","code":"taken"}', { status: 409 }), 409, "taken"],
    [async () => new Response("<html>sign in to the hotel network</html>"), 200, "contract"],
    [async () => Promise.reject(new TypeError("failed")), 0, "offline"],
  ] as const) {
    answer(response);
    const error = await call();
    expect(error).toBeInstanceOf(ApiError);
    expect(error).toMatchObject({ status, code });
  }
  vi.stubGlobal("fetch", (_: string, { signal }: RequestInit) => new Promise((_ok, no) => signal!.addEventListener("abort", () => no(signal!.reason))));
  expect(await call({ timeoutMs: 20 })).toMatchObject({ status: 0, code: "timeout" });
  const gone = new AbortController();
  const waiting = call({ signal: gone.signal });
  gone.abort();
  expect(await waiting).not.toBeInstanceOf(ApiError);
});
