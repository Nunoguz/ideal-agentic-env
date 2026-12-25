# The game in a mobile app

The web game, shown by an Expo app. There is one game: the same rules, the same drawing, the same recordings. The app adds what a browser cannot do: a place in the store, saves that stay, vibration, the back button.

**Why not React Native itself:** its JavaScript engine has no WebAssembly, so Rapier does not run there, and physics in plain JavaScript is too slow (ADR-0034). A 3D scene **without** physics can use Three.js on `react-native-webgpu` instead; that is not part of this plugin.

**Experimental:** the example ran as a release build on an iOS simulator and an Android emulator. Nobody has held it on a phone yet. Before you promise a frame rate, run section 6 on an iPhone and on a mid-range Android phone.

**Before you start,** ask: does the game need the app at all, or is the website enough? Apple rejects apps that only wrap a website (guideline 4.2, read its full text before the first submission). A game that is complete, works without a network and uses the phone is a better case than a link to a page, but nobody can promise the review.

## 1. One file

The app contains the whole game as one HTML file. It asks for no address and no file, so there is no server, no CORS and no permission to read files, and a content security policy can forbid everything.

```ts file=game-web/tools/one-file.ts
// A Vite plugin for the mobile app: the whole game as one HTML file. The app then needs no server, no network and no access to files.
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import type { Plugin, UserConfig } from "vite";

// Nothing is loaded from anywhere. WebAssembly is for the physics, blob: for the workers that unpack textures, and 'unsafe-eval' for
// those workers too: three's Basis transcoder makes functions out of text. A game without KTX2 textures uses 'wasm-unsafe-eval'.
const POLICY = "default-src 'none'; script-src 'unsafe-inline' 'unsafe-eval' blob:; worker-src blob:; style-src 'unsafe-inline'; img-src data: blob:; connect-src data: blob:; media-src data: blob:; font-src data:";

/** Everything in one piece of code, pictures and models as text inside it. */
export const oneFileBuild: UserConfig["build"] = { assetsInlineLimit: () => true, cssCodeSplit: false, modulePreload: false, rolldownOptions: { output: { codeSplitting: false } } };

/** Writes game.html and the recordings into `to`, and nothing into dist. */
export const oneFile = (to: string): Plugin => ({
  name: "one-file",
  enforce: "post",
  generateBundle: {
    order: "post", // Vite itself still replaces marks in the code in this phase
    handler(_, bundle) {
      const files = Object.values(bundle);
      const page = files.find((f) => f.fileName === "index.html");
      if (page?.type !== "asset") return this.error("no index.html");
      // In a page the text "</script" ends the script, wherever it stands.
      const code = files.flatMap((f) => (f.type === "chunk" ? f.code.replaceAll("</script", "<\\/script").replaceAll("<!--", "<\\!--") : []));
      const css = files.flatMap((f) => (f.type === "asset" && f.fileName.endsWith(".css") ? String(f.source) : []));
      const rest = files.filter((f) => f !== page && f.type === "asset" && !f.fileName.endsWith(".css"));
      if (code.length !== 1 || rest.length) return this.error(`not one file: ${files.map((f) => f.fileName).join(", ")}`);
      const html = String(page.source)
        .replace(/<script type="module"[^>]*><\/script>\s*/, "")
        .replace(/<link rel="stylesheet"[^>]*>/, "")
        .replace("<head>", () => `<head>\n    <meta http-equiv="Content-Security-Policy" content="${POLICY}" />\n    <!--app-->\n    <style>${css.join("\n")}</style>`)
        .replace("</body>", () => `<script type="module">${code[0]}</script>\n  </body>`);
      mkdirSync(to, { recursive: true });
      writeFileSync(`${to}/game.html`, html);
      // For the build that measures (app/checks.tsx).
      writeFileSync(`${to}/replays.json`, JSON.stringify(Object.fromEntries(readdirSync("test/replays").map((f) => [f, JSON.parse(readFileSync(`test/replays/${f}`, "utf8"))]))));
      for (const name of Object.keys(bundle)) delete bundle[name];
    },
  },
});
```

`vite build --mode app` uses it (`vite.config.ts` in `references/3d-physics.md`). For it, every picture and model must be **imported** (`import model from "./ruin.glb?url"`), not fetched from `public/`: only then can Vite put it into the code. The example is 7.6 MB, most of it Phaser, Three.js and the physics as text. Measure how long yours takes to start on a real phone before you put music and many levels into it.

