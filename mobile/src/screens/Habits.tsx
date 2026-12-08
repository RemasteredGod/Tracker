import { useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { createHabit, deleteHabit, getToday, listHabits, setHabit, updateHabit, type HabitCell, type HabitRaw } from "../api";
import { useAct, useLoad } from "../hooks";
import { MIN_TAP, type, useTheme } from "../theme";
import { Chips, Field, FormModal } from "../ui/Form";
import { Btn, Empty, ErrorBanner, Loading, Screen, Section, toast } from "../ui/kit";

const DAYS = ["M", "T", "W", "T", "F", "S", "S"];
const DAY_OPTS = ["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((label, v) => ({ v, label }));

function HabitForm({ habit, onClose, onSaved }: { habit: HabitRaw | null; onClose: () => void; onSaved: () => void }) {
  const act = useAct();
  const [name, setName] = useState(habit?.name ?? "");
  const [days, setDays] = useState<number[]>(habit?.days ?? []);
  const [weekly, setWeekly] = useState(habit?.target_per_week ? String(habit.target_per_week) : "");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  async function save() {
    if (!name.trim()) return setError("Name can't be empty.");
    const n = weekly ? Number(weekly) : null;
    if (n !== null && !(Number.isInteger(n) && n >= 1 && n <= 7)) return setError("Times per week must be 1 to 7.");
    setBusy(true);
    const body = { name: name.trim(), days: n ? [] : days, target_per_week: n };
    const err = await act(() => (habit ? updateHabit(habit.id, body) : createHabit(body)));
    setBusy(false);
    if (err) return setError(err);
    toast("Habit saved");
    onSaved();
    onClose();
  }
  const remove = () => Alert.alert("Delete habit?", "Its history is deleted too.", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => {
      const err = await act(() => deleteHabit(habit!.id));
      if (err) return setError(err);
      toast("Habit deleted");
      onSaved();
      onClose();
    } },
  ]);

  return (
    <FormModal title={habit ? "Edit habit" : "New habit"} onClose={onClose} onSave={save} onDelete={habit ? remove : undefined} busy={busy} error={error}>
      <Field label="Name" value={name} onChangeText={setName} maxLength={80} autoCapitalize="sentences" placeholder="e.g. Read 20 minutes" />
      <Field label="Times per week" hint="1 to 7. Leave empty to pick days below." value={weekly} onChangeText={setWeekly} keyboardType="number-pad" maxLength={1} />
      {!weekly ? (
        <Chips label="Days (none = every day)" options={DAY_OPTS} value={days}
          onPick={(d) => setDays((cur) => (cur.includes(d) ? cur.filter((x) => x !== d) : [...cur, d]))} />
      ) : null}
    </FormModal>
  );
}

export default function Habits() {
  const t = useTheme();
  const { data, error, loading, refreshing, reload } = useLoad(getToday);
  const raw = useLoad(listHabits);
  const act = useAct();
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<{ habit: HabitRaw | null } | null>(null);
  const color = (c: HabitCell) => (c === "done" ? t.ok : c === "missed" ? t.danger : t.raised);
  const refresh = () => { reload(); raw.reload(); };

  return (
    <Screen title="Habits" subtitle={data ? `${data.habitsDoneToday}/${data.habitsScheduledToday} done today` : undefined}
      refreshing={refreshing} onRefresh={refresh} right={<Btn label="+ New" onPress={() => setForm({ habit: null })} />}>
      <ErrorBanner text={error} onRetry={reload} />
      <ErrorBanner text={msg} />
      {!data ? (loading ? <Loading /> : null) : (
        <Section title="All habits" count={data.habits.length}>
          {data.habits.length === 0 ? <Empty icon="habits" text="No habits yet" hint="Tap + New to start one." /> : data.habits.map((h, i) => (
            <View key={h.id} style={{ padding: 14, borderBottomWidth: i === data.habits.length - 1 ? 0 : 1, borderColor: t.line }}>
              <View style={{ flexDirection: "row", alignItems: "center", marginBottom: 10, gap: 10 }}>
                <Pressable style={{ flex: 1, minHeight: MIN_TAP, justifyContent: "center" }} accessibilityRole="button" accessibilityLabel={`Edit ${h.name}`}
                  onPress={() => { const r = raw.data?.find((x) => x.id === h.id); if (r) setForm({ habit: r }); else setMsg("Habit details are still loading. Try again."); }}>
                  <Text style={{ color: t.text, fontSize: type.body, fontWeight: "600" }}>{h.name}</Text>
                  <Text style={{ color: t.sub, fontSize: type.small }}>{[h.frequencyLabel, h.streakLabel, h.bestLabel].filter(Boolean).join("  \u00b7  ")}</Text>
                </Pressable>
                {h.scheduledToday ? (
                  <Btn small kind={h.todayDone ? "soft" : "primary"} label={h.todayDone ? "Done" : "Check in"}
                    onPress={async () => { const e = await act(() => setHabit(h.id, !h.todayDone)); setMsg(e); if (!e && !h.todayDone) toast("Habit checked in"); reload(); }} />
                ) : null}
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                {h.week.map((c, i2) => (
                  <View key={i2} style={{ alignItems: "center" }}>
                    <View style={{ width: 32, height: 32, borderRadius: 8, backgroundColor: color(c), borderWidth: i2 === h.todayIndex ? 2 : 0, borderColor: t.accent }} />
                    <Text style={{ color: t.sub, fontSize: 11, marginTop: 2 }}>{DAYS[i2]}</Text>
                  </View>
                ))}
              </View>
            </View>
          ))}
        </Section>
      )}
      {form ? <HabitForm habit={form.habit} onClose={() => setForm(null)} onSaved={refresh} /> : null}
    </Screen>
  );
}
