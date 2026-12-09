import { useEffect, useState } from "react";
import { Alert, Pressable, View } from "react-native";
import { Text } from "../ui/Text";
import { createGoal, deleteGoal, getGoal, listGoals, updateGoal, type GoalCard, type GoalRaw } from "../api";
import { useAct, useLoad } from "../hooks";
import { useNav } from "../nav";
import { HIT, useTheme } from "../theme";
import { Chips, Field, FormModal } from "../ui/Form";
import { Bar, Diamond, Empty, Icon, Loading, ErrorBanner, toast } from "../ui/kit";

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
const FRAME_LABEL: Record<string, string> = { yearly: "Year", quarterly: "Quarter", monthly: "Month", weekly: "Week" };

/** The line under a goal card: kind and progress, e.g. "Milestones - 3 of 6 done". */
export function goalDetailLine(g: { type: string; progress: string }): string {
  if (g.type === "numeric") return `Numeric \u00b7 ${g.progress}`;
  if (g.type === "tasks") return `Task-linked \u00b7 ${g.progress.replace("linked tasks", "tasks")}`;
  return `Milestones \u00b7 ${g.progress.replace(" milestones", " done")}`;
}

/** Diamonds for a milestone goal: filled turmeric for each done one. Reads "3 of 6 milestones" from the progress text. */
function Chain({ progress, size = 16, t }: { progress: string; size?: number; t: ReturnType<typeof useTheme> }) {
  const m = /(\d+)\s+of\s+(\d+)/.exec(progress);
  if (!m) return null;
  const done = Number(m[1]), total = Math.min(Number(m[2]), 12);
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 3 }}>
      {Array.from({ length: total }, (_, i) => (i < done ? <Diamond key={i} size={size} fill={t.turmeric} /> : <Diamond key={i} size={size} stroke={t.diamondOpen} />))}
      <Text style={{ marginLeft: 8, fontSize: 12, color: t.sub }}>{progress}</Text>
    </View>
  );
}

/** Progress > Goals. `addSignal` goes up when the header "+ Goal" button is tapped. */
export default function Goals({ addSignal = 0, onCounts }: { addSignal?: number; onCounts?: (s: string) => void }) {
  const t = useTheme();
  const nav = useNav();
  const { data, error, loading, reload } = useLoad(listGoals);
  const [form, setForm] = useState<{ id: string | null } | null>(null);
  const [frame, setFrame] = useState<Frame>("all");
  const [showDone, setShowDone] = useState(false);
  useEffect(() => { if (addSignal) setForm({ id: null }); }, [addSignal]);

  const count = (s: string) => (data ?? []).filter((g) => g.status === s).length;
  useEffect(() => { if (data) onCounts?.(`${count("active")} active goals \u00b7 ${count("completed")} completed`); }, [data]); // eslint-disable-line react-hooks/exhaustive-deps
  const inFrame = (data ?? []).filter((g) => frame === "all" || g.timeframe === frame);
  const open = inFrame.filter((g) => g.status === "active" || g.status === "paused");
  const finished = inFrame.filter((g) => g.status === "completed");
  const sub = (g: GoalCard) => [g.category.charAt(0).toUpperCase() + g.category.slice(1), FRAME_LABEL[g.timeframe] ?? g.timeframe, g.target ? `by ${g.target.split(" ").slice(0, 2).join(" ")}` : null, g.daysLeft !== null && g.daysLeft >= 0 ? `${g.daysLeft} days left` : null].filter(Boolean).join(" \u00b7 ");

  const goalRow = (g: GoalCard) => {
    const paused = g.status === "paused";
    return (
      <Pressable key={g.id} onPress={() => nav.push({ name: "goal", id: g.id })} onLongPress={() => setForm({ id: g.id })} accessibilityRole="button"
        accessibilityLabel={`${g.title}, ${Math.round(g.pct)} percent. Long press to edit.`}
        style={{ gap: 8, paddingVertical: 12, borderBottomWidth: 1, borderColor: t.line, opacity: paused ? 0.6 : 1 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
          <Text numberOfLines={1} style={{ flex: 1, fontSize: 16, fontWeight: "600", color: t.text }}>{g.title}</Text>
          {paused ? <Text style={{ fontSize: 13, fontWeight: "600", color: t.sub }}>Paused</Text>
            : <Text style={{ fontSize: 15, fontWeight: "600", color: t.text }}>{`${Math.round(g.pct)}%`}</Text>}
        </View>
        {g.type === "milestone" ? <Chain progress={g.progress} t={t} /> : <Bar pct={g.pct} />}
        {!paused ? <Text style={{ fontSize: 12, color: t.faint }}>{g.type === "milestone" ? "" : `${g.progress} \u00b7 `}{sub(g)}</Text> : null}
      </Pressable>
    );
  };

  return (
    <View>
      <View style={{ flexDirection: "row", gap: 6, marginTop: 12, marginBottom: 4 }}>
        {FRAMES.map((f) => {
          const on = frame === f.v;
          return (
            <Pressable hitSlop={HIT} key={f.v} onPress={() => setFrame(f.v)} accessibilityRole="button" accessibilityState={{ selected: on }}
              style={{ height: 32, paddingHorizontal: 12, borderRadius: 16, justifyContent: "center", backgroundColor: on ? t.text : "transparent", borderWidth: on ? 0 : 1, borderColor: t.ring }}>
              <Text numberOfLines={1} style={{ color: on ? t.bg : t.sub, fontSize: 13, fontWeight: on ? "600" : "500" }}>{f.label}</Text>
            </Pressable>
          );
        })}
      </View>

      {error ? <ErrorBanner title="Couldn't load goals" text={error} onRetry={reload} /> : null}

      {!data ? (loading ? <Loading /> : null) : data.length === 0 ? (
        <View style={{ marginTop: 40 }}>
          <Empty icon="goals" iconSize={56} iconColor={t.ring} titleSize={18} text="No goals yet" hint="Pick something you want to reach." action={{ label: "Add a goal", onPress: () => setForm({ id: null }) }} />
        </View>
      ) : (
        <>
          {open.length === 0 ? <Text style={{ color: t.sub, fontSize: 14, marginTop: 24, textAlign: "center" }}>No goals match this filter.</Text> : open.map(goalRow)}
          {finished.length ? (
            <Pressable onPress={() => setShowDone((s) => !s)} accessibilityRole="button" accessibilityState={{ expanded: showDone }} style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", minHeight: 48 }}>
              <Text style={{ color: t.sub, fontSize: 14, fontWeight: "500" }}>Completed {"\u00b7"} {finished.length}</Text>
              <Icon name={showDone ? "down" : "forward"} color={t.sub} size={16} />
            </Pressable>
          ) : null}
          {showDone ? finished.map(goalRow) : null}
        </>
      )}
      {form ? <GoalForm id={form.id} onClose={() => setForm(null)} onSaved={reload} /> : null}
    </View>
  );
}

