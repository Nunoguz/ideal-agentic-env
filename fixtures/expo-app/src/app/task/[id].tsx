import { useLocalSearchParams } from "expo-router";
import { ScrollView, Text } from "react-native";
import { useTasks } from "../../app-state";
import { space, type, useTheme } from "../../ui/theme";

// Opened by a notification or a deep link: the task may be gone, or not be on this phone yet.
export default function TaskScreen() {
  const c = useTheme();
  const { id } = useLocalSearchParams<{ id: string }>();
  const tasks = useTasks();
  const task = tasks?.find((t) => t.id === id);
  return (
    <ScrollView contentContainerStyle={{ padding: space.l, gap: space.s }}>
      <Text testID="task-title" accessibilityRole="header" style={[type.title, { color: c.text }]}>
        {tasks === null ? "" : (task?.title ?? "This task is not here any more")}
      </Text>
      {task ? <Text style={[type.body, { color: c.muted }]}>{task.done ? "Done" : "Open"}</Text> : null}
    </ScrollView>
  );
}