## 2. What the game and the app say to each other

```ts file=game-web/src/game/app.ts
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
```

- **Saves go through `store()`.** iOS empties the storage of a web view when it needs room. The app keeps them in its own database.
- **The safe area** is a CSS variable with `env(safe-area-inset-…)` as its value in the browser: `--safe-top` and so on. The page uses only the variables.
- **Vibration** is decided by the drawing, which sees that a number of the state changed. The rules do not know that phones exist.
- The page checks nothing that comes from the app, because the app wrote it. The app checks every message of the page.

## 3. A run that was interrupted

A call comes, the player looks at something else, and the system ends the app to get memory. Nobody is asked. A run is its seed and its inputs, so the game stores it whenever it pauses, and plays it again when the player comes back:

```ts file=game-web/src/game/run-save.ts
// The run that was interrupted. A phone ends an app in the background without a word, and the call was not the player's fault.
// A run is its seed and its inputs, so it is short to store, and played again it is exactly the state from before.
import type { Recording } from "../sim/recording.ts";
import type { Store } from "./app.ts";

export function createRunSave(store: () => Store, key: string) {
  const attempt = <T>(work: () => T, otherwise: T): T => {
    try {
      return work();
    } catch {
      return otherwise; // no storage, full, or not JSON: the game goes on without
    }
  };
  return {
    keep: (run: Recording) => attempt(() => store().setItem(key, JSON.stringify(run)), undefined),
    drop: () => attempt(() => store().removeItem(key), undefined),
    /** Only for the same level and the same rules. After an update that changed them the run cannot be continued. */
    find: (level: string, rules: number): Recording | null =>
      attempt(() => {
        const run = JSON.parse(store().getItem(key) ?? "null") as Recording | null;
        return run?.level === level && run.rules === rules && Array.isArray(run.inputs) ? run : null;
      }, null),
  };
}
```

`shell.ts` (`references/clock-and-input.md`) compares the hash before it goes on. After an update with other rules the old run is dropped. Playing a long run again takes time: five minutes of the 3D example are 18 000 steps. Measure it, and for long games store a snapshot of the state at each checkpoint instead.

## 4. The app

The page, its address and its messages, without React:

```ts file=game-web/app/game-page.ts
// The game as a page for the web view. Without React and without a phone, so that it can be tested.
import type { FromApp, ToApp } from "../src/game/app.ts";

/** Nobody owns names that end in .invalid, so nothing can ever be loaded from there. The page needs an address of its own for its links. */
const HOME = "https://game.invalid/";

export const addressOf = (search: string) => HOME + search;
/** The search part ("?view=ruin") of an address of the game, or null for every other address. */
export const searchOf = (url: string): string | null => (url === HOME || url.startsWith(`${HOME}?`) ? url.slice(HOME.length) : null);

/** Writes what the app gives into the page. As a part of the page it is there before the game runs, on every system. */
export function pageFor(html: string, given: FromApp): string {
  const parts = html.split("<!--app-->");
  if (parts.length !== 2) throw new Error("game.html has no single <!--app-->: build it with npm run game");
  return parts.join(`<script>globalThis.__app=${JSON.stringify(given).replaceAll("<", "\\u003c")}</script>`); // or a save could end the script
}

/** The safe area after the phone was turned: the same variables that the game sets at its start (src/game/app.ts). */
export const insetsScript = (insets: FromApp["insets"]) =>
  `for (const [side, size] of Object.entries(${JSON.stringify(insets)})) document.documentElement.style.setProperty("--safe-" + side, size + "px"); true;`;

/** Null for everything that is not a message of the game. */
export function readMessage(text: string): ToApp | null {
  let m: Record<string, unknown>;
  try {
    m = JSON.parse(text) as Record<string, unknown>;
  } catch {
    return null;
  }
  const ok =
    m?.type === "ready" ||
    (m?.type === "store" && typeof m.key === "string" && (typeof m.value === "string" || m.value === null)) ||
    (m?.type === "playing" && typeof m.on === "boolean") ||
    (m?.type === "buzz" && (m.kind === "light" || m.kind === "heavy")) ||
    (m?.type === "report" && Array.isArray(m.lines));
  return ok ? (m as ToApp) : null;
}
```

The saves:

```ts file=game-web/app/saves.ts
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
```

