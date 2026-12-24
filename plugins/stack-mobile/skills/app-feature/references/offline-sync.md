# Offline data and sync

The code is the demo app's (`fixtures/expo-app` in the marketplace repository). Its SQL runs in the tests on Node's SQLite
(Node 24), and on `expo-sqlite` in a release build on an iOS simulator and an Android emulator.

## Decide first

| Question | Default | Choose something else when |
| --- | --- | --- |
| What must work without a network? | Reading what was seen before | People work where there is none: also writing, as below |
| Who wins when two people change the same thing? | The last change that reaches the server; the server stores both in its audit log | Texts, counters or stock: send the action ("add 2"), not the result, or let the person choose |
| Which data? | The person's own, limited (the last 90 days, this project) | Never everything: it is a copy of personal data on a phone that gets lost |
| Is reading enough? | Then no outbox: keep the last answers of the query cache in SQLite | |

A sync engine or a hosted sync service brings its own protocol and often a price. Take one when several people edit the same
documents live, and record why.

## What the server must do

- Accept ids that the phone made (UUID), so that a new row has its name before it was sent.
- Accept an `Idempotency-Key` and answer a repeated one with the first result: the answer to a saved change gets lost.
- Give changes since a cursor, deleted rows included, in pages and in a fixed order. The cursor is the server's own number,
  not a time of the phone.
- Refuse a change with a 4xx only when it can never work. `401`, `408`, `425`, `429` and every 5xx mean "later".

## The store

Every change is written to the table and to an outbox in one transaction. The screen reads the table only, so it is never
empty because of the network. The outbox is sent in order, one at a time.

