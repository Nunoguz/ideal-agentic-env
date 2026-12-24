import type { Pool } from "pg";
import type { Transaction } from "./once.ts";

export const pgTransaction = (pool: Pool): Transaction => async (work) => {
  const client = await pool.connect();
  let broken: Error | undefined;
  try {
    await client.query("BEGIN");
    const result = await work((sql, params) => client.query(sql, params).then((r) => r.rows));
    await client.query("COMMIT");
    return result;
  } catch (error) {
    // A connection that cannot roll back is closed, not given to the next request.
    await client.query("ROLLBACK").catch((e: Error) => (broken = e));
    throw error;
  } finally {
    client.release(broken);
  }
};
