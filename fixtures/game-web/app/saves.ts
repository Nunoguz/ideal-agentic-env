// The game's saves, in the app's own database: the system may empty the storage of a web view, and iOS does.
import Storage from "expo-sqlite/kv-store";

const PREFIX = "game.";
export const saves = {
  all: (): Record<string, string> => Object.fromEntries(Storage.getAllKeysSync().filter((k) => k.startsWith(PREFIX)).map((k) => [k.slice(PREFIX.length), Storage.getItemSync(k) ?? ""])),
  put(key: string, value: string | null): void {
    if (value === null) Storage.removeItemSync(PREFIX + key);
    else Storage.setItemSync(PREFIX + key, value); // at once: the app may be gone in the next moment
  },
};
