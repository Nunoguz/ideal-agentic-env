# Saves

What goes wrong with saves: the format changes and old players lose everything; the browser blocks or empties storage; two tabs with different versions overwrite each other; a save is cut off or edited.

```ts file=game-web/src/game/save.ts
// Saves with a version. A save is never lost silently: what cannot be read is kept aside, and a newer one is left alone.

type Store = Pick<Storage, "getItem" | "setItem">;
export type Migration = (old: never) => unknown;
export type Loaded<T> = { data: T; status: "ok" | "new" | "broken" | "newer" | "unavailable" };

/**
 * `migrations[0]` turns version 1 into version 2, and so on: the current version is their number plus one.
 * `valid` guards the edges, because players and extensions can change what is stored.
 */
export function createSave<T>(store: () => Store, key: string, empty: T, migrations: readonly Migration[], valid: (data: unknown) => data is T) {
  const version = migrations.length + 1;
  let locked = false;
  return {
    load(): Loaded<T> {
      let text: string | null;
      try {
        text = store().getItem(key); // even reading throws when the browser blocks storage
      } catch {
        return { data: empty, status: "unavailable" };
      }
      if (text === null) return { data: empty, status: "new" };
      try {
        const saved = JSON.parse(text) as { version: number; data: unknown };
        if (saved.version > version) {
          locked = true; // an old tab or an older app: writing would destroy the newer save
          return { data: empty, status: "newer" };
        }
        let data = saved.data;
        for (const migrate of migrations.slice(saved.version - 1)) data = migrate(data as never);
        if (Number.isInteger(saved.version) && saved.version > 0 && valid(data)) return { data, status: "ok" };
      } catch {
        // not JSON, or a migration that met something unexpected: handled below
      }
      try {
        store().setItem(`${key}.broken`, text);
      } catch {
        // full or blocked: nothing more to do
      }
      return { data: empty, status: "broken" };
    },
    /** False when it was not saved: tell the player. */
    store(data: T): boolean {
      if (locked) return false;
      try {
        store().setItem(key, JSON.stringify({ version, data }));
        return true;
      } catch {
        return false;
      }
    },
  };
}
```

- Read it once at the start, guarded by `valid`. Write after a round, not in every step.
- When `store` returns false, tell the player. When the status is `broken` or `newer`, say that the old save was kept.
- Every change of the format adds one migration and a test with a real old save. Migrations that players already used are never edited.
- Safari can delete a site's storage when the player has not come back for seven days. Progress that matters needs an account or an export.
- The save is on the player's device. Names and accounts are personal data: see the governance plugin before you send any.
