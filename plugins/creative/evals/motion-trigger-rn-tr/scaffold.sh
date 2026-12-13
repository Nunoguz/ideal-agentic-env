#!/bin/sh
# A small Expo app that already has Reanimated and Gesture Handler, so a React Native animation request lands in a
# real app and the rn-creative profile would detect it.
set -e
mkdir -p 'app/(tabs)' src/theme src/components
cat > package.json <<'JSON'
{
  "name": "shop-mobile",
  "private": true,
  "main": "expo-router/entry",
  "scripts": { "start": "expo start", "typecheck": "tsc --noEmit" },
  "dependencies": { "expo": "~58.0.0", "expo-router": "~58.1.0", "react": "19.3.0", "react-native": "0.88.2", "react-native-reanimated": "4.7.1", "react-native-worklets": "0.13.0", "react-native-gesture-handler": "~3.3.0" },
  "devDependencies": { "typescript": "~6.0.3" }
}
JSON
cat > src/theme/tokens.ts <<'TS'
export const color = { surface: "#FFFFFF", ink: "#1B1B1F", accent: "#FF5A36" };
export const space = { sm: 8, md: 16, lg: 24 };
export const motion = {
  duration: { micro: 140, exit: 260 },
  spring: { settle: { damping: 18, stiffness: 180 } },
};
TS
cat > src/components/ProductCard.tsx <<'TSX'
import { StyleSheet, Text, View } from "react-native";
import { color, space } from "../theme/tokens";
export function ProductCard({ name }: { name: string }) {
  return <View style={styles.card}><Text style={styles.name}>{name}</Text></View>;
}
const styles = StyleSheet.create({
  card: { backgroundColor: color.surface, padding: space.lg, borderRadius: space.md },
  name: { color: color.ink },
});
TSX
cat > 'app/(tabs)/discover.tsx' <<'TSX'
import { FlatList } from "react-native";
import { ProductCard } from "../../src/components/ProductCard";
const products = ["Linen shirt", "Canvas tote", "Wool beanie", "Trail runner"];
export default function Discover() {
  return <FlatList data={products} keyExtractor={(p) => p} renderItem={({ item }) => <ProductCard name={item} />} />;
}
TSX
printf '# DESIGN.md\n\n## Creative direction\n\nPlayful but precise. Motion language: cards feel like paper with a little weight; they settle, never bounce twice.\n' > DESIGN.md
