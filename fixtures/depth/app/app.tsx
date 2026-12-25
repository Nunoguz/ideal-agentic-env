import { StatusBar } from "expo-status-bar";
import { StyleSheet, Text, View } from "react-native";
import Animated, { useAnimatedScrollHandler, useSharedValue } from "react-native-reanimated";
import { SafeAreaProvider, SafeAreaView } from "react-native-safe-area-context";
import { palette } from "./scene/tokens.ts";
import { IsoParts } from "./iso-parts.tsx";
import { Layers } from "./layers.tsx";
import { RoomView } from "./room-view.tsx";

const PARTS = [
  { name: "Base", colour: palette.cloth },
  { name: "Battery", colour: palette.wood },
  { name: "Light", colour: palette.light },
  { name: "Shade", colour: palette.cloth },
];
const hill = (colour: string, top: number) => <View style={{ position: "absolute", top, left: "-20%", width: "140%", height: 400, borderRadius: 300, backgroundColor: colour }} />;

export function App() {
  const scroll = useSharedValue(0);
  const onScroll = useAnimatedScrollHandler((e) => scroll.set(e.contentOffset.y));
  return (
    <SafeAreaProvider>
      <StatusBar style="light" />
      <Animated.ScrollView style={styles.page} onScroll={onScroll}>
        <Layers
          scroll={scroll}
          height={420}
          layers={[
            { depth: 0.2, picture: hill(palette.dusk, 230) },
            { depth: 0.6, picture: hill(palette.wood, 310) },
          ]}
        >
          <SafeAreaView style={styles.words}>
            <Text accessibilityRole="header" style={styles.title}>Pebble. A lamp for the last hour.</Text>
          </SafeAreaView>
        </Layers>
        <View style={styles.rest}>
          <IsoParts parts={PARTS} line={palette.night} />
          <RoomView
            says="A lamp on a small table beside a bed, in evening light."
            still={<View style={[StyleSheet.absoluteFill, { backgroundColor: palette.dusk }]} />}
          />
          <View style={{ height: 200 }} />
        </View>
      </Animated.ScrollView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  page: { flex: 1, backgroundColor: palette.night },
  words: { flex: 1, justifyContent: "center", padding: 24 },
  title: { color: palette.paper, fontSize: 28, fontWeight: "700", textAlign: "center" },
  rest: { backgroundColor: palette.paper, padding: 16 },
});
