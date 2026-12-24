import { useColorScheme } from "react-native";

const light = { bg: "#ffffff", card: "#f2f4f7", text: "#101828", muted: "#475467", accent: "#175cd3", onAccent: "#ffffff", danger: "#b42318", line: "#667085" };
const dark: typeof light = { bg: "#0c111d", card: "#1d2939", text: "#f9fafb", muted: "#cfd4dc", accent: "#84adff", onAccent: "#0c111d", danger: "#fda29b", line: "#98a2b3" };

export const useTheme = () => (useColorScheme() === "dark" ? dark : light);
export const space = { s: 8, m: 16, l: 24 };
export const type = { title: { fontSize: 28, fontWeight: "700" }, body: { fontSize: 17 }, small: { fontSize: 15 } } as const;
