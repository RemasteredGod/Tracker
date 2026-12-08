import { Pressable, View } from "react-native";
import { Text } from "./Text";
import { MIN_TAP, priorityColor, type, useTheme } from "../theme";
import type { Priority } from "../api";
import { Check } from "./kit";

export interface TaskLike {
  id: string;
  title: string;
  priority: Priority;
  done: boolean;
  meta?: string;
  overdue?: boolean;
}

/** One task row: 48dp tick on the left, title and meta (tap to open) on the right. */
export function TaskItem({ task, onToggle, onOpen, last }: { task: TaskLike; onToggle: () => void; onOpen?: () => void; last?: boolean }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderBottomWidth: last ? 0 : 1, borderColor: t.line, paddingLeft: 4 }}>
      <Check done={task.done} color={priorityColor(t, task.priority)} onPress={onToggle} label={`${task.done ? "Reopen" : "Complete"} ${task.title}`} />
      <Pressable onPress={onOpen ?? onToggle} accessibilityRole="button" accessibilityLabel={onOpen ? `Edit ${task.title}` : task.title}
        style={{ flex: 1, paddingVertical: 10, paddingRight: 14, minHeight: MIN_TAP, justifyContent: "center" }}>
        <Text style={{ fontSize: type.body, color: task.done ? t.faint : t.text, textDecorationLine: task.done ? "line-through" : "none" }}>{task.title}</Text>
        {task.meta ? <Text style={{ fontSize: type.small, marginTop: 2, color: task.overdue ? t.danger : t.sub }}>{task.meta}</Text> : null}
      </Pressable>
    </View>
  );
}
