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
