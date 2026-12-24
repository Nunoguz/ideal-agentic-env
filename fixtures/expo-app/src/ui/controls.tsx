import type { ComponentRef, Ref } from "react";
import { ActivityIndicator, Pressable, Text, TextInput, View, type TextInputProps } from "react-native";
import { space, type, useTheme } from "./theme";

type ButtonProps = { label: string; onPress: () => void; testID: string; busy?: boolean; kind?: "primary" | "plain" | "danger" };

export function Button({ label, onPress, testID, busy = false, kind = "primary" }: ButtonProps) {
  const c = useTheme();
  const primary = kind === "primary";
  return (
    <Pressable
      testID={testID}
      accessibilityRole="button"
      accessibilityState={{ busy, disabled: busy }}
      disabled={busy}
      onPress={onPress}
      style={({ pressed }) => ({ minHeight: 48, justifyContent: "center", alignItems: "center", paddingHorizontal: space.m, paddingVertical: space.s, borderRadius: 10, opacity: pressed ? 0.7 : 1, backgroundColor: primary ? c.accent : "transparent", borderWidth: primary ? 0 : 1, borderColor: c.line })}
    >
      {busy ? <ActivityIndicator color={primary ? c.onAccent : c.accent} /> : <Text style={[type.body, { fontWeight: "600", color: primary ? c.onAccent : kind === "danger" ? c.danger : c.accent }]}>{label}</Text>}
    </Pressable>
  );
}

export function Field({ label, testID, ref, ...input }: { label: string; testID: string; ref?: Ref<ComponentRef<typeof TextInput>> } & TextInputProps) {
  const c = useTheme();
  return (
    <View style={{ gap: 4 }}>
      <Text style={[type.small, { color: c.text }]}>{label}</Text>
      <TextInput ref={ref} testID={testID} accessibilityLabel={label} {...input} style={[type.body, { minHeight: 48, borderWidth: 1, borderColor: c.line, borderRadius: 10, paddingHorizontal: 12, color: c.text }]} />
    </View>
  );
}

export function Problem({ text, testID }: { text: string | null; testID: string }) {
  const c = useTheme();
  if (!text) return null;
  return (
    <Text testID={testID} accessibilityRole="alert" accessibilityLiveRegion="polite" style={[type.small, { color: c.danger }]}>
      {text}
    </Text>
  );
}