The view:

```tsx file=game-web/app/game-view.tsx
// The web game in the app. The page comes from the app itself; it reaches no address and no file.
import { Asset } from "expo-asset";
import { File } from "expo-file-system";
import * as Haptics from "expo-haptics";
import { activateKeepAwakeAsync, deactivateKeepAwake } from "expo-keep-awake";
import * as SplashScreen from "expo-splash-screen";
import { useEffect, useRef, useState } from "react";
import { AppState, BackHandler, Pressable, Text, View } from "react-native";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { WebView } from "react-native-webview";
import { addressOf, insetsScript, pageFor, readMessage, searchOf } from "./game-page.ts";
import { saves } from "./saves.ts";

const PATIENCE = 20_000; // milliseconds until the menu has to be there
const PAUSE = 'window.dispatchEvent(new Event("blur")); true;'; // the game pauses and lets go of everything, as in a browser
/** For a build that measures: checks.ts. */
export type Checks = { search: string; script: string; onReport(lines: string[]): void };

async function loadGame(): Promise<string> {
  // eslint-disable-next-line @typescript-eslint/no-require-imports
  const asset = await Asset.fromModule(require("./assets/game.html") as number).downloadAsync();
  return new File(asset.localUri ?? asset.uri).text();
}

export function GameView({ checks }: { checks?: Checks }) {
  const insets = useSafeAreaInsets();
  const web = useRef<WebView<object>>(null);
  const playing = useRef(false);
  const [html, setHtml] = useState<string | null>(null);
  const [page, setPage] = useState<{ search: string; times: number; html: string } | null>(null);
  const [state, setState] = useState<"starting" | "ready" | "failed">("starting");

  /** A new page: at the start, for another game of the menu, and when the system has ended the old one. */
  const open = (search: string, text: string | null = html) => {
    if (text === null) return;
    playing.current = false;
    void deactivateKeepAwake();
    setState("starting");
    setPage((old) => ({ search, times: (old?.times ?? 0) + 1, html: pageFor(text, { stored: saves.all(), insets }) }));
  };
  const load = () =>
    loadGame().then(
      (text) => {
        setHtml(text);
        open(checks?.search ?? "", text);
      },
      () => setState("failed"),
    );
  // eslint-disable-next-line react-hooks/exhaustive-deps -- once
  useEffect(() => void load(), []);

  useEffect(() => {
    if (state !== "starting") return void SplashScreen.hideAsync();
    const timer = setTimeout(() => setState("failed"), PATIENCE);
    return () => clearTimeout(timer);
  }, [state, page?.times]);

  const { top, right, bottom, left } = insets;
  useEffect(() => web.current?.injectJavaScript(insetsScript({ top, right, bottom, left })), [top, right, bottom, left]);

  useEffect(() => {
    const pause = () => web.current?.injectJavaScript(PAUSE);
    // "inactive" comes first on iOS, also for a call or the control centre: there is still time to store the run.
    const app = AppState.addEventListener("change", (now) => now !== "active" && pause());
    const back = BackHandler.addEventListener("hardwareBackPress", () => {
      if (playing.current) pause(); // the first press pauses, the second one leaves
      return playing.current;
    });
    return () => {
      app.remove();
      back.remove();
    };
  }, []);

  function onMessage(text: string) {
    const m = readMessage(text);
    if (m?.type === "ready") {
      setState("ready");
      if (checks) web.current?.injectJavaScript(checks.script);
    } else if (m?.type === "store") saves.put(m.key, m.value);
    else if (m?.type === "playing") {
      playing.current = m.on;
      void (m.on ? activateKeepAwakeAsync() : deactivateKeepAwake());
    } else if (m?.type === "buzz") void Haptics.impactAsync(m.kind === "light" ? Haptics.ImpactFeedbackStyle.Light : Haptics.ImpactFeedbackStyle.Heavy).catch(() => {});
    else if (m?.type === "report") checks?.onReport(m.lines);
  }

  return (
    <View style={{ flex: 1, backgroundColor: "#0b1512" }}>
      {page && state !== "failed" ? (
        <WebView<object>
          key={page.times}
          ref={web}
          testID="game"
          source={{ html: page.html, baseUrl: addressOf(page.search) }}
          style={{ flex: 1, backgroundColor: "#0b1512" }}
          onMessage={(e) => onMessage(e.nativeEvent.data)}
          // Every address passes here. With a list in its place, all others would open in the browser.
          originWhitelist={["*"]}
          onShouldStartLoadWithRequest={({ url }) => {
            const search = searchOf(url);
            if (search === page.search || url === "about:blank") return true;
            if (search !== null) open(search);
            return false;
          }}
          // A phone that needs memory ends the page and not the app. The run was stored when it was paused.
          onContentProcessDidTerminate={() => open(page.search)}
          onRenderProcessGone={() => open(page.search)}
          incognito // the page keeps nothing: saves.ts does
          allowFileAccess={false}
          setSupportMultipleWindows={false}
          scrollEnabled={false}
          bounces={false}
          overScrollMode="never"
          contentInsetAdjustmentBehavior="never"
          allowsLinkPreview={false}
          webviewDebuggingEnabled={__DEV__}
        />
      ) : null}
      {state === "failed" ? (
        <View style={{ flex: 1, justifyContent: "center", alignItems: "center", gap: 16, padding: 24 }}>
          <Text role="alert" style={{ color: "#f1f8e9", fontSize: 18, textAlign: "center" }}>
            The game did not start. On an old Android phone, update “Android System WebView” in the Play Store.
          </Text>
          <Pressable role="button" onPress={() => (html === null ? void load() : open(page?.search ?? ""))} style={{ minHeight: 56, justifyContent: "center", paddingHorizontal: 24, borderWidth: 2, borderColor: "#9ccc65", borderRadius: 12 }}>
            <Text style={{ color: "#f1f8e9", fontSize: 18 }}>Try again</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}
```

