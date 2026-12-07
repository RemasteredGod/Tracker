import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Pressable, ScrollView, Text, TextInput, View } from "react-native";
import { deleteTask, updateTask, type Priority, type TaskRow } from "../api";
import { useSafeAreaInsets } from "react-native-safe-area-context";
import { useAct } from "../hooks";
import { useTheme } from "../theme";
import { Btn } from "./kit";

const PRIORITIES: Priority[] = ["low", "med", "high"];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function TaskEditor({ task, onClose, onSaved }: { task: TaskRow | null; onClose: () => void; onSaved: () => void }) {
  const t = useTheme();
  const act = useAct();
  const inset = useSafeAreaInsets();
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [date, setDate] = useState("");
  const [time, setTime] = useState("");
  const [priority, setPriority] = useState<Priority>("med");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    if (!task) return;
    setTitle(task.title);
    setNotes(task.notes ?? "");
    setDate(task.due_date ?? "");
    setTime(task.due_time ? task.due_time.slice(0, 5) : "");
    setPriority(task.priority);
    setError(null);
  }, [task]);

  if (!task) return null;
  const id = task.id;

  async function save() {
    if (!title.trim()) return setError("Title can't be empty.");
    if (date && !DATE.test(date)) return setError("Date must look like 2026-12-31.");
    if (time && !TIME.test(time)) return setError("Time must look like 17:30.");
    setBusy(true);
    const err = await act(() => updateTask(id, {
      title: title.trim(), notes: notes.trim() || null, due_date: date || null, due_time: date && time ? time : null, priority,
    }));
    setBusy(false);
    if (err) return setError(err);
    onSaved();
    onClose();
  }

  function remove() {
    Alert.alert("Delete task?", "This also deletes its subtasks.", [
      { text: "Cancel", style: "cancel" },
      {
        text: "Delete", style: "destructive",
        onPress: async () => {
          const err = await act(() => deleteTask(id));
          if (err) return setError(err);
          onSaved();
          onClose();
        },
      },
    ]);
  }

  const input = { borderWidth: 1, borderColor: t.line, backgroundColor: t.card, color: t.text, borderRadius: 10, padding: 12, fontSize: 16, marginBottom: 12 } as const;

  return (
    <Modal visible animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView style={{ flex: 1, backgroundColor: t.bg }} behavior="padding">
        <ScrollView contentContainerStyle={{ padding: 16, paddingTop: 16 + inset.top, paddingBottom: 24 + inset.bottom }} keyboardShouldPersistTaps="handled">
          <Text style={{ fontSize: 22, fontWeight: "700", color: t.text, marginBottom: 14 }}>Edit task</Text>
          <TextInput style={input} value={title} onChangeText={setTitle} placeholder="Title" placeholderTextColor={t.sub} maxLength={300} />
          <TextInput style={[input, { minHeight: 90, textAlignVertical: "top" }]} value={notes} onChangeText={setNotes} placeholder="Notes" placeholderTextColor={t.sub} multiline maxLength={5000} />
          <View style={{ flexDirection: "row", gap: 10 }}>
            <TextInput style={[input, { flex: 1 }]} value={date} onChangeText={setDate} placeholder="Date YYYY-MM-DD" placeholderTextColor={t.sub} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
            <TextInput style={[input, { width: 110 }]} value={time} onChangeText={setTime} placeholder="HH:MM" placeholderTextColor={t.sub} autoCapitalize="none" keyboardType="numbers-and-punctuation" />
          </View>
          <View style={{ flexDirection: "row", gap: 8, marginBottom: 16 }}>
            {PRIORITIES.map((p) => (
              <Pressable key={p} onPress={() => setPriority(p)} style={{
                flex: 1, padding: 10, borderRadius: 10, alignItems: "center", borderWidth: 1,
                borderColor: priority === p ? t.accent : t.line, backgroundColor: priority === p ? t.accent : t.card,
              }}>
                <Text style={{ color: priority === p ? "#fff" : t.text, fontWeight: "600" }}>{p === "med" ? "Medium" : p === "high" ? "High" : "Low"}</Text>
              </Pressable>
            ))}
          </View>
          {error ? <Text style={{ color: t.danger, marginBottom: 10 }}>{error}</Text> : null}
          <View style={{ gap: 8 }}>
            <Btn label={busy ? "Saving…" : "Save"} onPress={save} disabled={busy} />
            <Btn label="Cancel" kind="ghost" onPress={onClose} />
            <Btn label="Delete task" kind="danger" onPress={remove} />
          </View>
        </ScrollView>
      </KeyboardAvoidingView>
    </Modal>
  );
}
