import { createHash } from "node:crypto";

/** Runs SQL in the open transaction and returns the rows. With `pg`: (sql, params) => client.query(sql, params).then((r) => r.rows) */
export type Query = (sql: string, params: unknown[]) => Promise<Record<string, unknown>[]>;
/** Begins, runs the work, commits; rolls back when the work throws. */
export type Transaction = <T>(work: (query: Query) => Promise<T>) => Promise<T>;
export interface Answer { status: number; body: string }
export type OnceResult = { kind: "first" | "repeat"; answer: Answer } | { kind: "mismatch" };

export const hashBody = (rawBody: Uint8Array) => createHash("sha256").update(rawBody).digest("hex");

/** PostgreSQL: a second request with the same key waits at the insert until the first has committed or rolled back. */
export function once(
  transaction: Transaction,
  request: { scope: string; key: string; requestHash: string },
  work: (query: Query) => Promise<Answer>,
): Promise<OnceResult> {
  return transaction(async (query) => {
    const id = [request.scope, request.key];
    const inserted = await query(
      "INSERT INTO once_keys (scope, key, request_hash) VALUES ($1, $2, $3) ON CONFLICT DO NOTHING RETURNING key",
      [...id, request.requestHash],
    );
    if (inserted.length === 0) {
      const [row] = await query("SELECT request_hash, status, body FROM once_keys WHERE scope = $1 AND key = $2", id);
      if (row?.request_hash !== request.requestHash) return { kind: "mismatch" };
      return { kind: "repeat", answer: { status: Number(row.status), body: String(row.body) } };
    }
    const answer = await work(query);
    if (answer.status >= 500) throw new Error("a failed request is not stored"); // rolls back, so a retry works
    await query("UPDATE once_keys SET status = $3, body = $4 WHERE scope = $1 AND key = $2", [...id, answer.status, answer.body]);
    return { kind: "first", answer };
  });
}
