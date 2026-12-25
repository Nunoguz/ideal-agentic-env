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
