import { useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Text } from "../ui/Text";
import { createHabit, deleteHabit, getToday, getTracker, listHabits, setHabit, updateHabit, type HabitRaw } from "../api";
import { useAct, useLoad } from "../hooks";
import { useTheme } from "../theme";
import { Chips, Field, FormModal } from "../ui/Form";
import { Diamond, Loading, toast, ErrorBanner, Empty } from "../ui/kit";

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

export default function Habits({ addSignal = 0, onSub }: { addSignal?: number; onSub?: (s: string) => void }) {
  const t = useTheme();
  const { data, error, loading, reload } = useLoad(getTracker);
  const raw = useLoad(listHabits);
  const week = useLoad(getToday);
  const act = useAct();
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<{ habit: HabitRaw | null } | null>(null);
  const refresh = () => { reload(); raw.reload(); week.reload(); };
  useEffect(() => { if (addSignal) setForm({ habit: null }); }, [addSignal]);
  useEffect(() => { if (data) onSub?.(`Habits today: ${data.doneToday} of ${data.scheduledToday} \u00b7 this week ${data.weekPct}%`); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps

  const cells = (id: string) => week.data?.habits.find((h) => h.id === id);
  const check = async (id: string, done: boolean) => {
    const e = await act(() => setHabit(id, !done));
    setMsg(e);
    if (!e && !done) toast("Habit checked in");
    refresh();
  };
  const heat = (lv: number) => (lv < 0 ? "transparent" : t.heat[Math.min(lv, 4)]);

  return (
    <View>
      {error ? <ErrorBanner title="Couldn't load habits" text={error} onRetry={reload} /> : null}
      {msg ? <Text accessibilityRole="alert" style={{ color: t.accent, fontSize: 13, marginTop: 8 }}>{msg}</Text> : null}
      {!data ? (loading ? <Loading /> : null) : data.habits.length === 0 ? (
        <Empty icon="tracker" text="No habits yet" hint="Small things you repeat. Start with one." action={{ label: "Add a habit", onPress: () => setForm({ habit: null }) }} />
      ) : (
        <>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 16, paddingBottom: 6 }}>
            <Text accessibilityRole="header" style={{ flex: 1, fontSize: 15, fontWeight: "600", color: t.text }}>This week</Text>
            <View style={{ flexDirection: "row", width: 7 * 26, justifyContent: "space-between" }}>
              {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => <Text key={i} style={{ width: 26, textAlign: "center", fontSize: 10, color: i === (week.data?.habits[0]?.todayIndex ?? -1) ? t.accent : t.faint }}>{d}</Text>)}
            </View>
            <Text style={{ width: 44, textAlign: "right", fontSize: 10, color: t.faint }}>Streak</Text>
          </View>
          {data.habits.map((h) => {
            const w = cells(h.id);
            return (
              <View key={h.id} style={{ flexDirection: "row", alignItems: "center", minHeight: 52, borderBottomWidth: 1, borderColor: t.line }}>
                <Pressable style={{ flex: 1, minHeight: 44, justifyContent: "center" }} accessibilityRole="button" accessibilityLabel={`Edit ${h.name}`}
                  onPress={() => { const r = raw.data?.find((x) => x.id === h.id); if (r) setForm({ habit: r }); else setMsg("Habit details are still loading. Try again."); }}>
                  <Text numberOfLines={1} style={{ fontSize: 15, fontWeight: "500", color: t.text }}>{h.name}</Text>
                  <Text numberOfLines={1} style={{ fontSize: 12, color: t.faint }}>{h.schedule} {"\u00b7"} best {h.best}{h.unit === "wk" ? " wk" : "d"}</Text>
                </Pressable>
                <View style={{ flexDirection: "row", width: 7 * 26, justifyContent: "space-between" }}>
                  {Array.from({ length: 7 }, (_, i) => {
                    const c = w?.week[i];
                    const isToday = w ? i === w.todayIndex : false;
                    const node = c === "done" ? <Diamond size={24} fill={t.turmeric} /> : c === "future" ? <Diamond size={24} stroke={t.diamondOpen} dashed /> : c === "off" || !c ? <View style={{ width: 24, height: 24 }} /> : <Diamond size={24} stroke={t.diamondOpen} />;
                    return (
                      <Pressable key={i} disabled={!isToday || !h.scheduledToday} onPress={() => check(h.id, h.todayDone)} accessibilityRole="checkbox" accessibilityState={{ checked: c === "done" }}
                        accessibilityLabel={isToday ? `${h.todayDone ? "Undo" : "Check in"} ${h.name}` : `${h.name}, day ${i + 1}`} style={{ width: 26, height: 44, alignItems: "center", justifyContent: "center" }}>
                        {node}
                      </Pressable>
                    );
                  })}
                </View>
                <Text style={{ width: 44, textAlign: "right", fontSize: 15, fontWeight: "600", color: h.todayDone && h.streak > 0 ? t.turmeric : t.text }}>{h.streak}{h.unit === "wk" ? " wk" : "d"}</Text>
              </View>
            );
          })}

          <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginTop: 20, paddingBottom: 8 }}>
            <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "600", color: t.text }}>Last 20 weeks</Text>
            <Text style={{ fontSize: 12, color: t.faint }}>all habits {"\u00b7"} {data.monthPct}% this month</Text>
          </View>
          <View accessible accessibilityLabel={`Heatmap of the last 20 weeks. ${data.weekPct} percent this week, ${data.monthPct} percent this month.`} style={{ flexDirection: "row", justifyContent: "space-between" }}>
            {data.heatmap.map((c) => (
              <View key={c.weekStart} style={{ gap: 1 }}>
                {c.levels.map((lv, i) => <View key={i} style={{ width: 12, height: 12, alignItems: "center", justifyContent: "center" }}>{lv < 0 ? null : <Diamond size={12} fill={heat(lv)} />}</View>)}
              </View>
            ))}
          </View>
          <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 8, gap: 4 }}>
            <Text style={{ color: t.faint, fontSize: 11, marginRight: 4 }}>Fewer</Text>
            {t.heat.map((c) => <View key={c} style={{ width: 10, height: 10, borderRadius: 2, backgroundColor: c }} />)}
            <Text style={{ color: t.faint, fontSize: 11, marginLeft: 4 }}>More</Text>
          </View>
        </>
      )}
      {form ? <HabitForm habit={form.habit} onClose={() => setForm(null)} onSaved={refresh} /> : null}
    </View>
  );
}

