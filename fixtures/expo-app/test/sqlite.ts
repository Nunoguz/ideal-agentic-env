// The task store's database on Node's own SQLite, so that the SQL in the tests is the SQL on the phone.
import { DatabaseSync } from "node:sqlite";
import { SCHEMA, type Sql } from "../src/offline/tasks";

export function memoryDb(): Sql {
  const db = new DatabaseSync(":memory:");
  db.exec(SCHEMA);
  const sql: Sql = {
    run: async (text, params = []) => void db.prepare(text).run(...params),
    all: async <T>(text: string, params: (string | number | null)[] = []) => db.prepare(text).all(...params) as T[],
    tx: async (work) => {
      db.exec("BEGIN");
      try {
        await work(sql);
        db.exec("COMMIT");
      } catch (err) {
        db.exec("ROLLBACK");
        throw err;
      }
    },
  };
  return sql;
}
