import { useState } from "react";
import { Pressable, Text, TextInput, View } from "react-native";
import { listTasks, quickAdd, setDone, type TaskRow } from "../api";
import { useAct, useLoad } from "../hooks";
import { MIN_TAP, type, useTheme } from "../theme";
import { TaskEditor } from "../ui/TaskEditor";
import { TaskItem } from "../ui/TaskItem";
import { Btn, Empty, ErrorBanner, Loading, Screen, Section, toast } from "../ui/kit";

export default function Tasks() {
  const t = useTheme();
  const [filter, setFilter] = useState<"open" | "done">("open");
  const { data, error, loading, refreshing, reload } = useLoad(() => listTasks(filter), [filter]);
  const act = useAct();
  const [text, setText] = useState("");
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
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
    if (!v || adding) return;
    setAdding(true);
    if (await run(() => quickAdd(v))) { setText(""); toast("Task added"); }
    setAdding(false);
  };

  return (
    <Screen title="Tasks" subtitle='Try "call mom tomorrow 5pm"' refreshing={refreshing} onRefresh={reload}>
      <View style={{ flexDirection: "row", marginBottom: 14, gap: 8 }}>
        <TextInput
          value={text} onChangeText={setText} onSubmitEditing={add} returnKeyType="done" maxLength={300} accessibilityLabel="New task"
          placeholder="Add a task" placeholderTextColor={t.faint} selectionColor={t.accent}
          style={{ flex: 1, minHeight: MIN_TAP, backgroundColor: t.card, color: t.text, borderWidth: 1, borderColor: t.line, borderRadius: 12, paddingHorizontal: 14, fontSize: type.body }}
        />
        <Btn label="Add" onPress={add} busy={adding} disabled={!text.trim()} />
      </View>
      <View style={{ flexDirection: "row", backgroundColor: t.raised, borderRadius: 12, padding: 4, marginBottom: 16 }}>
        {(["open", "done"] as const).map((f) => (
          <Pressable key={f} onPress={() => setFilter(f)} accessibilityRole="tab" accessibilityState={{ selected: filter === f }}
            style={{ flex: 1, minHeight: 40, alignItems: "center", justifyContent: "center", borderRadius: 9, backgroundColor: filter === f ? t.card : "transparent" }}>
            <Text style={{ color: filter === f ? t.text : t.sub, fontWeight: "700", fontSize: type.small }}>{f === "open" ? "Open" : "Done"}</Text>
          </Pressable>
        ))}
      </View>
      <ErrorBanner text={error} onRetry={reload} />
      <ErrorBanner text={msg} />
      {!data || loading ? (loading ? <Loading /> : null) : (
        <Section title={filter === "open" ? "Open" : "Done"} count={data.length}>
          {data.length === 0
            ? <Empty icon="tasks" text={filter === "open" ? "All clear" : "Nothing finished yet"} hint={filter === "open" ? "Add a task above." : "Completed tasks show up here."} />
            : data.map((task, i) => (
              <TaskItem key={task.id} last={i === data.length - 1}
                onToggle={() => run(() => setDone(task.id, task.status !== "done"))}
                onOpen={() => setEditing(task)}
                task={{
                  id: task.id, title: task.title, priority: task.priority, done: task.status === "done",
                  meta: `${task.due_date ?? "No date"}${task.due_time ? ` ${task.due_time.slice(0, 5)}` : ""}  \u00b7  ${task.priority === "med" ? "medium" : task.priority}`,
                }} />
            ))}
        </Section>
      )}
      <TaskEditor task={editing} onClose={() => setEditing(null)} onSaved={reload} />
    </Screen>
  );
}
