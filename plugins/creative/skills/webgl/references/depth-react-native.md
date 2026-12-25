# 2.5D in React Native

Read `depth.md` first for the choice and the rules; this page has what is different on a phone. Tried in an app of its own with Expo SDK 58
and React Native 0.88 as a release build, in the iOS 27 simulator and the Android 15 emulator. **No real phone yet:** frame rate, heat and battery are open.

| What it should be | Tool |
| --- | --- |
| A header with a far and a near side | Views moved by Reanimated on the UI thread |
| Parts in an isometric picture | Flat views: turn, squash, lift. No library but Reanimated |
| Many moving shapes, gradients or blur with depth | Skia |
| An object with light and shadow from a fixed side | `react-native-webgpu` with Three.js: **experimental**, always over a still picture |
| A box with real sides | Not with views. A picture sequence, Rive, or the scene above |

- **There is no `preserve-3d`.** A turned view makes its children flat. Without perspective it is not needed: laid back by the isometric
  angle a square only gets 1/√3 as high, and what is lifted by 1 is seen √(2/3) higher.
- **Turning and squashing are two views, one in the other.** With `scaleY` and `rotateZ` on one view iOS draws a rhombus, and Android a turned
  rectangle: it cannot show a slanted view. Look at every such picture on both systems.
- **Metro must take the ES modules of `three`** (below). Its CommonJS file stops the app, and two copies of its core do not know each other's materials.
- **`useReducedMotion` is asked once, when the app starts.** On Android it follows `transition_animation_scale`, which many test emulators have at 0:
  layers that stand still there are right. Set it to 1 and start the app again to see them move.
- **Jest** needs Reanimated's resolver (`resolver: "react-native-reanimated/jest/resolver.js"`), does not load `three/webgpu` and has no canvas: mock both, and test what
  is there without WebGPU. That is the path nobody sees on a good phone.

## Layers

```tsx file=depth/app/layers.tsx
// Layered depth behind a scroll view: what is far moves less. The layers are moved on the UI thread, so they do not stutter while the
// app is busy.
import type { ReactNode } from "react";
import { StyleSheet, View } from "react-native";
import Animated, { interpolate, useAnimatedStyle, useReducedMotion, type SharedValue } from "react-native-reanimated";

type Stage = { /** How far the page is scrolled. */ scroll: SharedValue<number>; height: number };
type Picture = { /** 0 stands still behind everything, 1 scrolls with the content. */ depth: number; picture: ReactNode };

function Layer({ scroll, height, depth, picture, name }: Stage & Picture & { name: string }) {
  const calm = useReducedMotion();
  const moved = useAnimatedStyle(() => ({
    transform: [{ translateY: calm ? 0 : interpolate(scroll.get(), [0, height], [0, height * (1 - depth)], "clamp") }],
  }));
  return (
    // Pictures only: a finger and a screen reader do not meet them.
    <Animated.View testID={name} pointerEvents="none" accessibilityElementsHidden importantForAccessibility="no-hide-descendants" style={[StyleSheet.absoluteFill, moved]}>
      {picture}
    </Animated.View>
  );
}

export function Layers({ layers, children, ...stage }: Stage & { layers: readonly Picture[]; children: ReactNode }) {
  return (
    <View style={{ height: stage.height, overflow: "hidden" }}>
      {layers.map((layer, i) => (
        <Layer key={i} name={`layer-${i}`} {...stage} {...layer} />
      ))}
      {children}
    </View>
  );
}
```

`scroll` is a shared value written by `useAnimatedScrollHandler` of the `Animated.ScrollView` around it.

## Parts taken apart

