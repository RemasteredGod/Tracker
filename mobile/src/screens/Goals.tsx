import { useEffect, useState } from "react";
import { Alert, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "../ui/Text";
import { createGoal, deleteGoal, getGoal, listGoals, updateGoal, type GoalRaw } from "../api";
import { useAct, useLoad } from "../hooks";
import { useNav } from "../nav";
import { HIT, LIST_BOTTOM, mono, type, useTheme } from "../theme";
import { Chips, Field, FormModal } from "../ui/Form";
import { Bar, Empty, Icon, Loading, ErrorBanner, toast } from "../ui/kit";

const TIMEFRAMES = ["weekly", "monthly", "quarterly", "yearly"].map((v) => ({ v, label: v }));
const STATUSES = ["active", "paused", "completed", "dropped"].map((v) => ({ v, label: v }));
const DATE = /^\d{4}-\d{2}-\d{2}$/;
const num = (s: string) => (s.trim() === "" ? null : Number(s));

export function GoalForm({ id, onClose, onSaved }: { id: string | null; onClose: () => void; onSaved: () => void }) {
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

type Frame = "all" | "yearly" | "quarterly" | "monthly" | "weekly";
type StatusFilter = "active" | "paused" | "completed" | "all";
const FRAMES: { v: Frame; label: string }[] = [{ v: "all", label: "All" }, { v: "yearly", label: "Year" }, { v: "quarterly", label: "Quarter" }, { v: "monthly", label: "Month" }, { v: "weekly", label: "Week" }];
const STATUS_OPTS: { v: StatusFilter; label: string }[] = [{ v: "active", label: "Active" }, { v: "paused", label: "Paused" }, { v: "completed", label: "Completed" }, { v: "all", label: "All" }];
const FRAME_NAME: Record<string, string> = { yearly: "Yearly", quarterly: "Quarterly", monthly: "Monthly", weekly: "Weekly" };

/** The line under a goal card: kind and progress, e.g. "Milestones - 3 of 6 done". */
export function goalDetailLine(g: { type: string; progress: string }): string {
  if (g.type === "numeric") return `Numeric \u00b7 ${g.progress}`;
  if (g.type === "tasks") return `Task-linked \u00b7 ${g.progress.replace("linked tasks", "tasks")}`;
  return `Milestones \u00b7 ${g.progress.replace(" milestones", " done")}`;
}

export default function Goals() {
  const t = useTheme();
  const nav = useNav();
  const { data, error, loading, refreshing, reload, pull } = useLoad(listGoals);
  const [form, setForm] = useState<{ id: string | null } | null>(null);
  const [frame, setFrame] = useState<Frame>("all");
  const [status, setStatus] = useState<StatusFilter>("active");
  const [menu, setMenu] = useState(false);

  const count = (s: string) => (data ?? []).filter((g) => g.status === s).length;
  const shown = (data ?? []).filter((g) => (frame === "all" || g.timeframe === frame) && (status === "all" || g.status === status));

  return (
    <ScrollView style={{ flex: 1, backgroundColor: t.bg }} contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 8, paddingBottom: LIST_BOTTOM }}
      refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
      <View style={{ flexDirection: "row", alignItems: "center", minHeight: 64 }}>
        <Text accessibilityRole="header" style={{ flex: 1, color: t.text, fontSize: type.title, fontWeight: "700", letterSpacing: -0.3 }}>Goals</Text>
        <Pressable onPress={() => setForm({ id: null })} accessibilityRole="button" accessibilityLabel="New goal"
          hitSlop={HIT} style={{ width: 36, height: 36, borderRadius: 10, borderWidth: 1, borderColor: t.line, alignItems: "center", justifyContent: "center" }}>
          <Icon name="plus" color={t.text} size={20} />
        </Pressable>
      </View>

      <ScrollView horizontal showsHorizontalScrollIndicator={false} style={{ marginTop: 8, marginHorizontal: -20 }} contentContainerStyle={{ paddingLeft: 20, paddingRight: 28 }}>
        {FRAMES.map((f) => {
          const on = frame === f.v;
          return (
            <Pressable hitSlop={HIT} key={f.v} onPress={() => setFrame(f.v)} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ height: 32, paddingHorizontal: 11, borderRadius: 16, marginRight: 6, justifyContent: "center", backgroundColor: on ? t.text : "transparent", borderWidth: on ? 0 : 1, borderColor: t.line }}>
              <Text numberOfLines={1} style={{ color: on ? t.bg : t.sub, fontSize: 13, fontWeight: "500" }}>{f.label}</Text>
            </Pressable>
          );
        })}
      </ScrollView>

      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 18, minHeight: 40 }}>
        <Text style={{ color: t.sub, fontSize: 13, flex: 1 }}>{count("active")} active {"\u00b7"} {count("paused")} paused {"\u00b7"} {count("completed")} completed</Text>
        <Pressable hitSlop={HIT} onPress={() => setMenu((m) => !m)} accessibilityRole="button" accessibilityLabel={`Status filter, ${status}`} style={{ minHeight: 40, justifyContent: "center", paddingLeft: 12, flexDirection: "row", alignItems: "center" }}>
          <Text style={{ color: t.text, fontSize: 14, fontWeight: "500", marginRight: 4 }}>{STATUS_OPTS.find((o) => o.v === status)!.label}</Text>
          <Icon name="down" color={t.sub} size={16} />
        </Pressable>
      </View>
      {menu ? (
        <View style={{ alignSelf: "flex-end", backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 12, marginTop: 4, overflow: "hidden" }}>
          {STATUS_OPTS.map((o) => (
            <Pressable key={o.v} onPress={() => { setStatus(o.v); setMenu(false); }} accessibilityRole="button" style={{ minHeight: 44, paddingHorizontal: 20, justifyContent: "center", backgroundColor: o.v === status ? t.seg : "transparent" }}>
              <Text style={{ color: t.text, fontSize: type.body }}>{o.label}</Text>
            </Pressable>
          ))}
        </View>
      ) : null}

      {error ? (
        <ErrorBanner title="Couldn't load goals" text={error} onRetry={reload} />
      ) : null}

      {!data ? (loading ? <Loading /> : null) : shown.length === 0 ? (
        <View style={{ marginTop: 40 }}>
          {data.length === 0
            ? <Empty icon="goals" iconSize={56} iconColor={t.ring} titleSize={18} text="No goals yet" hint="Pick something you want to reach." action={{ label: "Add a goal", onPress: () => setForm({ id: null }) }} />
            : <Empty text="No goals match this filter" />}
        </View>
      ) : shown.map((g) => (
        <Pressable key={g.id} onPress={() => nav.push({ name: "goal", id: g.id })} onLongPress={() => setForm({ id: g.id })} accessibilityRole="button"
          accessibilityLabel={`${g.title}, ${Math.round(g.pct)} percent. Long press to edit.`}
          style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 18, padding: 18, marginTop: 14 }}>
          <View style={{ flexDirection: "row", alignItems: "center" }}>
            <View style={{ backgroundColor: t.seg, borderRadius: 8, paddingHorizontal: 12, paddingVertical: 6 }}>
              <Text style={{ color: t.sub, fontSize: type.small }}>{g.category.charAt(0).toUpperCase() + g.category.slice(1)}</Text>
            </View>
            <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small, marginLeft: 12, flex: 1 }}>{FRAME_NAME[g.timeframe] ?? g.timeframe}</Text>
            {g.target ? <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>by {g.target.split(" ").slice(0, 2).join(" ")}</Text> : null}
          </View>
          <Text style={{ color: t.text, fontSize: 21, fontWeight: "600", marginTop: 14 }}>{g.title}</Text>
          <View style={{ flexDirection: "row", alignItems: "center", marginTop: 12 }}>
            <View style={{ flex: 1 }}><Bar pct={g.pct} color={g.status === "paused" ? t.faint : t.accent} /></View>
            <Text style={{ color: t.text, fontFamily: mono, fontSize: type.body, width: 52, textAlign: "right" }}>{Math.round(g.pct)}%</Text>
          </View>
          <Text style={{ color: t.sub, fontSize: type.body, marginTop: 14 }}>{goalDetailLine(g)}</Text>
        </Pressable>
      ))}
      {form ? <GoalForm id={form.id} onClose={() => setForm(null)} onSaved={reload} /> : null}
    </ScrollView>
  );
}