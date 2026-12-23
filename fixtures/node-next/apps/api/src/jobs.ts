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
