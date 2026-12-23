# Background jobs in Node

Read `jobs.md` first: it holds the decisions, the rules and the test list. The files are compiled in strict mode and tested on PostgreSQL, with
parallel workers. A library that keeps the same promises: `pg-boss` (its `send` accepts your transaction). BullMQ needs Redis and cannot join a
database transaction: keep the table as the outbox in front of it.

```sql file=node-next/apps/api/migrations/0005_jobs.sql
CREATE TABLE jobs (
  id          uuid PRIMARY KEY DEFAULT gen_random_uuid(), -- also the key for the other side: payment provider, Message-ID
  kind        text NOT NULL,
  payload     jsonb NOT NULL,                             -- ids, no personal data
  unique_key  text UNIQUE,                                -- 'daily-report:2026-12-23': one job, whoever plans it
  run_at      timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP, -- due; while a worker has the job: the end of its lease
  attempts    integer NOT NULL DEFAULT 0,
  last_error  text,
  finished_at timestamptz,
  dead_at     timestamptz,                                -- given up: a person looks at it
  created_at  timestamptz NOT NULL DEFAULT CURRENT_TIMESTAMP
);
CREATE INDEX jobs_due_idx ON jobs (run_at) WHERE finished_at IS NULL AND dead_at IS NULL;
```

`Query` and `Transaction` are the ones of `webhooks-stack.md`.

```ts file=node-next/apps/api/src/jobs.ts
import { setTimeout as sleep } from "node:timers/promises";
import type { Query } from "./once.ts";

export interface Job { id: string; kind: string; payload: unknown; attempts: number }
/** Runs at least once, so a second run must do no harm. Pass `signal` on: after it another worker may have the job. */
export type Handler = (job: Job, signal: AbortSignal) => Promise<void>;
/** Throw it when another try cannot help, for example because the record is gone. */
export class PermanentError extends Error {}

export interface JobOptions {
  timeoutMs: number;
  maxAttempts: number;
  concurrency: number;
  /** A job was given up. Write an error to the log that wakes somebody. */
  onDead: (job: Job, error: unknown) => void;
  onError?: (error: unknown) => void;
  random?: () => number;
}

/** Call it with the `query` of the transaction that changes the data: both are saved, or neither. */
export async function enqueue(query: Query, kind: string, payload: unknown, options: { runAt?: Date; uniqueKey?: string } = {}) {
  await query("INSERT INTO jobs (kind, payload, run_at, unique_key) VALUES ($1, $2, COALESCE($3, CURRENT_TIMESTAMP), $4) ON CONFLICT (unique_key) DO NOTHING", [
    kind, JSON.stringify(payload), options.runAt ?? null, options.uniqueKey ?? null,
  ]);
}

/** 10 s, 20 s, 40 s … at most an hour, and up to half of it off, so that jobs that failed together do not return together. */
export const retryDelayMs = (attempts: number, random = Math.random) => Math.min(3_600_000, 10_000 * 2 ** (attempts - 1)) * (1 - random() / 2);

const describe = (error: unknown) => (error instanceof Error ? `${error.name}: ${error.message}` : String(error)).slice(0, 500);

export function createWorker(query: Query, handlers: Record<string, Handler>, options: JobOptions) {
  // Every write names the attempt. A worker whose lease has ended changes nothing: the job has a newer attempt.
  const close = (job: Job, set: string, ...values: unknown[]) => query(`UPDATE jobs SET ${set} WHERE id = $1 AND attempts = $2 AND finished_at IS NULL`, [job.id, job.attempts, ...values]);
  const bury = async (job: Job, error: unknown) => {
    await close(job, "dead_at = CURRENT_TIMESTAMP, last_error = $3", describe(error));
    options.onDead(job, error);
  };

  async function run(job: Job) {
    // More attempts than allowed: the last worker died with this job in its hands. Do not let it kill another one.
    if (job.attempts > options.maxAttempts) return bury(job, new Error("the worker stopped during the last attempt"));
    const signal = AbortSignal.timeout(options.timeoutMs);
    try {
      const timedOut = new Promise<never>((_, reject) => signal.addEventListener("abort", () => reject(signal.reason as Error), { once: true }));
      await Promise.race([handlers[job.kind]!(job, signal), timedOut]);
    } catch (error) {
      if (error instanceof PermanentError || job.attempts >= options.maxAttempts) return bury(job, error);
      await close(job, "run_at = CURRENT_TIMESTAMP + $3 * interval '1 millisecond', last_error = $4", retryDelayMs(job.attempts, options.random), describe(error));
      return;
    }
    await close(job, "finished_at = CURRENT_TIMESTAMP, last_error = NULL");
  }

  /** Takes the jobs that are due and runs them side by side. Returns how many there were. */
  async function runDue() {
    // SKIP LOCKED: workers do not wait for each other. Only kinds this version knows: during a deployment the old one runs too.
    const jobs = await query(
      `UPDATE jobs SET attempts = attempts + 1, run_at = CURRENT_TIMESTAMP + $1 * interval '1 millisecond'
       WHERE id IN (SELECT id FROM jobs WHERE run_at <= CURRENT_TIMESTAMP AND finished_at IS NULL AND dead_at IS NULL AND kind = ANY($2)
                    ORDER BY run_at LIMIT $3 FOR UPDATE SKIP LOCKED)
       RETURNING id, kind, payload, attempts`,
      [options.timeoutMs * 2, Object.keys(handlers), options.concurrency],
    ) as unknown as Job[];
    const results = await Promise.allSettled(jobs.map(run));
    for (const r of results) if (r.status === "rejected") options.onError?.(r.reason);
    return jobs.length;
  }

  /** Until `stop` is aborted (SIGTERM); running jobs are finished first. */
  async function start(stop: AbortSignal, idleMs = 1000) {
    while (!stop.aborted) {
      const found = await runDue().catch((error: unknown) => (options.onError?.(error), 0)); // the database is away: try again
      if (found < options.concurrency) await sleep(idleMs * (0.5 + Math.random()), undefined, { signal: stop }).catch(() => {});
    }
  }
  return { runDue, start };
}
```

## Use

In the request: `transaction(async (query) => { …the order…; await enqueue(query, "order-mail", { orderId }); })`. A call to `enqueue` with the
pool instead of the transaction's `query` compiles too, and loses the promise: look for it in reviews.

In `server.ts`, next to `listen`:

- `const stop = new AbortController()` and `const running = worker.start(stop.signal)`,
- on SIGTERM: `stop.abort()`, then `await app.close()`, `await running`, `await pool.end()`.
- `timeoutMs` below the platform's grace period (30 s in Kubernetes, 10 s in Docker).
- `onDead` writes a log line at level `error` with the job's id and kind.

The worker uses the pool of the requests: `concurrency` below half of its size.

MySQL 8 has `FOR UPDATE SKIP LOCKED` too, but no `UPDATE … RETURNING`: select with the lock and update in one short transaction.
