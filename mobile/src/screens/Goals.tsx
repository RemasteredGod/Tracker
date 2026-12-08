import { useEffect, useState } from "react";
import { Alert, Pressable, Text, View } from "react-native";
import { createGoal, deleteGoal, getGoal, listGoals, updateGoal, type GoalRaw } from "../api";
import { useAct, useLoad } from "../hooks";
import { useNav } from "../nav";
import { type, useTheme } from "../theme";
import { Chips, Field, FormModal } from "../ui/Form";
import { Bar, Btn, Empty, ErrorBanner, Loading, Pill, Screen, Section, toast } from "../ui/kit";

const TIMEFRAMES = ["weekly", "monthly", "quarterly", "yearly"].map((v) => ({ v, label: v }));
const STATUSES = ["active", "paused", "completed", "dropped"].map((v) => ({ v, label: v }));
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (s: string) => (s.trim() === "" ? null : Number(s));

function GoalForm({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved: () => void }) {
  const act = useAct();
  const [g, setG] = useState<Partial<GoalRaw>>({ timeframe: "monthly", status: "active", category: "personal" });
  const [target, setTarget] = useState("");
  const [current, setCurrent] = useState("");
  const [date, setDate] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [loaded, setLoaded] = useState(id === null);

  useEffect(() => {
    if (!id) return;
    getGoal(id).then((r) => {
      setG(r); setTarget(r.target_value?.toString() ?? ""); setCurrent(String(r.current_value ?? 0)); setDate(r.target_date ?? ""); setLoaded(true);
    }).catch((e) => { setError(e instanceof Error ? e.message : "Could not load goal"); });
  }, [id]);

  async function save() {
    if (!loaded) return;
    if (!g.title?.trim()) return setError("Title can't be empty.");
    if (date && !DATE.test(date)) return setError("Date must look like 2026-12-31.");
    const tv = num(target), cv = num(current);
    if ((tv !== null && !Number.isFinite(tv)) || (cv !== null && !Number.isFinite(cv))) return setError("Numbers only.");
    setBusy(true);
    const body = {
      title: g.title.trim(), category: g.category ?? "personal", timeframe: g.timeframe, status: g.status,
      target_date: date || null, target_value: tv, unit: g.unit ?? null, ...(cv !== null ? { current_value: cv } : {}),
    };
    const err = await act(() => (id ? updateGoal(id, body) : createGoal({ ...body, title: body.title })));
    setBusy(false);
    if (err) return setError(err);
    toast("Goal saved");
    onSaved();
    onClose();
  }
  const remove = () => Alert.alert("Delete goal?", g.title ?? "", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => {
      const err = await act(() => deleteGoal(id!));
      if (err) return setError(err);
      onSaved();
      onClose();
    } },
  ]);

  return (
    <FormModal title={id ? "Edit goal" : "New goal"} onClose={onClose} onSave={save} onDelete={id ? remove : undefined} busy={busy || !loaded} error={error}>
      <Field label="Title" value={g.title ?? ""} onChangeText={(v) => setG({ ...g, title: v })} maxLength={200} autoCapitalize="sentences" />
      <Field label="Category" value={g.category ?? ""} onChangeText={(v) => setG({ ...g, category: v })} maxLength={40} />
      <Chips label="Timeframe" options={TIMEFRAMES} value={g.timeframe ?? "monthly"} onPick={(v) => setG({ ...g, timeframe: v })} />
      {id ? <Chips label="Status" options={STATUSES} value={g.status ?? "active"} onPick={(v) => setG({ ...g, status: v as GoalRaw["status"] })} /> : null}
      <Field label="Target date (YYYY-MM-DD)" value={date} onChangeText={setDate} keyboardType="numbers-and-punctuation" maxLength={10} />
      <Field label="Target value (optional)" value={target} onChangeText={setTarget} keyboardType="decimal-pad" />
      <Field label="Current value" value={current} onChangeText={setCurrent} keyboardType="decimal-pad" />
      <Field label="Unit (optional)" value={g.unit ?? ""} onChangeText={(v) => setG({ ...g, unit: v })} maxLength={20} />
    </FormModal>
  );
}

export default function Goals() {
  const t = useTheme();
  const nav = useNav();
  const { data, error, loading, refreshing, reload } = useLoad(listGoals);
  const [form, setForm] = useState<{ id: string | null } | null>(null);

  return (
    <Screen title="Goals" refreshing={refreshing} onRefresh={reload} right={<Btn label="+ New" onPress={() => setForm({ id: null })} />}>
      <ErrorBanner text={error} onRetry={reload} />
      {!data ? (loading ? <Loading /> : null) : (
        <Section title="Goals" count={data.length}>
          {data.length === 0 ? <Empty icon="goals" text="No goals yet" hint="Tap + New to set one." /> : data.map((g, i) => (
            <Pressable key={g.id} onPress={() => nav.push({ name: "goal", id: g.id })} onLongPress={() => setForm({ id: g.id })} accessibilityRole="button" accessibilityLabel={`Edit ${g.title}`}
              style={{ padding: 16, minHeight: 48, borderBottomWidth: i === data.length - 1 ? 0 : 1, borderColor: t.line }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "center", marginBottom: 4, gap: 8 }}>
                <Text style={{ flex: 1, color: t.text, fontSize: type.body, fontWeight: "700" }}>{g.title}</Text>
                <Pill text={g.status} color={g.status === "completed" ? t.ok : g.status === "active" ? t.accent : t.faint} />
              </View>
              <Text style={{ color: t.sub, fontSize: type.small, marginBottom: 10 }}>
                {g.category}  {"\u00b7"}  {g.timeframe}{g.daysLeft !== null ? `  \u00b7  ${g.daysLeft} days left` : ""}
              </Text>
              <Bar pct={g.pct} color={g.status === "completed" ? t.ok : t.accent} />
              <Text style={{ color: t.sub, fontSize: type.small, marginTop: 6 }}>{g.progress}{g.target ? `  \u00b7  target ${g.target}` : ""}</Text>
            </Pressable>
          ))}
        </Section>
      )}
      {form ? <GoalForm id={form.id} onClose={() => setForm(null)} onSaved={reload} /> : null}
    </Screen>
  );
}
