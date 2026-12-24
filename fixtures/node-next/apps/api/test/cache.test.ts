import { test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import { type CacheStore, createCache } from "../src/cache.ts";
import { redisStore } from "../src/redis-store.ts";

function memory() {
  const values = new Map<string, string>();
  const ttls: number[] = [];
  const store: CacheStore = {
    get: async (key) => values.get(key) ?? null,
    set: async (key, value, ttlMs) => { values.set(key, value); ttls.push(ttlMs); },
    delete: async (key) => void values.delete(key),
  };
  return { store, values, ttls };
}
const failing = async () => { throw new Error("the cache is away"); };
const silent = { ttlMs: 1000, onError: () => {} };

test("a value is loaded once, and again after it is forgotten", async () => {
  const { store } = memory();
  let name = "old";
  let loads = 0;
  const book = createCache(store, silent)("book", 1, async (id) => (loads++, { id, name }));
  assert.deepEqual([await book.get(1), await book.get(1), loads], [{ id: 1, name }, { id: 1, name }, 1]);
  name = "new";
  await book.forget(1);
  assert.equal((await book.get(1)).name, "new");
});

test("a hundred requests at the same moment are one load", async () => {
  let loads = 0;
  const book = createCache(memory().store, silent)("book", 1, async () => { loads++; await sleep(20); return "x"; });
  const got = await Promise.all(Array.from({ length: 100 }, () => book.get(1)));
  assert.deepEqual([loads, new Set(got).size], [1, 1]);
});

test("without the cache the answer still comes, and somebody hears about it", async () => {
  const errors: unknown[] = [];
  const book = createCache({ get: failing, set: failing, delete: failing }, { ttlMs: 1000, onError: (e) => errors.push(e) })("book", 1, async () => "x");
  assert.equal(await book.get(1), "x");
  await book.forget(1);
  assert.equal(errors.length, 3);
});

test("an error is not stored, and the next request tries again", async () => {
  const { store, values } = memory();
  let failures = 1;
  const book = createCache(store, silent)("book", 1, async () => { if (failures-- > 0) throw new Error("database"); return "x"; });
  await assert.rejects(book.get(1));
  assert.equal(values.size, 0);
  assert.equal(await book.get(1), "x");
});

test("a change during a load does not leave the old value in the cache", async () => {
  const { store, values } = memory();
  let release = () => {};
  const book = createCache(store, silent)("book", 1, () => new Promise<string>((resolve) => (release = () => resolve("old"))));
  const slow = book.get(1);
  await sleep(5);
  await book.forget(1);
  release();
  assert.equal(await slow, "old");
  assert.equal(values.size, 0);
});

test("keys keep users, parts and versions apart", async () => {
  const { store, values } = memory();
  const cached = createCache(store, silent);
  const load = async (...parts: (string | number)[]) => parts.join("|");
  assert.equal(await cached("orders", 1, load).get("ada", "open"), "ada|open");
  assert.equal(await cached("orders", 1, load).get("bob", "open"), "bob|open");
  await cached("orders", 1, load).get("a:b", "c");
  await cached("orders", 1, load).get("a", "b:c");
  await cached("orders", 2, load).get("ada", "open");
  assert.equal(values.size, 5);
});

test("values stored together do not expire together", async () => {
  const { store, ttls } = memory();
  let next = 0;
  const book = createCache(store, { ...silent, random: () => next++ })("book", 1, async () => "x");
  await book.get(1);
  await book.get(2);
  assert.deepEqual(ttls, [1000, 800]);
});

test("Redis: values expire, and a server that is away costs a moment, not the request", async () => {
  assert.ok(process.env.REDIS_URL, "REDIS_URL is not set");
  const here = await redisStore(process.env.REDIS_URL, () => {});
  const key = `test:${crypto.randomUUID()}`;
  for (let i = 0; i < 50 && !(await here.set(key, "x", 100).then(() => true, () => false)); i++) await sleep(20); // connecting
  assert.equal(await here.get(key), "x");
  await sleep(150);
  assert.equal(await here.get(key), null);
  await here.close();

  const errors: unknown[] = [];
  const away = await redisStore("redis://127.0.0.1:1", (e) => errors.push(e));
  const started = Date.now();
  assert.equal(await createCache(away, silent)("book", 1, async () => "x").get(1), "x");
  assert.ok(Date.now() - started < 1000);
  await sleep(50);
  assert.ok(errors.length > 0);
  await away.close();
});
