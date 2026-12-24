// In test builds only (EXPO_PUBLIC_DEBUG_TOOLS=1): break the app on purpose and see what the report holds.
import * as Notifications from "expo-notifications";
import { ScrollView, Text } from "react-native";
import { useState } from "react";
import { useTasks } from "../app-state";
import { crashNative } from "../crash/crash";
import { Button } from "../ui/controls";
import { space, type, useTheme } from "../ui/theme";

export default function Debug() {
  const c = useTheme();
  const [broken, setBroken] = useState(false);
  const task = useTasks()?.[0];
  if (broken) throw new Error("render failed for ada@example.com, see https://example.com/reset?token=abc123");
  return (
    <ScrollView contentContainerStyle={{ padding: space.l, gap: space.m }}>
      <Text style={[type.body, { color: c.text }]}>This screen is not in a production build.</Text>
      <Button label="JavaScript error" testID="debug-js" kind="plain" onPress={() => setTimeout(() => { throw new Error("button failed for ada@example.com, Bearer abc.def.ghi"); }, 0)} />
      <Button label="Broken screen" testID="debug-render" kind="plain" onPress={() => setBroken(true)} />
      <Button label="Native crash" testID="debug-native" kind="plain" onPress={crashNative} />
      <Button
        label="Notify about the first task"
        testID="debug-notify"
        kind="plain"
        onPress={() => void Notifications.scheduleNotificationAsync({ content: { title: "A task changed", body: "Open it to see more.", data: { type: "task", id: task?.id } }, trigger: { type: Notifications.SchedulableTriggerInputTypes.TIME_INTERVAL, seconds: 3, channelId: "tasks" } })}
      />
    </ScrollView>
  );
}