```tsx file=depth/app/iso-parts.tsx
// The parts of a product as an isometric picture that can be taken apart. React Native has no preserve-3d: a turned view makes its
// children flat. It is not needed. Without perspective, laying a square back only makes it lower, so each part is a flat view of its
// own: turned by 45 degrees, made 1/√3 as high, and lifted. Turning and making lower are two views: Android takes a view's transform
// apart into one turn and one scale, and cannot draw the slanted result of both.
import { useState } from "react";
import { Pressable, StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedStyle, useSharedValue, withTiming, type SharedValue } from "react-native-reanimated";

const LOW = 1 / Math.sqrt(3); // the height of the rhombus
const LIFT = Math.sqrt(2 / 3); // how much of an upward distance is seen
const CLOSE = 16 * LIFT;
const FAR = 62 * LIFT;

export type Part = { name: string; colour: string };

function Slab({ name, colour, level, size, open, line }: Part & { level: number; size: number; open: SharedValue<number>; line: string }) {
  const wide = size * Math.SQRT2;
  const lifted = useAnimatedStyle(() => ({ transform: [{ translateY: -level * (CLOSE + (FAR - CLOSE) * open.get()) }] }));
  return (
    <Animated.View testID={`part-${level}`} style={[styles.part, { width: wide, height: wide * LOW }, lifted]}>
      <View style={{ transform: [{ scaleY: LOW }] }}>
        <View style={{ width: size, height: size, backgroundColor: colour, borderRadius: size * 0.12, borderWidth: 1, borderColor: line, transform: [{ rotateZ: "45deg" }] }} />
      </View>
      <Text style={[styles.name, { left: wide, color: line }]}>{name}</Text>
    </Animated.View>
  );
}

/** `parts` from the bottom to the top. `line` is the colour of the outlines and the names. */
export function IsoParts({ parts, line, size = 130 }: { parts: readonly Part[]; line: string; size?: number }) {
  const [apart, setApart] = useState(false);
  const open = useSharedValue(0);
  const change = () => {
    setApart(!apart);
    open.set(withTiming(apart ? 0 : 1, { duration: 450 })); // with reduced motion it is there at once
  };
  const wide = size * Math.SQRT2;
  return (
    <View style={styles.all}>
      <View style={{ width: wide, height: wide * LOW + FAR * (parts.length - 1) }}>
        {parts.map((part, level) => (
          <Slab key={part.name} {...part} level={level} size={size} open={open} line={line} />
        ))}
      </View>
      <Pressable accessibilityRole="button" accessibilityState={{ expanded: apart }} onPress={change} style={[styles.button, { borderColor: line }]}>
        <Text style={{ color: line }}>{apart ? "Put it together" : "Take it apart"}</Text>
      </Pressable>
    </View>
  );
}

const styles = StyleSheet.create({
  all: { alignItems: "center", gap: 24, paddingVertical: 24 },
  part: { position: "absolute", bottom: 0, alignItems: "center", justifyContent: "center" },
  name: { position: "absolute", fontWeight: "600", width: 80 },
  button: { minHeight: 48, justifyContent: "center", paddingHorizontal: 20, borderWidth: 2, borderRadius: 8 },
});
```

## The room, drawn by WebGPU

The scene is `scene/room.ts` from `depth.md`, word for word.

```js file=depth/app/metro.config.js
const { join } = require("node:path");
const { getDefaultConfig } = require("expo/metro-config");

const config = getDefaultConfig(__dirname);
const three = join(__dirname, "node_modules/three/build");
// Only the ES modules: three's CommonJS file calls process.emitWarning, which React Native does not have, and stops the app. And one
// core for both entries, or a material made with "three" is unknown to the renderer of "three/webgpu".
const FILES = { three: "three.module.js", "three/webgpu": "three.webgpu.js", "three/tsl": "three.tsl.js" };
config.resolver.resolveRequest = (context, name, platform) =>
  FILES[name] ? { type: "sourceFile", filePath: join(three, FILES[name]) } : context.resolveRequest(context, name, platform);
module.exports = config;
```

