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
