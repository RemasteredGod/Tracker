import { useEffect, useState } from "react";
import { Alert } from "react-native";
import { deleteTask, updateTask, type Priority, type TaskRow } from "../api";
import { useAct } from "../hooks";
import { Chips, Field, FormModal } from "./Form";
import { toast } from "./kit";

const PRIORITIES: { v: Priority; label: string }[] = [{ v: "low", label: "Low" }, { v: "med", label: "Medium" }, { v: "high", label: "High" }];
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const TIME = /^([01]\d|2[0-3]):[0-5]\d$/;

export function TaskEditor({ task, onClose, onSaved }: { task: TaskRow | null; onClose: () => void; onSaved: () => void }) {
  const act = useAct();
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
    toast("Task saved");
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
          toast("Task deleted");
          onSaved();
          onClose();
        },
      },
    ]);
  }

  return (
    <FormModal title="Edit task" onClose={onClose} onSave={save} onDelete={remove} busy={busy} error={error}>
      <Field label="Title" value={title} onChangeText={setTitle} maxLength={300} autoCapitalize="sentences" />
      <Field label="Notes" value={notes} onChangeText={setNotes} maxLength={5000} multiline autoCapitalize="sentences"
        style={{ minHeight: 96, textAlignVertical: "top", paddingTop: 12 }} />
      <Field label="Due date" hint="Format 2026-12-31. Leave empty for no date." value={date} onChangeText={setDate} placeholder="YYYY-MM-DD" keyboardType="numbers-and-punctuation" maxLength={10} />
      <Field label="Due time" hint="Format 17:30. Needs a date." value={time} onChangeText={setTime} placeholder="HH:MM" keyboardType="numbers-and-punctuation" maxLength={5} />
      <Chips label="Priority" options={PRIORITIES} value={priority} onPick={setPriority} />
    </FormModal>
  );
}
