/** @jest-environment node */
import { memoryDb } from "../../test/sqlite";
import { TaskStore, type Change, type Verdict } from "./tasks";

class Later extends Error {}
class Never extends Error {}
class Over extends Error {}
const judge = (e: unknown): Verdict => (e instanceof Never ? "never" : e instanceof Over ? "stop" : "later");

function world() {
  let [time, n] = [0, 0];
  const server = { saved: new Map<string, Change>(), keys: [] as string[], feed: [] as Change[], fail: [] as (Error | null)[], afterSave: null as Error | null };
  const remote = {
    push: async (key: string, c: Change) => {
      const err = server.fail.shift();
      if (err) throw err;
      if (!server.keys.includes(key)) server.saved.set(c.id, c);
      server.keys.push(key);
      if (server.afterSave) { const e = server.afterSave; server.afterSave = null; throw e; }
    },
    pull: async (cursor: string | null) => {
      const from = Number(cursor ?? 0);
      const changes = server.feed.slice(from, from + 2);
      return { changes, cursor: String(from + changes.length), more: from + changes.length < server.feed.length };
    },
  };
  const db = memoryDb();
  return { server, db, remote, store: new TaskStore(db, remote, judge, () => `id-${++n}`, () => time), pass: (ms: number) => (time += ms) };
}
const titles = async (s: TaskStore) => (await s.list()).map((t) => `${t.title}:${t.state}`);

test("a change is visible at once and is sent later, in order, with the same key on every attempt", async () => {
  const w = world();
  await w.store.add("Buy milk");
  await w.store.add("Call Ada");
  expect(await titles(w.store)).toEqual(["Buy milk:waiting", "Call Ada:waiting"]);
  w.server.afterSave = new Later(); // the server saved it, but the answer was lost
  await w.store.sync();
  expect(await w.store.waiting()).toBe(2);
  await w.store.sync();
  expect(w.server.keys).toHaveLength(1); // the backoff holds
  w.pass(1000);
  await w.store.sync();
  expect(w.server.keys).toEqual(["id-2", "id-2", "id-4"]);
  expect(await titles(w.store)).toEqual(["Buy milk:synced", "Call Ada:synced"]);
});

test("a refused change is shown and holds back its own task only; the next edit replaces it", async () => {
  const w = world();
  await w.store.add("Too long");
  const task = (await w.store.list())[0]!;
  await w.store.setDone(task, true);
  await w.store.add("Fine");
  w.server.fail = [new Never()];
  await w.store.sync();
  expect(await titles(w.store)).toEqual(["Too long:refused", "Fine:synced"]);
  await w.store.remove(task);
  await w.store.sync();
  expect(w.server.saved.get(task.id)?.deleted).toBe(true);
  expect(await titles(w.store)).toEqual(["Fine:synced"]);
});

test("changes from the server arrive page by page and do not overwrite what still waits", async () => {
  const w = world();
  await w.store.add("Mine");
  const id = (await w.store.list())[0]!.id;
  const other = (n: number, over: Partial<Change> = {}): Change => ({ id: `s-${n}`, title: `Server ${n}`, done: false, deleted: false, ...over });
  w.server.feed = [other(1), { id, title: "Theirs", done: false, deleted: false }, other(2), other(1, { deleted: true })];
  w.server.fail = [new Later()];
  await w.store.sync(); // the push fails, so nothing is fetched
  expect(await titles(w.store)).toEqual(["Mine:waiting"]);
  await w.store.retryNow();
  expect(await titles(w.store)).toEqual(["Theirs:synced", "Server 2:synced"]);
});

test("a change that is made while its task is being fetched keeps the person's version", async () => {
  const w = world();
  w.server.feed = [{ id: "s-1", title: "Old", done: false, deleted: false }];
  await w.store.sync();
  const task = (await w.store.list())[0]!;
  w.server.fail = [new Over()];
  await w.store.setDone(task, true);
  w.server.feed.push({ id: "s-1", title: "Newer on the server", done: false, deleted: false });
  await w.store.sync();
  expect((await w.store.list())[0]).toMatchObject({ title: "Old", done: true, state: "waiting" });
});

test("when the session is over nothing is counted as an attempt, and two syncs do not send twice", async () => {
  const w = world();
  await w.store.add("One");
  w.server.fail = [new Over()];
  await w.store.sync();
  expect(await w.db.all("SELECT attempts, next_at FROM outbox")).toEqual([{ attempts: 0, next_at: 0 }]);
  await Promise.all([w.store.sync(), w.store.sync(), w.store.sync()]);
  expect(w.server.keys).toHaveLength(1);
});

test("sign-out leaves nothing for the next person", async () => {
  const w = world();
  await w.store.add("Private");
  await w.store.wipe();
  expect([await w.store.list(), await w.store.waiting()]).toEqual([[], 0]);
});

test("the server ends the session during a sync: the data is wiped, and an answer on its way is not written back", async () => {
  const w = world();
  await w.store.add("Private");
  w.server.feed = [{ id: "s-1", title: "Also private", done: false, deleted: false }];
  const pull = w.remote.pull;
  // The session's end wipes the store from inside the request, as src/app-state.ts wires it.
  w.remote.pull = async (cursor) => {
    const page = await pull(cursor);
    await w.store.wipe();
    return page;
  };
  await w.store.sync();
  expect([await w.store.list(), await w.store.waiting()]).toEqual([[], 0]);
  expect(await w.db.all("SELECT * FROM meta")).toEqual([]);
});
