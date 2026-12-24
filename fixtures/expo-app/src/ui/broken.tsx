import type { ErrorBoundaryProps } from "expo-router";
import { useEffect } from "react";
import { ScrollView, Text } from "react-native";
import { reportError } from "../crash/crash";
import { Button } from "./controls";
import { space, type, useTheme } from "./theme";

/** What a person sees in place of a screen that failed. Without it, the error ends the app, and its report may be lost. */
export function Broken({ error, retry }: ErrorBoundaryProps) {
  const c = useTheme();
  useEffect(() => reportError(error), [error]);
  return (
    <ScrollView style={{ backgroundColor: c.bg }} contentContainerStyle={{ flexGrow: 1, justifyContent: "center", padding: space.l, gap: space.m }}>
      <Text testID="broken-title" accessibilityRole="header" style={[type.title, { color: c.text }]}>This screen has a problem</Text>
      <Text style={[type.body, { color: c.muted }]}>Your tasks are still on this phone.</Text>
      <Button label="Try again" testID="broken-retry" onPress={() => void retry()} />
    </ScrollView>
  );
}
