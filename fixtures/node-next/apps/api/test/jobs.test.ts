// Background jobs against a real PostgreSQL: what happens when things fail, stop in the middle, and run in parallel.
import { after, before, beforeEach, test } from "node:test";
import assert from "node:assert/strict";
import { setTimeout as sleep } from "node:timers/promises";
import type pg from "pg";
import { createWorker, enqueue, type Handler, type Job, type JobOptions, PermanentError, retryDelayMs } from "../src/jobs.ts";
import type { Query } from "../src/once.ts";
import { pgTransaction } from "../src/pg-transaction.ts";
import { testDatabase } from "./database.ts";

let pool: pg.Pool;
let query: Query;
const dead: Job[] = [];
before(async () => {
  pool = await testDatabase("jobs");
  query = (sql, params) => pool.query(sql, params).then((r) => r.rows);
});
after(() => pool?.end());
beforeEach(async () => {
  dead.length = 0;
  await pool.query("TRUNCATE jobs");
});

const worker = (handler: Handler, options: Partial<JobOptions> = {}) =>
  createWorker(query, { mail: handler }, { timeoutMs: 1000, maxAttempts: 3, concurrency: 5, onDead: (job) => dead.push(job), ...options });
const row = async () => (await pool.query("SELECT *, run_at > CURRENT_TIMESTAMP AS later FROM jobs")).rows[0];
const makeDue = () => pool.query("UPDATE jobs SET run_at = CURRENT_TIMESTAMP - interval '1 second' WHERE finished_at IS NULL");

test("a job exists only when the transaction that asked for it was committed", async () => {
  const transaction = pgTransaction(pool);
  await assert.rejects(transaction(async (q) => {
    await enqueue(q, "mail", { orderId: 1 });
    throw new Error("the order was refused");
  }));
  assert.equal(await row(), undefined);
  await transaction((q) => enqueue(q, "mail", { orderId: 1 }));
  const seen: unknown[] = [];
  assert.equal(await worker(async (job) => void seen.push(job.payload)).runDue(), 1);
  assert.deepEqual(seen, [{ orderId: 1 }]);
  assert.equal(await worker(async () => {}).runDue(), 0, "a finished job does not run again");
});

test("several workers share the jobs, and each job runs once", async () => {
  for (let i = 0; i < 40; i++) await enqueue(query, "mail", { i });
  const seen: number[] = [];
  const one = async () => {
    const w = worker(async (job) => { await sleep(5); seen.push((job.payload as { i: number }).i); });
    while (await w.runDue());
  };
  await Promise.all([one(), one(), one(), one()]);
  assert.deepEqual(seen.sort((a, b) => a - b), Array.from({ length: 40 }, (_, i) => i));
});

test("a failed job waits, tries again, and is given up in the end", async () => {
  await enqueue(query, "mail", {});
  let runs = 0;
  const w = worker(async () => { runs++; throw new Error("the mail server is away"); });
  await w.runDue();
  assert.equal(await w.runDue(), 0, "not at once");
  assert.equal((await row()).last_error, "Error: the mail server is away");
  await makeDue();
  await w.runDue();
  assert.equal(dead.length, 0);
  await makeDue();
  await w.runDue();
  assert.equal(dead.length, 1);
  await makeDue();
  assert.equal(await w.runDue(), 0);
  assert.equal(runs, 3);
  assert.ok((await row()).dead_at);
});

test("the wait grows, has a limit, and differs between jobs", () => {
  assert.deepEqual([1, 2, 3, 20].map((n) => retryDelayMs(n, () => 0)), [10_000, 20_000, 40_000, 3_600_000]);
  assert.equal(retryDelayMs(1, () => 1), 5_000);
});

test("an error that another try cannot repair ends the job at once", async () => {
  await enqueue(query, "mail", {});
  await worker(async () => { throw new PermanentError("the user is gone"); }).runDue();
  assert.equal(dead.length, 1);
});

test("a worker that died loses its job to another one after the lease", async () => {
  await enqueue(query, "mail", {});
  await pool.query("UPDATE jobs SET attempts = 1, run_at = CURRENT_TIMESTAMP + interval '300 milliseconds'"); // taken, and then killed
  let runs = 0;
  const w = worker(async () => void runs++);
  assert.equal(await w.runDue(), 0);
  await sleep(350);
  assert.equal(await w.runDue(), 1);
  assert.equal(runs, 1);
});

test("a job that kills its worker every time is given up without another run", async () => {
  await enqueue(query, "mail", {});
  await pool.query("UPDATE jobs SET attempts = 3");
  let runs = 0;
  await worker(async () => void runs++).runDue();
  assert.deepEqual([runs, dead.length], [0, 1]);
});

test("a handler that hangs is cut off, and its late end changes nothing", async () => {
  await enqueue(query, "mail", {});
  let aborted = false;
  let release = () => {};
  const w = worker((_, signal) => { signal.addEventListener("abort", () => (aborted = true)); return new Promise((resolve) => (release = resolve)); }, { timeoutMs: 50 });
  await w.runDue();
  assert.equal(aborted, true);
  release();
  await sleep(20);
  const { finished_at, later } = await row();
  assert.deepEqual([finished_at, later], [null, true]);
});

test("a worker whose lease has ended cannot close the newer attempt", async () => {
  await enqueue(query, "mail", {});
  await worker(async () => void (await pool.query("UPDATE jobs SET attempts = attempts + 1"))).runDue(); // meanwhile another worker took it
  assert.equal((await row()).finished_at, null);
});

test("a planned job runs at its time, and once however often it is planned", async () => {
  const runAt = new Date(Date.now() + 60_000);
  await Promise.all([1, 2, 3].map(() => enqueue(query, "mail", {}, { runAt, uniqueKey: "report:2026-12-23" })));
  assert.equal((await pool.query("SELECT 1 FROM jobs")).rowCount, 1);
  assert.equal(await worker(async () => {}).runDue(), 0);
});

test("a kind this version does not know stays for the version that does", async () => {
  await enqueue(query, "newer", {});
  assert.equal(await worker(async () => {}).runDue(), 0);
  assert.equal((await row()).attempts, 0);
});

test("the loop survives a database that is away, and ends after its running job", async () => {
  await enqueue(query, "mail", {});
  let failures = 1;
  let finished = false;
  const stop = new AbortController();
  const errors: unknown[] = [];
  const flaky: Query = (sql, params) => (failures-- > 0 ? Promise.reject(new Error("connection refused")) : query(sql, params));
  const w = createWorker(flaky, { mail: async () => { stop.abort(); await sleep(50); finished = true; } }, { timeoutMs: 1000, maxAttempts: 3, concurrency: 1, onDead: () => {}, onError: (e) => errors.push(e) });
  await w.start(stop.signal, 5);
  assert.deepEqual([finished, errors.length], [true, 1]);
  assert.ok((await row()).finished_at);
});
