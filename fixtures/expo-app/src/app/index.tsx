import { Link } from "expo-router";
import { useState } from "react";
import { FlatList, Pressable, Text, View } from "react-native";
import { SafeAreaView } from "react-native-safe-area-context";
import { change, syncNow, useTasks } from "../app-state";
import type { Task } from "../offline/tasks";
import { Button, Field } from "../ui/controls";
import { space, type, useTheme } from "../ui/theme";

const NOTE = { synced: "", waiting: "Waiting to be sent", refused: "The server did not accept this change" };

function Row({ task }: { task: Task }) {
  const c = useTheme();
  return (
    <Pressable
      testID={`tasks-item-${task.title}`}
      accessibilityRole="checkbox"
      accessibilityState={{ checked: task.done }}
      accessibilityLabel={[task.title, NOTE[task.state]].filter(Boolean).join(", ")}
      onPress={() => void change((s) => s.setDone(task, !task.done))}
      style={{ minHeight: 56, flexDirection: "row", alignItems: "center", gap: space.m, padding: space.m, backgroundColor: c.card, borderRadius: 10 }}
    >
      <View style={{ width: 24, height: 24, borderRadius: 6, borderWidth: 2, borderColor: c.accent, backgroundColor: task.done ? c.accent : "transparent", alignItems: "center", justifyContent: "center" }}>
        {task.done ? <Text style={{ color: c.onAccent, fontWeight: "700" }}>✓</Text> : null}
      </View>
      <View style={{ flex: 1 }}>
        <Text style={[type.body, { color: c.text, textDecorationLine: task.done ? "line-through" : "none" }]}>{task.title}</Text>
        {task.state === "synced" ? null : (
          <Text testID={`tasks-${task.state}`} style={[type.small, { color: task.state === "refused" ? c.danger : c.muted }]}>
            {NOTE[task.state]}
          </Text>
        )}
      </View>
    </Pressable>
  );
}

export default function Tasks() {
  const c = useTheme();
  const tasks = useTasks();
  const [title, setTitle] = useState("");
  const [pulling, setPulling] = useState(false);

  function add() {
    if (!title.trim()) return;
    void change((s) => s.add(title));
    setTitle("");
  }

  return (
    <SafeAreaView edges={["bottom", "left", "right"]} style={{ flex: 1, backgroundColor: c.bg }}>
      <View style={{ padding: space.m, gap: space.s }}>
        <Field label="New task" testID="tasks-new" value={title} onChangeText={setTitle} returnKeyType="done" onSubmitEditing={add} />
        <Button label="Add task" testID="tasks-add" onPress={add} />
      </View>
      <FlatList
        testID="tasks-list"
        data={tasks ?? []}
        keyExtractor={(t) => t.id}
        renderItem={({ item }) => <Row task={item} />}
        contentContainerStyle={{ padding: space.m, gap: space.s }}
        keyboardShouldPersistTaps="handled"
        refreshing={pulling}
        onRefresh={async () => {
          setPulling(true);
          await syncNow(true);
          setPulling(false);
        }}
        ListEmptyComponent={tasks ? <Text testID="tasks-empty" style={[type.body, { color: c.muted, textAlign: "center", padding: space.l }]}>No tasks yet. Add the first one above.</Text> : undefined}
      />
      <View style={{ padding: space.m }}>
        <Link href="/settings" asChild>
          <Button label="Settings" testID="tasks-settings" kind="plain" onPress={() => {}} />
        </Link>
      </View>
    </SafeAreaView>
  );
}
