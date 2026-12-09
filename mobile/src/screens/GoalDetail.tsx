import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { addMilestone, deleteGoal, deleteMilestone, getGoalDetail, setMilestone, updateGoal, type GoalDetailData } from "../api";
import { useAct, useLoad } from "../hooks";
import { useNav } from "../nav";
import { HIT, LIST_BOTTOM, MIN_TAP, type, useTheme, useTopBand } from "../theme";
import { Bar, Diamond, Icon, Loading, toast, ErrorBanner } from "../ui/kit";
import { GoalForm } from "./Goals";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const parse = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d, 12); };
const dm = (iso: string) => { const d = parse(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const dayDiff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
const localDate = (stamp: string) => { const d = new Date(stamp); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const KIND = { milestone: "Milestones", numeric: "Number", tasks: "Linked tasks" } as const;

/** Diamonds, one per milestone (28dp on the detail screen). Filled turmeric = done. */
function Chain({ done, total, size, open, fill }: { done: number; total: number; size: number; open: string; fill: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", gap: 4 }}>
      {Array.from({ length: Math.min(total, 14) }, (_, i) => (i < done ? <Diamond key={i} size={size} fill={fill} /> : <Diamond key={i} size={size} stroke={open} />))}
    </View>
  );
}
/** Bottom sheet for design 11: change a number goal with a stepper, quick adds, an exact value and a note. */
function UpdateSheet({ d, onClose, onSave }: { d: GoalDetailData; onClose: () => void; onSave: (value: number, note: string) => Promise<string | null> }) {
  const t = useTheme();
  const mono = undefined;
  const g = d.goal;
  const was = Number(g.current_value) || 0;
  const target = g.target_value ? Number(g.target_value) : null;
  const [val, setVal] = useState(was);
  const [exact, setExact] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const pct = (v: number) => (target ? Math.max(0, Math.min(100, Math.round((v / target) * 100))) : 0);
  const diff = val - was;
  const unit = g.unit ? ` ${g.unit}` : "";
  const set = (v: number) => { setVal(Math.max(0, Math.round(v * 100) / 100)); setExact(null); };

  async function save() {
    setBusy(true);
    const e = await onSave(val, note.trim());
    setBusy(false);
    if (e) setError(e);
  }

  return (
    <Modal transparent animationType="slide" onRequestClose={onClose}>
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end", backgroundColor: t.scrim }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, padding: 20, paddingBottom: 28 }}>
          <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: t.ruleStrong, marginBottom: 16 }} />
          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 17, fontWeight: "700" }}>Update progress</Text>
              <Text style={{ color: t.sub, fontSize: type.body, marginTop: 4 }}>{g.title} {"\u00b7"} was {was}</Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: t.sub, fontSize: 24 }}>{"\u00d7"}</Text>
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16 }}>
            <Pressable onPress={() => set(val - 1)} disabled={val <= 0} accessibilityRole="button" accessibilityLabel="Decrease"
              style={{ width: 56, height: 56, borderRadius: 14, borderWidth: 1, borderColor: t.ring, alignItems: "center", justifyContent: "center", opacity: val <= 0 ? 0.4 : 1 }}>
              <Text style={{ color: t.text, fontSize: 28 }}>{"\u2212"}</Text>
            </Pressable>
            <View style={{ alignItems: "center" }}>
              <Text accessibilityLiveRegion="polite" style={{ color: t.text, fontSize: 52, fontWeight: "700" }}>{val}</Text>
              {target ? <Text style={{ color: t.sub, fontSize: type.body }}>of {target}{unit}</Text> : null}
            </View>
            <Pressable onPress={() => set(val + 1)} accessibilityRole="button" accessibilityLabel="Increase"
              style={{ width: 56, height: 56, borderRadius: 14, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Icon name="plus" color={t.onAccent} size={26} />
            </Pressable>
          </View>

          {target ? (
            <View style={{ marginTop: 14 }}>
              <View style={{ height: 6, borderRadius: 3, backgroundColor: t.line, overflow: "hidden", flexDirection: "row" }}>
                <View style={{ width: `${Math.min(pct(was), pct(val))}%`, backgroundColor: t.turmeric }} />
                {pct(val) > pct(was) ? <View style={{ width: `${pct(val) - pct(was)}%`, backgroundColor: t.turmeric, opacity: 0.55 }} /> : null}
              </View>
              <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 8 }}>
                <Text style={{ color: t.sub, fontSize: type.body }}>{diff >= 0 ? "+" : "\u2212"}{Math.abs(diff)} since last update</Text>
                <Text style={{ color: t.text, fontFamily: mono, fontSize: type.body }}>{pct(was)}% {"\u2192"} {pct(val)}%</Text>
              </View>
            </View>
          ) : null}

          <View style={{ flexDirection: "row", marginTop: 18, gap: 10 }}>
            {[2, 5].map((n) => (
              <Pressable hitSlop={HIT} key={n} onPress={() => set(val + n)} accessibilityRole="button" accessibilityLabel={`Add ${n}`}
                style={{ flex: 1, minHeight: 56, borderRadius: 10, borderWidth: 1, borderColor: t.ring, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: t.text, fontSize: type.body }}>+{n}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setExact(exact === null ? String(val) : null)} accessibilityRole="button" style={{ flex: 2.2, minHeight: 56, borderRadius: 10, borderWidth: 1, borderColor: exact === null ? t.ring : t.accent, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: t.text, fontSize: type.body }}>Set exact value</Text>
            </Pressable>
          </View>
          {exact !== null ? (
            <TextInput value={exact} onChangeText={(s) => { setExact(s); const n = Number(s.replace(",", ".")); if (s.trim() && Number.isFinite(n) && n >= 0) setVal(n); }} autoFocus keyboardType="decimal-pad"
              accessibilityLabel="Exact value" selectionColor={t.accent}
              style={{ marginTop: 10, minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: t.accent, backgroundColor: t.bg, color: t.text, paddingHorizontal: 16, fontSize: 20, fontFamily: mono }} />
          ) : null}

          <Text style={{ color: t.text, fontSize: type.body, marginTop: 20, marginBottom: 8 }}>Note <Text style={{ color: t.sub }}>(optional)</Text></Text>
          <TextInput value={note} onChangeText={setNote} maxLength={500} placeholder="What changed?" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Note"
            style={{ minHeight: 52, borderRadius: 14, borderWidth: 1, borderColor: t.line, backgroundColor: t.bg, color: t.text, paddingHorizontal: 16, fontSize: type.body }} />
          {error ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 10 }}>{error}</Text> : null}
          <Pressable onPress={save} disabled={busy || diff === 0} accessibilityRole="button" accessibilityState={{ disabled: busy || diff === 0 }}
            style={{ marginTop: 18, minHeight: 52, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", opacity: busy || diff === 0 ? 0.5 : 1 }}>
            <Text style={{ color: t.onAccent, fontSize: 16, fontWeight: "700" }}>{busy ? "Saving..." : `Save \u00b7 ${val}${target ? ` of ${target}` : ""}`}</Text>
          </Pressable>
        </View>
      </KeyboardAvoidingView>
    </Modal>
  );
}

