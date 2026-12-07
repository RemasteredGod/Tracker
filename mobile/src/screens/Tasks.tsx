import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { listTasks, quickAdd, setDone, type TaskRow } from "../api";
import { useAct, useLoad } from "../hooks";
import { priorityColor, useTheme } from "../theme";
import { TaskEditor } from "../ui/TaskEditor";
import { Btn, Empty, ErrorBanner, Loading, Screen, Section } from "../ui/kit";

export default function Tasks() {
  const t = useTheme();
  const [filter, setFilter] = useState<"open" | "done">("open");
  const { data, error, loading, refreshing, reload } = useLoad(() => listTasks(filter), [filter]);
  const act = useAct();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [editing, setEditing] = useState<TaskRow | null>(null);

  /** Runs a change, shows its error, reloads. Returns true on success. */
  const run = async (fn: () => Promise<unknown>) => {
    const err = await act(fn);
    setMsg(err);
    await reload();
    return err === null;
  };
  const add = async () => {
    const v = text.trim();
    if (!v) return;
    if (await run(() => quickAdd(v))) setText("");
  };

  return (
    <Screen title="Tasks" refreshing={refreshing} onRefresh={reload}>
      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        <TextInput
          value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" maxLength={300}
          placeholder='Add: "call mom tomorrow 5pm"' placeholderTextColor={t.sub}
          style={{ flex: 1, backgroundColor: t.card, color: t.text, borderWidth: 1, borderColor: t.line, borderRadius: 10, padding: 12, marginRight: 8 }}
        />
        <Btn label="Add" onPress={add} />
      </View>
      <View style={{ flexDirection: "row", marginBottom: 12 }}>
        <Btn label="Open" kind={filter === "open" ? "primary" : "ghost"} onPress={() => setFilter("open")} />
        <View style={{ width: 8 }} />
        <Btn label="Done" kind={filter === "done" ? "primary" : "ghost"} onPress={() => setFilter("done")} />
      </View>
      <ErrorBanner text={error} onRetry={reload} />
      <ErrorBanner text={msg} />
      {!data || loading ? (loading ? <Loading /> : null) : (
        <Section title={filter === "open" ? "Open" : "Done"} count={data.length}>
          {data.length === 0 ? <Empty text="Nothing here." /> : data.map((task) => (
            <View key={task.id} style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, borderBottomWidth: 1, borderColor: t.line }}>
              <Pressable onPress={() => run(() => setDone(task.id, task.status !== "done"))} hitSlop={8} accessibilityRole="checkbox"
                accessibilityState={{ checked: task.status === "done" }} accessibilityLabel={task.title} style={{ paddingVertical: 14, paddingRight: 12 }}>
                <View style={{ width: 24, height: 24, borderRadius: 12, borderWidth: 2, borderColor: priorityColor(t, task.priority), backgroundColor: task.status === "done" ? t.ok : "transparent" }} />
              </Pressable>
              <Pressable onPress={() => setEditing(task)} accessibilityRole="button" accessibilityLabel={`Edit ${task.title}`} style={{ flex: 1, paddingVertical: 12, minHeight: 48 }}>
                <Text style={{ color: t.text, fontSize: 16 }}>{task.title}</Text>
                <Text style={{ color: t.sub, fontSize: 12 }}>
                  {task.due_date ?? "No date"}{task.due_time ? ` ${task.due_time.slice(0, 5)}` : ""}  ·  {task.priority}
                </Text>
              </Pressable>
            </View>
          ))}
        </Section>
      )}
      <TaskEditor task={editing} onClose={() => setEditing(null)} onSaved={reload} />
    </Screen>
  );
}
