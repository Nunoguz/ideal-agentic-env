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