export function GoalDetail({ id }: { id: string }) {
  const t = useTheme();
  const nav = useNav();
  const act = useAct();
  const { data, error, loading, refreshing, reload, pull } = useLoad(() => getGoalDetail(id), [id]);
  const [menu, setMenu] = useState(false);
  const [sheet, setSheet] = useState(false);
  const [edit, setEdit] = useState(false);
  const [adding, setAdding] = useState<string | null>(null);
  const [reflect, setReflect] = useState<string | null>(null);
  const [later, setLater] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  // Set when saving a value completes the goal: the value before, so Undo can put it back (C11).
  const [undo, setUndo] = useState<number | null>(null);
  useEffect(() => {
    if (undo === null) return;
    const timer = setTimeout(() => setUndo(null), 6000);
    return () => clearTimeout(timer);
  }, [undo]);

  const run = async (fn: () => Promise<unknown>) => { const e = await act(fn); setMsg(e); await reload(); return e === null; };
  const g = data?.goal;
  const view = data?.view;
  const done = g?.status === "completed";

  async function saveValue(v: number, note: string): Promise<string | null> {
    // The server completes the goal when the value reaches the target and tells us so.
    let finish = false;
    const before = Number(g?.current_value) || 0;
    const e = await act(async () => { finish = !!(await updateGoal(id, { current_value: v, ...(note ? { note } : {}) })).completed; });
    if (e) return e;
    setSheet(false);
    if (finish) setUndo(before); else toast("Progress saved");
    await reload();
    return null;
  }
  const undoComplete = async () => { const prev = undo; setUndo(null); if (prev !== null) await run(() => updateGoal(id, { current_value: prev, status: "active" })); };
  const setStatus = (status: "active" | "paused" | "completed") => { setMenu(false); run(() => updateGoal(id, { status })); };
  const remove = () => { setMenu(false); Alert.alert("Delete goal?", g?.title ?? "", [
    { text: "Cancel", style: "cancel" },
    { text: "Delete", style: "destructive", onPress: async () => { const e = await act(() => deleteGoal(id)); if (e) return setMsg(e); toast("Goal deleted"); nav.pop(); } },
  ]); };
  const addMs = async () => {
    const title = (adding ?? "").trim();
    if (!title) return setAdding(null);
    if (await run(() => addMilestone(id, title))) setAdding(null);
  };

  const mono = undefined;
  useTopBand(g?.status === "completed" ? t.turmeric : null);
  const numeric = g?.type === "numeric";
  const pct = view?.pct ?? 0;

  // Completed screen facts (design 12).
  const started = g ? (g.started_at ?? g.created_at ?? "").slice(0, 10) : "";
  const completedDay = g?.completed_at ? localDate(g.completed_at) : null;
  const took = started && completedDay ? Math.max(0, dayDiff(started, completedDay)) : null;
  const early = completedDay && g?.target_date ? dayDiff(completedDay, g.target_date) : null;

  const menuItem = (label: string, onPress: () => void, color = t.text) => (
    <Pressable key={label} onPress={onPress} accessibilityRole="button" style={{ minHeight: 52, paddingHorizontal: 20, justifyContent: "center" }}>
      <Text style={{ color, fontSize: type.body }}>{label}</Text>
    </Pressable>
  );

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 4, backgroundColor: done ? t.turmeric : "transparent" }}>
        <Pressable onPress={nav.pop} accessibilityRole="button" accessibilityLabel="Back to Goals" style={{ flexDirection: "row", alignItems: "center", minHeight: MIN_TAP, paddingHorizontal: 8, flex: 1 }}>
          <Icon name="back" color={done ? t.onTurmeric : t.sub} size={18} /><Text style={{ color: done ? t.onTurmeric : t.sub, fontSize: 13, fontWeight: done ? "600" : "400", marginLeft: 4 }}>Goals</Text>
        </Pressable>
        <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="More actions" style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: done ? t.onTurmeric : t.sub, fontSize: 22, letterSpacing: 2 }}>{"\u2022\u2022\u2022"}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled" style={{ backgroundColor: t.bg }}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
        {error ? (
          <ErrorBanner title="Couldn't load goal" text={error} onRetry={reload} />
        ) : null}
        {msg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 8 }}>{msg}</Text> : null}
        {!data || !g ? (loading ? <Loading /> : null) : (
          <>
            {done ? (
              <View style={{ marginHorizontal: -20, paddingHorizontal: 20, paddingTop: 4, paddingBottom: 20, backgroundColor: t.turmeric, gap: 10 }}>
                <Text accessibilityRole="header" style={{ color: t.onTurmeric, fontSize: 28, fontWeight: "700", letterSpacing: -0.3, lineHeight: 30 }}>{g.title}</Text>
                {completedDay ? (
                  <Text style={{ color: t.onTurmericMuted, fontSize: 14, fontWeight: "500" }}>
                    Completed {dm(completedDay)}{early !== null ? ` \u00b7 ${early >= 0 ? `${early} days before target` : `${-early} days after target`}` : ""}
                  </Text>
                ) : <Text style={{ color: t.onTurmericMuted, fontSize: 14, fontWeight: "500" }}>Completed</Text>}
                {g.type === "milestone" && data.milestones.length ? <Chain done={data.milestones.filter((m) => m.done).length} total={data.milestones.length} size={22} open={t.onTurmericMuted} fill={t.onTurmeric} /> : null}
                <Text style={{ color: t.onTurmericMuted, fontSize: 12 }}>{view?.progress} {"\u00b7"} {g.category.charAt(0).toUpperCase() + g.category.slice(1)} {"\u00b7"} {{ yearly: "Year", quarterly: "Quarter", monthly: "Month", weekly: "Week" }[g.timeframe] ?? g.timeframe}</Text>
              </View>
            ) : (
              <>
                <Text accessibilityRole="header" style={{ color: t.text, fontSize: 30, fontWeight: "700", letterSpacing: -0.3, lineHeight: 32, marginTop: 8 }}>{g.title}</Text>
                <Text style={{ color: t.sub, fontSize: 12, marginTop: 6 }}>
                  <Text style={{ color: g.status === "active" ? t.turmeric : t.faint, fontWeight: "600" }}>{g.status === "active" ? "Active" : g.status === "paused" ? "Paused" : "Dropped"}</Text>
                  {" \u00b7 "}{g.category.charAt(0).toUpperCase() + g.category.slice(1)}{" \u00b7 "}{{ yearly: "Year", quarterly: "Quarter", monthly: "Month", weekly: "Week" }[g.timeframe] ?? g.timeframe}{" \u00b7 "}{KIND[g.type ?? "milestone"].toLowerCase()}
                </Text>
                {g.description ? <Text style={{ color: t.sub, fontSize: 14, lineHeight: 20, marginTop: 10 }}>{g.description}</Text> : null}
              </>
            )}

            {done ? (
              <View style={{ marginTop: 4 }}>
                <View style={{ flexDirection: "row", marginTop: 12 }}>
                  {[["Started", started ? dm(started) : "-"], ["Took", took !== null ? `${took} days` : "-"], ["Target", g.target_date ? dm(g.target_date) : "-"]].map(([k, v], i) => (
                    <View key={k} style={{ flex: 1, paddingLeft: i ? 14 : 0, borderLeftWidth: i ? 1 : 0, borderColor: t.line }}>
                      <Text style={{ color: t.faint, fontSize: 12 }}>{k}</Text>
                      <Text style={{ color: t.text, fontSize: 17, fontWeight: "600", marginTop: 2 }}>{v}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ marginTop: 26, gap: 4 }}>
                  <Text accessibilityRole="header" style={{ color: t.text, fontSize: 15, fontWeight: "600" }}>Reflection</Text>
                  {g.reflection && reflect === null ? (
                    <>
                      <Text style={{ color: t.text, fontSize: 14, lineHeight: 21, marginTop: 4 }}>{g.reflection}</Text>
                      <Pressable onPress={() => setReflect(g.reflection ?? "")} accessibilityRole="button" style={{ minHeight: MIN_TAP, justifyContent: "center" }}><Text style={{ color: t.accent, fontSize: 14 }}>Edit</Text></Pressable>
                    </>
                  ) : later && reflect === null ? (
                    <Pressable onPress={() => setReflect("")} accessibilityRole="button" style={{ minHeight: MIN_TAP, justifyContent: "center" }}><Text style={{ color: t.accent, fontSize: 14 }}>+ Add a reflection</Text></Pressable>
                  ) : (
                    <>
                      <Text style={{ color: t.sub, fontSize: 14 }}>What worked, and what would you do differently next time?</Text>
                      <TextInput value={reflect ?? ""} onChangeText={setReflect} multiline maxLength={2000} placeholder="A few lines for future you" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Reflection"
                        style={{ minHeight: 120, textAlignVertical: "top", marginTop: 10, borderRadius: 12, borderWidth: 1.5, borderColor: t.accent, backgroundColor: t.card, color: t.text, padding: 14, fontSize: 14 }} />
                      <View style={{ flexDirection: "row", gap: 10, marginTop: 10 }}>
                        <Pressable onPress={() => { setReflect(null); setLater(true); }} accessibilityRole="button" style={{ height: 48, paddingHorizontal: 24, borderRadius: 12, borderWidth: 1, borderColor: t.ring, justifyContent: "center" }}>
                          <Text style={{ color: t.text, fontSize: 15, fontWeight: "600" }}>Later</Text>
                        </Pressable>
                        <Pressable onPress={async () => { if (await run(() => updateGoal(id, { reflection: (reflect ?? "").trim() || null }))) { setReflect(null); toast("Reflection saved"); } }}
                          accessibilityRole="button" style={{ flex: 1, height: 48, borderRadius: 12, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
                          <Text style={{ color: t.onAccent, fontSize: 15, fontWeight: "700" }}>Save reflection</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              </View>
            ) : (
              <Pressable disabled={!numeric} onPress={() => setSheet(true)} accessibilityRole={numeric ? "button" : undefined} accessibilityLabel={numeric ? "Update progress" : undefined}
                style={{ marginTop: 16, gap: 10 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                  <Text style={{ color: t.text, fontSize: 40, fontWeight: "700" }}>{numeric ? Number(g.current_value) : `${Math.round(pct)}%`}{numeric && g.target_value ? <Text style={{ color: t.faint, fontSize: 24 }}> / {Number(g.target_value)}</Text> : null}</Text>
                  <Text style={{ color: t.sub, fontSize: 13 }}>{numeric ? `${Math.round(pct)}%${g.unit ? ` \u00b7 ${g.unit}` : ""}` : view?.progress}</Text>
                </View>
                {g.type === "milestone" && data.milestones.length ? <Chain done={data.milestones.filter((m) => m.done).length} total={data.milestones.length} size={28} open={t.diamondOpen} fill={t.turmeric} /> : <Bar pct={pct} color={g.status === "paused" ? t.faint : t.turmeric} />}
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ color: t.faint, fontSize: 12 }}>{view?.targetLabel ? `Target ${view.targetLabel}` : "No target date"}</Text>
                  {view?.daysLeft !== null && view?.daysLeft !== undefined ? (
                    <Text style={{ color: view.daysLeft < 0 ? t.accent : t.faint, fontSize: 12 }}>{view.daysLeft < 0 ? `${-view.daysLeft} days overdue` : `${view.daysLeft} days left`}</Text>
                  ) : null}
                </View>
              </Pressable>
            )}

            {numeric && !done ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 26 }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: "600" }}>Updates</Text>
                  <Pressable onPress={() => setSheet(true)} accessibilityRole="button" hitSlop={10}><Text style={{ color: t.accent, fontSize: type.body }}>+ Update</Text></Pressable>
                </View>
                {data.updates.length === 0 ? <Text style={{ color: t.sub, fontSize: type.body, marginTop: 10 }}>No updates yet.</Text> : data.updates.map((u) => (
                  <View key={u.id} style={{ flexDirection: "row", alignItems: "center", minHeight: 52, borderBottomWidth: 1, borderColor: t.divider }}>
                    <Text style={{ width: 70, color: t.sub, fontFamily: mono, fontSize: type.body }}>{dm(localDate(u.created_at))}</Text>
                    <Text style={{ color: t.text, fontFamily: mono, fontSize: type.body }}>{Number(u.value) - Number(u.delta)} {"\u2192"} {Number(u.value)}</Text>
                    {u.note ? <Text numberOfLines={1} style={{ flex: 1, color: t.sub, fontSize: type.small, marginLeft: 12 }}>{u.note}</Text> : null}
                  </View>
                ))}
              </>
            ) : null}

            {!done && (g.type === "milestone" || data.milestones.length > 0) ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 26 }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: "600" }}>Milestones</Text>
                  <Pressable onPress={() => setAdding("")} accessibilityRole="button" accessibilityLabel="Add milestone" hitSlop={10}><Text style={{ color: t.accent, fontSize: type.body }}>+ Add</Text></Pressable>
                </View>
                {data.milestones.map((m) => (
                  <Pressable key={m.id} onPress={() => run(() => setMilestone(id, m.id, { done: !m.done }))}
                    onLongPress={() => Alert.alert("Delete milestone?", m.title, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => deleteMilestone(id, m.id)) }])}
                    accessibilityRole="checkbox" accessibilityState={{ checked: m.done }} accessibilityLabel={m.title}
                    style={{ flexDirection: "row", alignItems: "center", minHeight: 60, borderBottomWidth: 1, borderColor: t.divider }}>
                    <View style={{ width: 28, marginRight: 12, alignItems: "center" }}>{m.done ? <Diamond size={18} fill={t.turmeric} /> : <Diamond size={18} stroke={t.faint} />}</View>
                    <Text style={{ flex: 1, color: m.done ? t.faint : t.text, fontSize: 15, textDecorationLine: m.done ? "line-through" : "none" }}>{m.title}</Text>
                  </Pressable>
                ))}
                {adding !== null ? (
                  <TextInput value={adding} onChangeText={setAdding} onSubmitEditing={addMs} onBlur={() => { if (!(adding ?? "").trim()) setAdding(null); }} autoFocus maxLength={200} returnKeyType="done"
                    placeholder="New milestone" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="New milestone"
                    style={{ minHeight: 52, marginTop: 10, borderRadius: 12, borderWidth: 1, borderColor: t.accent, backgroundColor: t.card, color: t.text, paddingHorizontal: 14, fontSize: type.body }} />
                ) : null}
                {data.milestones.length === 0 && adding === null ? <Text style={{ color: t.sub, fontSize: type.body, marginTop: 10 }}>No milestones yet.</Text> : null}
              </>
            ) : null}

            {data.tasks.length ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between", marginTop: 28 }}>
                  <Text style={{ color: t.text, fontSize: 15, fontWeight: "600" }}>Linked tasks</Text>
                  <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{data.tasks.filter((x) => x.status !== "done").length} open</Text>
                </View>
                {data.tasks.map((x) => {
                  const isDone = x.status === "done";
                  const when = x.due_date ? (x.due_date === view?.today ? "Today" : WD[parse(x.due_date).getDay()]) : "";
                  return (
                    <View key={x.id} style={{ flexDirection: "row", alignItems: "center", minHeight: 60, borderBottomWidth: 1, borderColor: t.divider }}>
                      <View style={{ width: 28, marginRight: 12, alignItems: "center" }}>{isDone ? <Diamond size={18} fill={t.turmeric} /> : <Diamond size={18} stroke={x.priority === "high" ? t.accent : t.faint} />}</View>
                      <Text numberOfLines={1} style={{ flex: 1, color: isDone ? t.faint : t.text, fontSize: 15, textDecorationLine: isDone ? "line-through" : "none" }}>{x.title}</Text>
                      <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body, marginLeft: 10 }}>{when}</Text>
                    </View>
                  );
                })}
              </>
            ) : null}
          </>
        )}
      </ScrollView>

      {sheet && data ? <UpdateSheet d={data} onClose={() => setSheet(false)} onSave={saveValue} /> : null}
      {edit ? <GoalForm id={id} onClose={() => setEdit(false)} onSaved={reload} /> : null}
      {menu ? (
        <Modal transparent animationType="fade" onRequestClose={() => setMenu(false)}>
          <Pressable style={{ flex: 1, backgroundColor: "#00000088", justifyContent: "flex-end" }} onPress={() => setMenu(false)} accessibilityLabel="Close menu">
            <View style={{ backgroundColor: t.card, borderTopLeftRadius: 20, borderTopRightRadius: 20, paddingVertical: 8, paddingBottom: 24 }}>
              {menuItem("Edit goal", () => { setMenu(false); setEdit(true); })}
              {done ? menuItem("Re-open goal", () => setStatus("active")) : menuItem("Mark completed", () => setStatus("completed"))}
              {!done ? (g?.status === "paused" ? menuItem("Resume goal", () => setStatus("active")) : menuItem("Pause goal", () => setStatus("paused"))) : null}
              {menuItem("Delete goal", remove, t.danger)}
            </View>
          </Pressable>
        </Modal>
      ) : null}
      {undo !== null ? (
        <View accessibilityLiveRegion="polite" style={{ position: "absolute", left: 20, right: 20, bottom: 20, minHeight: 52, borderRadius: 14, backgroundColor: t.seg, borderWidth: 1, borderColor: t.line, flexDirection: "row", alignItems: "center", paddingLeft: 16 }}>
          <Text style={{ flex: 1, color: t.text, fontSize: type.body }}>Goal completed</Text>
          <Pressable onPress={undoComplete} hitSlop={HIT} accessibilityRole="button" accessibilityLabel="Undo goal completed" style={{ minHeight: MIN_TAP, paddingHorizontal: 16, justifyContent: "center" }}>
            <Text style={{ color: t.accent, fontSize: type.body, fontWeight: "600" }}>Undo</Text>
          </Pressable>
        </View>
      ) : null}
    </View>
  );
}