```tsx file=depth/app/room-view.tsx
// The website's room in the app, drawn by WebGPU (react-native-webgpu, experimental). Under it lies the still picture: it is what
// everybody sees first, and all there is when the device has no WebGPU or loses it.
import { useEffect, useRef, useState, type ReactNode } from "react";
import { AppState, PixelRatio, Pressable, StyleSheet, Text, View } from "react-native";
import { Canvas, type CanvasRef } from "react-native-webgpu";
import { WebGPURenderer } from "three/webgpu";
import { useReducedMotion } from "react-native-reanimated";
import { createRoom } from "./scene/room.ts";
import { palette } from "./scene/tokens.ts";

type Show = { turn(by: number): void; end(): void };

async function start(canvas: CanvasRef, calm: boolean, onLost: () => void): Promise<Show | null> {
  const context = canvas.getContext("webgpu");
  const adapter = await navigator.gpu?.requestAdapter();
  if (!context || !adapter) return null;
  const device = await adapter.requestDevice();
  const surface = context.canvas as unknown as HTMLCanvasElement & { clientWidth: number; clientHeight: number };
  const ratio = Math.min(PixelRatio.get(), 2);
  surface.width = surface.clientWidth * ratio;
  surface.height = surface.clientHeight * ratio;
  const renderer = new WebGPURenderer({ antialias: true, alpha: true, canvas: surface, context: context as unknown as GPUCanvasContext, device });
  await renderer.init();
  renderer.shadowMap.enabled = true;
  const room = createRoom();
  room.size(surface.width, surface.height);
  let ended = false;
  let asked = 0;
  let last = 0;
  const ask = () => {
    if (!asked && !ended && AppState.currentState === "active") asked = requestAnimationFrame(draw);
  };
  function draw(at: number): void {
    asked = 0;
    const goesOn = room.move(last ? Math.min(50, at - last) : 16, calm);
    renderer.render(room.scene, room.camera);
    context!.present(); // on a phone nothing is shown without it
    last = goesOn ? at : 0;
    if (goesOn) ask();
  }
  const back = AppState.addEventListener("change", ask);
  const end = () => {
    if (ended) return;
    ended = true;
    cancelAnimationFrame(asked);
    back.remove();
    room.dispose();
    renderer.dispose();
    device.destroy();
  };
  void device.lost.then(() => {
    if (ended) return;
    end();
    onLost();
  });
  ask();
  return { turn: (by) => (room.turn(by), ask()), end };
}

/** `still` is the picture for everybody without the scene, `says` what a screen reader reads for both. */
export function RoomView({ still, says }: { still: ReactNode; says: string }) {
  const canvas = useRef<CanvasRef>(null);
  const show = useRef<Show | null>(null);
  const calm = useReducedMotion();
  const [size, setSize] = useState("");
  const [works, setWorks] = useState(true);

  useEffect(() => {
    if (!size || !works || !canvas.current) return;
    let left = false;
    void start(canvas.current, calm, () => setWorks(false))
      .catch(() => null)
      .then((made) => {
        if (left) return made?.end(); // the screen was left while it started
        show.current = made;
        if (!made) setWorks(false);
      });
    return () => {
      left = true;
      show.current?.end();
      show.current = null;
    };
  }, [size, works, calm]);

  return (
    <View style={styles.all}>
      <View style={styles.stage} accessible accessibilityRole="image" accessibilityLabel={says} onLayout={({ nativeEvent: { layout } }) => setSize(`${Math.round(layout.width)}x${Math.round(layout.height)}`)}>
        {still}
        {works && size ? <Canvas key={size} ref={canvas} style={StyleSheet.absoluteFill} /> : null}
      </View>
      {works ? (
        <View style={styles.row}>
          {([["From the left", -0.4], ["From the right", 0.4]] as const).map(([name, by]) => (
            <Pressable key={name} accessibilityRole="button" onPress={() => show.current?.turn(by)} style={styles.button}>
              <Text>{name}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}
    </View>
  );
}

const styles = StyleSheet.create({
  all: { gap: 16, alignItems: "center" },
  stage: { width: "100%", aspectRatio: 4 / 3, overflow: "hidden" },
  row: { flexDirection: "row", gap: 12 },
  button: { minHeight: 48, justifyContent: "center", paddingHorizontal: 16, borderWidth: 2, borderColor: palette.night, borderRadius: 8 },
});
```

- **Android 8 is the lowest version** (API 26, Expo's default is 24): set `minSdkVersion: 26` with `expo-build-properties`, or the build stops. Ask first: it
  shuts out older phones.
- The app needs a development build; Expo Go does not have the library. Take an exact version that is older than the project's cooldown: it changes every few weeks.
- `still` is a designed picture with the same message, not a coloured area.
- One canvas on a screen, and only while the screen is shown: unmount it when the screen loses the focus.
- Look at a release build on both systems, turn the scene, send the app to the background and bring it back. A simulator says nothing about the speed of a phone.
