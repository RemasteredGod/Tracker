import { useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, useWindowDimensions, View } from "react-native";
import { Text } from "../ui/Text";
import { createHabit, deleteHabit, getTracker, listHabits, setHabit, updateHabit, type HabitRaw } from "../api";
import { useAct, useLoad } from "../hooks";
import { LIST_BOTTOM, MIN_TAP, mono, type, useTheme } from "../theme";
import { Chips, Field, FormModal } from "../ui/Form";
import { Icon, Loading, toast, ErrorBanner, Empty } from "../ui/kit";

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

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const GAP = 3;

export default function Habits() {
  const t = useTheme();
  const { width } = useWindowDimensions();
  const { data, error, loading, refreshing, reload, pull } = useLoad(getTracker);
  const raw = useLoad(listHabits);
  const act = useAct();
  const [msg, setMsg] = useState<string | null>(null);
  const [form, setForm] = useState<{ habit: HabitRaw | null } | null>(null);
  const refresh = () => { reload(); raw.reload(); };
  const pullAll = () => { pull(); raw.reload(); };

  // Heatmap cell size: what is left of the screen after padding, the weekday label column and gaps.
  const cell = Math.max(8, Math.floor((width - 40 - 34 - 22) / 20) - GAP);
  let lastLabel = -1;
  const check = async (id: string, done: boolean) => {
    const e = await act(() => setHabit(id, !done));
    setMsg(e);
    if (!e && !done) toast("Habit checked in");
    reload();
  };
  const date = data ? new Date(`${data.today}T12:00:00`) : null;
  const sub = data && date
    ? `${["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"][date.getDay()]} ${date.getDate()} ${MONTHS[date.getMonth()]} \u00b7 ${data.doneToday} of ${data.scheduledToday} done`
    : "";

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: LIST_BOTTOM }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pullAll} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 64 }}>
        <View style={{ flex: 1 }}>
          <Text accessibilityRole="header" style={{ color: t.text, fontSize: type.title, fontWeight: "700", letterSpacing: -0.3 }}>Tracker</Text>
          {sub ? <Text style={{ color: t.faint, fontFamily: mono, fontSize: type.tiny, marginTop: 4 }}>{sub}</Text> : null}
        </View>
        <Pressable onPress={() => setForm({ habit: null })} accessibilityRole="button" accessibilityLabel="Add a habit"
          style={{ minHeight: 48, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: t.line, flexDirection: "row", alignItems: "center" }}>
          <Icon name="plus" color={t.text} size={18} /><Text style={{ color: t.text, fontSize: type.body, fontWeight: "600", marginLeft: 6 }}>Habit</Text>
        </Pressable>
      </View>

      {error ? (
        <ErrorBanner title="Couldn't load habits" text={error} onRetry={reload} />
      ) : null}
      {msg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 8 }}>{msg}</Text> : null}

      {!data ? (loading ? <Loading /> : null) : (
        <>
          {data.habits.length === 0 ? (
            <Empty icon="tracker" text="No habits yet" hint="Small things you repeat. Start with one." action={{ label: "Add a habit", onPress: () => setForm({ habit: null }) }} />
          ) : data.habits.map((h, i) => (
            <View key={h.id} style={{ flexDirection: "row", alignItems: "center", minHeight: 88, borderBottomWidth: i === data.habits.length - 1 ? 0 : 1, borderColor: t.divider }}>
              <Pressable onPress={() => check(h.id, h.todayDone)} disabled={!h.scheduledToday} accessibilityRole="checkbox" accessibilityState={{ checked: h.todayDone, disabled: !h.scheduledToday }}
                accessibilityLabel={`${h.todayDone ? "Undo" : "Check in"} ${h.name}`} style={{ width: 56, height: 56, justifyContent: "center" }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, alignItems: "center", justifyContent: "center", borderWidth: h.todayDone ? 0 : 1, borderColor: t.line,
                  borderStyle: h.scheduledToday ? "solid" : "dashed", backgroundColor: h.todayDone ? t.accent : t.card }}>
                  {h.todayDone ? <Icon name="check" color={t.onAccent} size={24} /> : null}
                </View>
              </Pressable>
              <Pressable style={{ flex: 1, minHeight: MIN_TAP, justifyContent: "center", paddingLeft: 12 }} accessibilityRole="button" accessibilityLabel={`Edit ${h.name}`}
                onPress={() => { const r = raw.data?.find((x) => x.id === h.id); if (r) setForm({ habit: r }); else setMsg("Habit details are still loading. Try again."); }}>
                <Text style={{ color: t.text, fontSize: 19 }}>{h.name}</Text>
                <Text style={{ color: t.sub, fontSize: type.body, marginTop: 4 }}>{h.schedule}</Text>
              </Pressable>
              <View style={{ alignItems: "flex-end", paddingLeft: 8 }}>
                <Text style={{ color: h.todayDone && h.streak > 0 ? t.accent : t.text, fontFamily: mono, fontSize: 18 }}>{h.streak}{h.unit === "wk" ? " wk" : "d"}</Text>
                <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small, marginTop: 6 }}>best {h.best}{h.unit === "wk" ? " wk" : "d"}</Text>
              </View>
            </View>
          ))}

          {data.habits.length === 0 ? null : <View style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 18, padding: 16, marginTop: 28 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
              <Text style={{ color: t.text, fontSize: 16, fontWeight: "600" }}>All habits</Text>
              <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>last 20 weeks</Text>
            </View>
            <View accessible accessibilityLabel={`Heatmap of the last 20 weeks. ${data.weekPct} percent this week, ${data.monthPct} percent this month.`} style={{ marginTop: 16 }}>
              <View style={{ flexDirection: "row", paddingLeft: 22, height: 18 }}>
                {data.heatmap.map((c, i) => {
                  // A month name is skipped when the last one is less than 3 columns back, so two names never overlap.
                  const m = new Date(`${c.weekStart}T12:00:00`).getMonth();
                  const prev = i ? new Date(`${data.heatmap[i - 1].weekStart}T12:00:00`).getMonth() : -1;
                  const show = m !== prev && (lastLabel < 0 || i - lastLabel >= 3);
                  if (show) lastLabel = i;
                  return <View key={c.weekStart} style={{ width: cell + GAP }}>{show ? <Text numberOfLines={1} style={{ color: t.faint, fontFamily: mono, fontSize: 11, width: 3 * (cell + GAP) }}>{MONTHS[m]}</Text> : null}</View>;
                })}
              </View>
              <View style={{ flexDirection: "row" }}>
                <View style={{ width: 22 }}>
                  {["M", "", "W", "", "F", "", ""].map((d, i) => <Text key={i} style={{ height: cell + GAP, color: t.sub, fontFamily: mono, fontSize: 11 }}>{d}</Text>)}
                </View>
                {data.heatmap.map((c) => (
                  <View key={c.weekStart}>
                    {c.levels.map((lv, i) => (
                      <View key={i} style={{ width: cell, height: cell, margin: GAP / 2, borderRadius: 4, backgroundColor: lv < 0 ? "transparent" : t.heat[lv] }} />
                    ))}
                  </View>
                ))}
              </View>
            </View>
            <Text style={{ color: t.sub, fontSize: type.small, marginTop: 16 }}>{data.weekPct}% this week {"\u00b7"} {data.monthPct}% this month</Text>
            <View style={{ flexDirection: "row", justifyContent: "flex-end", alignItems: "center", marginTop: 8 }}>
              <Text style={{ color: t.sub, fontSize: type.tiny, marginRight: 6 }}>Less</Text>
              {t.heat.map((c) => <View key={c} style={{ width: 12, height: 12, borderRadius: 3, backgroundColor: c, marginRight: 4 }} />)}
              <Text style={{ color: t.sub, fontSize: type.tiny }}>More</Text>
            </View>
          </View>}
        </>
      )}
      {form ? <HabitForm habit={form.habit} onClose={() => setForm(null)} onSaved={refresh} /> : null}
    </ScrollView>
  );
}