// The local database behind the task store. It holds the person's data: the store wipes it on sign-out.
import * as SQLite from "expo-sqlite";
import { SCHEMA, type Sql } from "./tasks";

type Executor = Pick<SQLite.SQLiteDatabase, "runAsync" | "getAllAsync">;
const wrap = (x: Executor, tx: Sql["tx"]): Sql => ({
  run: async (sql, params = []) => void (await x.runAsync(sql, params)),
  all: <T>(sql: string, params: (string | number | null)[] = []) => x.getAllAsync<T>(sql, params),
  tx,
});

export async function openDatabase(name = "tasks.db"): Promise<Sql> {
  const db = await SQLite.openDatabaseAsync(name);
  await db.execAsync(`PRAGMA journal_mode = WAL; ${SCHEMA}`);
  // Exclusive: with withTransactionAsync, a query from another screen would slip into the transaction.
  return wrap(db, (work) =>
    db.withExclusiveTransactionAsync(async (t) => {
      const inside: Sql = wrap(t, (nested) => nested(inside));
      await work(inside);
    }),
  );
}
