// The game inside a mobile app: what the two say to each other. In a browser `app` is null and nothing changes.
// The app shell (app/game-view.tsx) imports these types, so both sides are checked against one list.

/** Written into the page by the app before anything runs. */
export type FromApp = { stored: Record<string, string>; insets: { top: number; right: number; bottom: number; left: number } };
export type ToApp =
  | { type: "ready" } // the game can be played, or the page says why not
  | { type: "store"; key: string; value: string | null } // a save. The web view's own storage can be emptied by the system
  | { type: "playing"; on: boolean } // keeps the screen on, and tells what "back" means
  | { type: "buzz"; kind: "light" | "heavy" }
  | { type: "report"; lines: string[] }; // only in a test build

const page = globalThis as { __app?: FromApp; ReactNativeWebView?: { postMessage(text: string): void } };
const given = page.__app;
const say = (message: ToApp) => page.ReactNativeWebView?.postMessage(JSON.stringify(message));

function connect({ stored, insets }: FromApp) {
  // The safe area comes from the app: not every web view knows it.
  for (const [side, size] of Object.entries(insets)) document.documentElement.style.setProperty(`--safe-${side}`, `${size}px`);
  return {
    say,
    store: {
      getItem: (key: string) => stored[key] ?? null,
      setItem(key: string, value: string) {
        stored[key] = value;
        say({ type: "store", key, value });
      },
      removeItem(key: string) {
        delete stored[key];
        say({ type: "store", key, value: null });
      },
    },
  };
}
export const app = given ? connect(given) : null;
export type Store = Pick<Storage, "getItem" | "setItem" | "removeItem">;
/** Where saves go. Reading it can throw in a browser that blocks storage. */
export const store = (): Store => app?.store ?? localStorage;
