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
