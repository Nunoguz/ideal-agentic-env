// A build that measures instead of playing: EXPO_PUBLIC_MEASURE=1. It plays every recording on this phone, compares its end, and
// counts pictures and steps while the game runs. Made for a real phone: let it run for some minutes and read the screen.
import { useState } from "react";
import { ScrollView, Text, View } from "react-native";
import recordings from "./assets/replays.json";
import { GameView } from "./game-view.tsx";

const PAGES = ["", "?view=iso", "?view=3d", "?view=ruin"];
const KEY = ["ArrowRight", "ArrowUp", "ArrowUp", "ArrowLeft"];

/** Runs in the page. `seconds` of play, then one line for each finding. */
const script = (key: string, seconds: number) => `(async () => {
  const lines = [];
  const say = () => window.ReactNativeWebView.postMessage(JSON.stringify({ type: "report", lines }));
  try {
    for (const [name, recording] of Object.entries(${JSON.stringify(recordings).replaceAll("<", "\\u003c")})) {
      const from = performance.now();
      const end = await __game.play(recording);
      lines.push((end === recording.hash ? "same  " : "OTHER ") + name + " " + Math.round(performance.now() - from) + " ms");
    }
    document.getElementById("start").click();
    const press = (type) => window.dispatchEvent(new KeyboardEvent(type, { code: "${key}", bubbles: true, cancelable: true }));
    press("keydown");
    setTimeout(() => press("keyup"), 1500);
    await new Promise((r) => setTimeout(r, 1500));
    const times = [];
    const step = __game.step();
    const from = performance.now();
    await new Promise((done) => {
      let last = from;
      const next = () => {
        const now = performance.now();
        times.push(now - last);
        last = now;
        if (now - from > ${seconds * 1000}) done();
        else requestAnimationFrame(next);
      };
      requestAnimationFrame(next);
    });
    const all = (performance.now() - from) / 1000;
    times.sort((a, b) => a - b);
    const canvas = document.querySelector("canvas");
    lines.push(Math.round(times.length / all) + " pictures/s, " + Math.round((__game.step() - step) / all) + " steps/s, slowest 1 % " + Math.round(times[Math.floor(times.length * 0.99)]) + " ms, " + canvas.width + "x" + canvas.height);
  } catch (e) {
    lines.push("ERROR " + e);
  }
  say();
})(); true;`;

export function Measure() {
  const [at, setAt] = useState(0);
  const [lines, setLines] = useState<string[]>([]);
  const page = PAGES[at % PAGES.length]!;
  return (
    <View style={{ flex: 1, backgroundColor: "#0b1512" }}>
      <GameView
        key={at}
        checks={{
          search: page ? `${page}&verify` : "?verify",
          script: script(KEY[at % PAGES.length]!, 6),
          onReport(found) {
            setLines((old) => [...old, `${at + 1}. ${page || "/"}`, ...found].slice(-40));
            setAt(at + 1);
          },
        }}
      />
      <ScrollView testID="report" style={{ maxHeight: "45%" }} contentContainerStyle={{ padding: 12 }}>
        <Text selectable style={{ color: "#f1f8e9", fontSize: 11 }}>
          {lines.join("\n") || "Measuring …"}
        </Text>
      </ScrollView>
    </View>
  );
}
