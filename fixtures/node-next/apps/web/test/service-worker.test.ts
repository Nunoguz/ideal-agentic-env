import { expect, test, vi } from "vitest";
import { startServiceWorker } from "../src/service-worker.ts";

class Fake extends EventTarget {
  [key: string]: unknown;
  constructor(fields: Record<string, unknown> = {}) {
    super();
    Object.entries(fields).forEach(([k, v]) => (this[k] = v));
  }
}
const setup = (registration: Record<string, unknown>, controller: unknown) => {
  const reg = new Fake({ waiting: null, installing: null, update: vi.fn(async () => {}), ...registration });
  const workers = new Fake({ controller, register: vi.fn(async () => reg) });
  const page = new Fake({ visibilityState: "visible" });
  const updates: (() => void)[] = [];
  const reload = vi.fn();
  const start = () => startServiceWorker((apply) => updates.push(apply), { workers: workers as unknown as ServiceWorkerContainer, page: page as unknown as Document, reload });
  return { reg, workers, page, updates, reload, start };
};
const worker = () => new Fake({ state: "installing", postMessage: vi.fn() });
function installed(s: ReturnType<typeof setup>, w: Fake) {
  s.reg.installing = w;
  s.reg.dispatchEvent(new Event("updatefound"));
  w.state = "installed";
  w.dispatchEvent(new Event("statechange"));
}

test("the first visit offers nothing and does not reload", async () => {
  const s = setup({}, null);
  await s.start();
  installed(s, worker());
  s.workers.dispatchEvent(new Event("controllerchange"));
  expect([s.updates.length, s.reload.mock.calls.length]).toEqual([0, 0]);
});

test("a new version waits for the person; only the tab that agreed reloads", async () => {
  const [a, b] = [setup({}, {}), setup({}, {})];
  for (const s of [a, b]) await s.start();
  const w = worker();
  installed(a, w);
  installed(b, w);
  expect(w.postMessage).not.toHaveBeenCalled();
  a.updates[0]!();
  expect(w.postMessage).toHaveBeenCalledWith("skip-waiting");
  for (const s of [a, b]) s.workers.dispatchEvent(new Event("controllerchange"));
  expect([a.reload.mock.calls.length, b.reload.mock.calls.length]).toEqual([1, 0]);
});

test("a version that waits since the last visit is offered at once; coming back asks for a newer one", async () => {
  const s = setup({ waiting: worker() }, {});
  await s.start();
  expect(s.updates.length).toBe(1);
  s.page.dispatchEvent(new Event("visibilitychange"));
  expect(s.reg.update).toHaveBeenCalledTimes(1);
});

test("a browser without workers, or one that refuses, changes nothing", async () => {
  await startServiceWorker(() => expect.unreachable(), { workers: undefined });
  const s = setup({}, null);
  s.workers.register = vi.fn(async () => Promise.reject(new Error("insecure")));
  await s.start();
});