```ts file=expo-app/src/offline/tasks.ts
// Tasks that work without a network. Every change is written to the local database and to an outbox in one transaction;
// the outbox is sent in order when the server can be reached. No Expo import here: tasks.test.ts runs it on Node's SQLite.

export type Sql = {
  run(sql: string, params?: (string | number | null)[]): Promise<void>;
  all<T>(sql: string, params?: (string | number | null)[]): Promise<T[]>;
  tx(work: (t: Sql) => Promise<void>): Promise<void>;
};
export type Task = { id: string; title: string; done: boolean; state: "synced" | "waiting" | "refused" };
type Row = { id: string; title: string; done: number; deleted: number };
export type Change = { id: string; title: string; done: boolean; deleted: boolean };
export type Remote = {
  /** Writes one change. `key` is the same on every attempt, so a repeated request has one effect. */
  push(key: string, change: Change): Promise<void>;
  pull(cursor: string | null): Promise<{ changes: Change[]; cursor: string; more: boolean }>;
};
/** What a failed push means: try later, never works, or the session is over. */
export type Verdict = "later" | "never" | "stop";

export const SCHEMA = `
  CREATE TABLE IF NOT EXISTS tasks (id TEXT PRIMARY KEY, title TEXT NOT NULL, done INTEGER NOT NULL, deleted INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS outbox (seq INTEGER PRIMARY KEY AUTOINCREMENT, key TEXT NOT NULL UNIQUE, task_id TEXT NOT NULL,
    body TEXT NOT NULL, attempts INTEGER NOT NULL DEFAULT 0, next_at INTEGER NOT NULL DEFAULT 0, refused INTEGER NOT NULL DEFAULT 0);
  CREATE TABLE IF NOT EXISTS meta (key TEXT PRIMARY KEY, value TEXT NOT NULL);`;

const backoff = (attempts: number) => Math.min(5 * 60_000, 1000 * 2 ** attempts);

export class TaskStore {
  private running: Promise<void> | null = null;
  private again = false;
  private era = 0; // raised by wipe(), so that an answer on its way cannot write the last person's data back

  constructor(
    private db: Sql,
    private remote: Remote,
    private judge: (err: unknown) => Verdict,
    private uuid: () => string,
    private now: () => number = Date.now,
  ) {}

  async list(): Promise<Task[]> {
    const rows = await this.db.all<Row & { waiting: number; refused: number }>(
      `SELECT t.*, COUNT(o.seq) AS waiting, COALESCE(MAX(o.refused), 0) AS refused FROM tasks t LEFT JOIN outbox o ON o.task_id = t.id
       WHERE t.deleted = 0 GROUP BY t.id ORDER BY t.rowid`,
    );
    return rows.map((r) => ({ id: r.id, title: r.title, done: r.done === 1, state: r.refused ? "refused" : r.waiting ? "waiting" : "synced" }));
  }

  async waiting(): Promise<number> {
    return (await this.db.all<{ n: number }>("SELECT COUNT(*) AS n FROM outbox"))[0]?.n ?? 0;
  }

  add = (title: string) => this.write({ id: this.uuid(), title: title.trim(), done: false, deleted: false });
  setDone = (task: Task, done: boolean) => this.write({ id: task.id, title: task.title, done, deleted: false });
  remove = (task: Task) => this.write({ id: task.id, title: task.title, done: task.done, deleted: true });

  private async write(c: Change) {
    await this.db.tx(async (t) => {
      await save(t, c);
      // A change the server refused is replaced by the person's next one for the same task.
      await t.run("DELETE FROM outbox WHERE task_id = ? AND refused = 1", [c.id]);
      await t.run("INSERT INTO outbox (key, task_id, body) VALUES (?, ?, ?)", [this.uuid(), c.id, JSON.stringify(c)]);
    });
  }

  /** Send what waits, then fetch what changed. One run at a time; a call during a run starts one more after it. */
  sync(): Promise<void> {
    this.again = this.running !== null;
    this.running ??= (async () => {
      try {
        do {
          this.again = false;
          if (await this.flush()) await this.fetch();
        } while (this.again);
      } finally {
        this.running = null;
      }
    })();
    return this.running;
  }

  /** False when the server cannot be asked now. */
  private async flush(): Promise<boolean> {
    const era = this.era;
    while (era === this.era) {
      const [next] = await this.db.all<{ seq: number; key: string; body: string; attempts: number; next_at: number }>(
        // The later changes of a task with a refused one wait for the person too.
        "SELECT * FROM outbox WHERE task_id NOT IN (SELECT task_id FROM outbox WHERE refused = 1) ORDER BY seq LIMIT 1",
      );
      if (!next) return true;
      if (next.next_at > this.now()) return false;
      try {
        await this.remote.push(next.key, JSON.parse(next.body) as Change);
        await this.db.run("DELETE FROM outbox WHERE seq = ?", [next.seq]);
      } catch (err) {
        const verdict = this.judge(err);
        if (verdict === "stop") return false;
        if (verdict === "never") {
          await this.db.run("UPDATE outbox SET refused = 1 WHERE seq = ?", [next.seq]);
          continue;
        }
        await this.db.run("UPDATE outbox SET attempts = attempts + 1, next_at = ? WHERE seq = ?", [this.now() + backoff(next.attempts), next.seq]);
        return false;
      }
    }
    return false;
  }

  private async fetch() {
    const era = this.era;
    for (let more = true; more; ) {
      const [at] = await this.db.all<{ value: string }>("SELECT value FROM meta WHERE key = 'cursor'");
      let page;
      try {
        page = await this.remote.pull(at?.value ?? null);
      } catch {
        return;
      }
      if (era !== this.era) return;
      await this.db.tx(async (t) => {
        if (era !== this.era) return;
        for (const c of page.changes) {
          // A task with a change that still waits keeps the person's version; the server sends its own again after the push.
          const [mine] = await t.all("SELECT 1 FROM outbox WHERE task_id = ? LIMIT 1", [c.id]);
          if (!mine) await save(t, c);
        }
        await t.run("INSERT INTO meta (key, value) VALUES ('cursor', ?) ON CONFLICT (key) DO UPDATE SET value = excluded.value", [page.cursor]);
      });
      more = page.more;
    }
  }

  /** The network is back or the person pulled the list down: do not wait for the backoff. */
  async retryNow() {
    await this.db.run("UPDATE outbox SET next_at = 0");
    await this.sync();
  }

  /**
   * When the session ends: the next person on this phone must not see anything. It does not wait for a running sync: when
   * the server ends the session, that sync is what called this, and both would wait for each other.
   */
  async wipe() {
    this.era++;
    await this.db.tx(async (t) => {
      for (const table of ["tasks", "outbox", "meta"]) await t.run(`DELETE FROM ${table}`);
    });
  }
}

const save = (t: Sql, c: Change) =>
  t.run(
    `INSERT INTO tasks (id, title, done, deleted) VALUES (?, ?, ?, ?)
     ON CONFLICT (id) DO UPDATE SET title = excluded.title, done = excluded.done, deleted = excluded.deleted`,
    [c.id, c.title, c.done ? 1 : 0, c.deleted ? 1 : 0],
  );
```

```ts file=expo-app/src/offline/db.ts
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
```

What is easy to get wrong here:
- **Asking "is there a network?" first.** A phone can be connected and still reach nothing. Try, and let the failure decide;
  use the network event only as a hint to try again.
- **A change that can never work blocks all later ones.** Mark it, show it to the person on its row, and go on with the others.
- **The fetched version overwrites a change that still waits.** Skip rows that have one.
- **Wiping at sign-out waits for the running sync.** When the server ends the session, that sync is what caused the sign-out:
  both wait forever. Raise a number instead, and let a late answer see that it is not wanted.
- **`withTransactionAsync`** of `expo-sqlite` lets other queries slip into the transaction; the exclusive one does not.

## When to sync

At the start, when the app comes to the front, when a network appears, after every change, when the person pulls the list
down, and every half minute only while something waits. Background sync (`expo-background-task`) runs when the system likes, on
iOS rarely: a bonus, never a promise to the person.

## The screens

Say "waiting to be sent" on the row, not in a banner over everything. No loading state after the first moment. A refused change
says so and stays editable. The label for a screen reader carries the same state.

## Schema changes

The table on the phone is as old as the oldest installed version. Keep the version in `PRAGMA user_version`, move up step by
step in one transaction, and test from every released version. The outbox stores finished requests: the server must accept
last year's form, or the app must rewrite them.

## Tests the project keeps

- [ ] A change is visible at once, is sent in order, and keeps its key on every attempt.
- [ ] The answer gets lost after the server saved: one effect.
- [ ] A refused change holds back its own row only; the next edit replaces it.
- [ ] A fetched version does not replace a waiting change. Deleted rows disappear. More than one page arrives.
- [ ] Sync called three times at once sends once.
- [ ] The session ends during a sync: signed out, nothing left, and no late answer writes anything back.
- [ ] On a device: change something while the server is away, close the app, start it, bring the server back. Ask the server what
      it holds, not the screen.
