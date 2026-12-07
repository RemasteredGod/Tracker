import { Pressable, Text, View } from "react-native";
import { priorityColor, useTheme } from "../theme";
import type { Priority } from "../api";

export interface TaskLike {
  id: string;
  title: string;
  priority: Priority;
  done: boolean;
  meta?: string;
  overdue?: boolean;
}

export function TaskItem({ task, onToggle, onOpen }: { task: TaskLike; onToggle: () => void; onOpen?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: 1, borderColor: t.line }}>
      <Pressable onPress={onToggle} hitSlop={8} accessibilityRole="checkbox" accessibilityState={{ checked: task.done }}
        style={{ padding: 14 }}>
        <View style={{
          width: 24, height: 24, borderRadius: 12, borderWidth: 2,
          borderColor: task.done ? t.ok : priorityColor(t, task.priority),
          backgroundColor: task.done ? t.ok : "transparent", alignItems: "center", justifyContent: "center",
        }}>
          {task.done ? <Text style={{ color: "#fff", fontSize: 14, fontWeight: "700" }}>✓</Text> : null}
        </View>
      </Pressable>
      <Pressable onPress={onOpen} style={{ flex: 1, paddingVertical: 12, paddingRight: 14 }}>
        <Text style={{ fontSize: 16, color: task.done ? t.sub : t.text, textDecorationLine: task.done ? "line-through" : "none" }}>
          {task.title}
        </Text>
        {task.meta ? <Text style={{ fontSize: 12, marginTop: 2, color: task.overdue ? t.danger : t.sub }}>{task.meta}</Text> : null}
      </Pressable>
    </View>
  );
}