What it does about the ways a game in an app goes wrong:

| What happens | What the app does |
| --- | --- |
| A call, the control centre, another app | Sends the page a `blur`: it pauses, lets go of all buttons and stores the run |
| The back button of Android | First press pauses, second press leaves |
| The system ends the page (`onContentProcessDidTerminate`, `onRenderProcessGone`) | Opens the page again; the menu offers the run as it was at the last pause. Without a handler Android ends the whole app |
| The phone is turned | The new safe area goes into the page |
| The graphics context is lost | The engine restores it; a shadow map that is drawn once must be asked for again (`references/3d-drawing.md`) |
| The phone gets hot and slow | The game draws fewer pixels (`sharpness.ts` in `references/3d-drawing.md`) |
| The game does not start, for example in an old web view | After 20 seconds a message and a button, not a black screen |
| A link in the page | Another page of the game opens; every other address is refused |

## 5. Settings

```js file=game-web/app/metro.config.js
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
config.resolver.assetExts.push("html"); // the game (npm run game) is a file of the app like a picture
module.exports = config;
```

- `game.html` is made by the build: ignore it in git, and make it before `expo start`, `expo export` and every native build. In an EAS build that belongs into the `eas-build-post-install` script.
- Orientation: allow both, and test both. A fixed one is a decision of the design.
- Block `android.permission.INTERNET` when the game loads nothing. A development build needs it, so block it only for the release when you work with Expo's dev client.
- Versions: `npx expo install react-native-webview expo-asset expo-file-system expo-haptics expo-keep-awake expo-sqlite`, with the project's cooldown.
- The store pages, signing and the checks before a release belong to `stack-mobile` (`/stack-mobile:release`) and `appsec`.

## 6. Test it

1. `game-check` on the website first: it is the same game.
2. The one-file page in Chromium and WebKit, without a network, with a run that is left and continued.
3. The app's own tests: messages, addresses, back button, a page that was ended.
4. A **release** build on both simulators. A development build is slower and hides missing files. Play, go to the home screen, end the app, come back.
5. A build that measures (`EXPO_PUBLIC_MEASURE=1` in the example): it plays every recording on the phone, compares its end, and counts pictures and steps. Gradle does not notice that a variable changed: `./gradlew :app:createBundleReleaseJsAndAssets --rerun :app:assembleRelease`.
6. On a real iPhone and a mid-range Android phone: ten minutes of play. Watch frame rate, heat and battery. A simulator uses the computer's processor and says nothing about it.
7. 3D: look at the textures on the oldest iOS you support. In the iOS 17.5 simulator textures in the ETC formats came out broken, half black; the same file was right in the iOS 27 simulator and in WebKit on a Mac. Whether a real iPhone with iOS 17 has the fault is not known.
