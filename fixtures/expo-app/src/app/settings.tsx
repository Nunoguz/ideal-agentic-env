import { Link } from "expo-router";
import { useEffect, useState } from "react";
import { Alert, Linking, ScrollView, Text } from "react-native";
import { api, session, waitingChanges } from "../app-state";
import { config } from "../config";
import { reportError } from "../crash/crash";
import { forgetPush, pushState, turnOnPush, type PushState } from "../push/push";
import { Button } from "../ui/controls";
import { space, type, useTheme } from "../ui/theme";

const PUSH = { on: "Notifications are on.", off: "Get a message when a task changes.", blocked: "Notifications are turned off in the system settings." };

export default function Settings() {
  const c = useTheme();
  const [push, setPush] = useState<PushState | null>(null);
  const [busy, setBusy] = useState(false);
  useEffect(() => void pushState().then(setPush), []);

  async function leave() {
    setBusy(true);
    await session.signOut(() => forgetPush(api));
  }
  async function signOut() {
    const waiting = await waitingChanges();
    if (!waiting) return leave();
    Alert.alert("Changes not sent", `${waiting} change(s) on this phone were not sent yet. Signing out deletes them.`, [
      { text: "Stay", style: "cancel" },
      { text: "Sign out", style: "destructive", onPress: () => void leave() },
    ]);
  }

  return (
    <ScrollView contentContainerStyle={{ padding: space.l, gap: space.m }}>
      {push ? <Text testID={`settings-push-${push}`} style={[type.body, { color: c.text }]}>{PUSH[push]}</Text> : null}
      {push === "off" ? <Button label="Turn on notifications" testID="settings-push-turn-on" kind="plain" onPress={() => void turnOnPush(api).then(setPush, reportError)} /> : null}
      {push === "blocked" ? <Button label="Open settings" testID="settings-push-open" kind="plain" onPress={() => void Linking.openSettings()} /> : null}
      {config.debugTools ? (
        <Link href="/debug" asChild>
          <Button label="Debug tools" testID="settings-debug" kind="plain" onPress={() => {}} />
        </Link>
      ) : null}
      <Button label="Sign out" testID="settings-sign-out" kind="danger" onPress={() => void signOut()} busy={busy} />
    </ScrollView>
  );
}
