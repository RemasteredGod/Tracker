import { useEffect, useState } from "react";
import { Alert, KeyboardAvoidingView, Modal, Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text, TextInput } from "../ui/Text";
import { addMilestone, deleteGoal, deleteMilestone, getGoalDetail, setMilestone, updateGoal, type GoalDetailData } from "../api";
import { useAct, useLoad } from "../hooks";
import { useNav } from "../nav";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, type, useTheme, type Theme } from "../theme";
import { Bar, Icon, Loading, toast } from "../ui/kit";
import { GoalForm } from "./Goals";

const MONTHS = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const parse = (iso: string) => { const [y, m, d] = iso.slice(0, 10).split("-").map(Number); return new Date(y, m - 1, d, 12); };
const dm = (iso: string) => { const d = parse(iso); return `${d.getDate()} ${MONTHS[d.getMonth()]}`; };
const dayDiff = (a: string, b: string) => Math.round((parse(b).getTime() - parse(a).getTime()) / 86_400_000);
const localDate = (stamp: string) => { const d = new Date(stamp); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const KIND = { milestone: "Milestones", numeric: "Number", tasks: "Linked tasks" } as const;

function Tag({ text, t, dot }: { text: string; t: Theme; dot?: string }) {
  return (
    <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: dot ? t.accentSoft : t.seg, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginRight: 10, marginBottom: 8 }}>
      {dot ? <View style={{ width: 8, height: 8, borderRadius: 4, backgroundColor: dot, marginRight: 8 }} /> : null}
      <Text style={{ color: dot ?? t.sub, fontSize: type.body }}>{text}</Text>
    </View>
  );
}

/** Bottom sheet for design 11: change a number goal with a stepper, quick adds, an exact value and a note. */
function UpdateSheet({ d, onClose, onSave }: { d: GoalDetailData; onClose: () => void; onSave: (value: number, note: string) => Promise<string | null> }) {
  const t = useTheme();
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
      <KeyboardAvoidingView behavior="padding" style={{ flex: 1, justifyContent: "flex-end", backgroundColor: "#000000aa" }}>
        <Pressable style={{ flex: 1 }} onPress={onClose} accessibilityLabel="Close" />
        <View style={{ backgroundColor: t.card, borderTopLeftRadius: 24, borderTopRightRadius: 24, borderWidth: 1, borderColor: t.line, padding: 20, paddingBottom: 28 }}>
          <View style={{ alignSelf: "center", width: 36, height: 4, borderRadius: 2, backgroundColor: t.faint, marginBottom: 16 }} />
          <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
            <View style={{ flex: 1 }}>
              <Text accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: "700" }}>Update progress</Text>
              <Text style={{ color: t.sub, fontSize: type.body, marginTop: 4 }}>{g.title} {"\u00b7"} was {was}</Text>
            </View>
            <Pressable onPress={onClose} accessibilityRole="button" accessibilityLabel="Close" style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
              <Text style={{ color: t.sub, fontSize: 24 }}>{"\u00d7"}</Text>
            </Pressable>
          </View>

          <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 16 }}>
            <Pressable onPress={() => set(val - 1)} disabled={val <= 0} accessibilityRole="button" accessibilityLabel="Decrease"
              style={{ width: 56, height: 56, borderRadius: 28, borderWidth: 1, borderColor: t.line, alignItems: "center", justifyContent: "center", opacity: val <= 0 ? 0.4 : 1 }}>
              <Text style={{ color: t.text, fontSize: 28 }}>{"\u2212"}</Text>
            </Pressable>
            <View style={{ alignItems: "center" }}>
              <Text accessibilityLiveRegion="polite" style={{ color: t.text, fontFamily: mono, fontSize: 52 }}>{val}</Text>
              {target ? <Text style={{ color: t.sub, fontSize: type.body }}>of {target}{unit}</Text> : null}
            </View>
            <Pressable onPress={() => set(val + 1)} accessibilityRole="button" accessibilityLabel="Increase"
              style={{ width: 56, height: 56, borderRadius: 28, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
              <Icon name="plus" color={t.onAccent} size={26} />
            </Pressable>
          </View>

          {target ? (
            <View style={{ marginTop: 14 }}>
              <View style={{ height: 8, borderRadius: 4, backgroundColor: t.line, overflow: "hidden", flexDirection: "row" }}>
                <View style={{ width: `${Math.min(pct(was), pct(val))}%`, backgroundColor: t.accent }} />
                {pct(val) > pct(was) ? <View style={{ width: `${pct(val) - pct(was)}%`, backgroundColor: t.accent, opacity: 0.45 }} /> : null}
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
                style={{ flex: 1, minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: t.line, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: t.text, fontSize: type.body }}>+{n}</Text>
              </Pressable>
            ))}
            <Pressable onPress={() => setExact(exact === null ? String(val) : null)} accessibilityRole="button" style={{ flex: 2.2, minHeight: 56, borderRadius: 14, borderWidth: 1, borderColor: exact === null ? t.line : t.accent, alignItems: "center", justifyContent: "center" }}>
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
            style={{ marginTop: 18, minHeight: 56, borderRadius: 16, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", opacity: busy || diff === 0 ? 0.5 : 1 }}>
            <Text style={{ color: t.onAccent, fontSize: 18, fontWeight: "700" }}>{busy ? "Saving..." : `Save \u00b7 ${val}${target ? ` of ${target}` : ""}`}</Text>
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

  const statusColor = g?.status === "completed" || g?.status === "active" ? t.accent : t.faint;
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
      <View style={{ flexDirection: "row", alignItems: "center", paddingHorizontal: 12, paddingTop: 4 }}>
        <Pressable onPress={nav.pop} accessibilityRole="button" accessibilityLabel="Back to Goals" style={{ flexDirection: "row", alignItems: "center", minHeight: MIN_TAP, paddingHorizontal: 8, flex: 1 }}>
          <Icon name="back" color={t.sub} size={20} /><Text style={{ color: t.sub, fontSize: type.body, marginLeft: 4 }}>Goals</Text>
        </Pressable>
        <Pressable onPress={() => setMenu(true)} accessibilityRole="button" accessibilityLabel="More actions" style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.sub, fontSize: 22, letterSpacing: 2 }}>{"\u2022\u2022\u2022"}</Text>
        </Pressable>
      </View>

      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
        {error ? (
          <Pressable onPress={reload} accessibilityRole="button" style={{ borderWidth: 1, borderColor: t.danger, borderRadius: 12, padding: 14, marginTop: 8 }}>
            <Text style={{ color: t.danger, fontSize: type.small }}>{error}</Text>
            <Text style={{ color: t.text, fontSize: type.small, fontWeight: "700", marginTop: 4 }}>Tap to retry</Text>
          </Pressable>
        ) : null}
        {msg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 8 }}>{msg}</Text> : null}
        {!data || !g ? (loading ? <Loading /> : null) : (
          <>
            {done ? (
              <View style={{ flexDirection: "row", alignItems: "center", backgroundColor: t.accentSoft, borderWidth: 1, borderColor: t.accent + "88", borderRadius: 16, padding: 16, marginTop: 8 }}>
                <View style={{ width: 44, height: 44, borderRadius: 22, backgroundColor: t.accent, alignItems: "center", justifyContent: "center", marginRight: 14 }}><Icon name="check" color={t.onAccent} size={24} /></View>
                <View style={{ flex: 1 }}>
                  <Text style={{ color: t.accent, fontSize: type.h2, fontWeight: "600" }}>Goal completed</Text>
                  {completedDay ? (
                    <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small, marginTop: 2 }}>
                      {dm(completedDay)}{early !== null ? ` \u00b7 ${early >= 0 ? `${early} days before target` : `${-early} days after target`}` : ""}
                    </Text>
                  ) : null}
                </View>
              </View>
            ) : null}

            <Text accessibilityRole="header" style={{ color: t.text, fontSize: 30, fontWeight: "700", letterSpacing: -0.4, marginTop: 20 }}>{g.title}</Text>
            <View style={{ flexDirection: "row", flexWrap: "wrap", marginTop: 14 }}>
              {done ? null : <Tag text={g.status === "active" ? "Active" : g.status === "paused" ? "Paused" : "Dropped"} t={t} dot={statusColor} />}
              <Tag text={g.category.charAt(0).toUpperCase() + g.category.slice(1)} t={t} />
              <Tag text={{ yearly: "Yearly", quarterly: "Quarterly", monthly: "Monthly", weekly: "Weekly" }[g.timeframe] ?? g.timeframe} t={t} />
              <Tag text={KIND[g.type ?? "milestone"]} t={t} />
            </View>
            {g.description ? <Text style={{ color: t.sub, fontSize: 17, lineHeight: 24, marginTop: 4 }}>{g.description}</Text> : null}

            {done ? (
              <View style={{ marginTop: 20 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                  <Text style={{ color: t.text, fontFamily: mono, fontSize: 40 }}>100%</Text>
                  <Text style={{ color: t.sub, fontSize: type.body }}>{view?.progress}</Text>
                </View>
                <View style={{ marginTop: 12 }}><Bar pct={100} color={t.accent} /></View>
                <View style={{ flexDirection: "row", gap: 10, marginTop: 20 }}>
                  {[["Started", started ? dm(started) : "-"], ["Took", took !== null ? `${took} days` : "-"], ["Target", g.target_date ? dm(g.target_date) : "-"]].map(([k, v]) => (
                    <View key={k} style={{ flex: 1, backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 14, padding: 14 }}>
                      <Text style={{ color: t.sub, fontSize: type.small }}>{k}</Text>
                      <Text style={{ color: t.text, fontFamily: mono, fontSize: 17, marginTop: 4 }}>{v}</Text>
                    </View>
                  ))}
                </View>
                <View style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 18, padding: 18, marginTop: 20 }}>
                  <Text style={{ color: t.text, fontSize: type.h2, fontWeight: "600" }}>Reflection</Text>
                  {g.reflection && reflect === null ? (
                    <>
                      <Text style={{ color: t.text, fontSize: type.body, lineHeight: 24, marginTop: 8 }}>{g.reflection}</Text>
                      <Pressable onPress={() => setReflect(g.reflection ?? "")} accessibilityRole="button" style={{ minHeight: MIN_TAP, justifyContent: "center" }}><Text style={{ color: t.accent, fontSize: type.body }}>Edit</Text></Pressable>
                    </>
                  ) : later && reflect === null ? (
                    <Pressable onPress={() => setReflect("")} accessibilityRole="button" style={{ minHeight: MIN_TAP, justifyContent: "center" }}><Text style={{ color: t.accent, fontSize: type.body }}>+ Add a reflection</Text></Pressable>
                  ) : (
                    <>
                      <Text style={{ color: t.sub, fontSize: type.body, marginTop: 6 }}>What worked, and what would you do differently next time?</Text>
                      <TextInput value={reflect ?? ""} onChangeText={setReflect} multiline maxLength={2000} placeholder="A few lines for future you" placeholderTextColor={t.faint} selectionColor={t.accent} accessibilityLabel="Reflection"
                        style={{ minHeight: 120, textAlignVertical: "top", marginTop: 14, borderRadius: 14, borderWidth: 1, borderColor: t.accent, backgroundColor: t.bg, color: t.text, padding: 14, fontSize: type.body }} />
                      <View style={{ flexDirection: "row", gap: 12, marginTop: 14 }}>
                        <Pressable onPress={() => { setReflect(null); setLater(true); }} accessibilityRole="button" style={{ minHeight: 52, paddingHorizontal: 24, borderRadius: 14, borderWidth: 1, borderColor: t.line, justifyContent: "center" }}>
                          <Text style={{ color: t.text, fontSize: 17 }}>Later</Text>
                        </Pressable>
                        <Pressable onPress={async () => { if (await run(() => updateGoal(id, { reflection: (reflect ?? "").trim() || null }))) { setReflect(null); toast("Reflection saved"); } }}
                          accessibilityRole="button" style={{ flex: 1, minHeight: 52, borderRadius: 14, backgroundColor: t.accent, alignItems: "center", justifyContent: "center" }}>
                          <Text style={{ color: t.onAccent, fontSize: 17, fontWeight: "700" }}>Save reflection</Text>
                        </Pressable>
                      </View>
                    </>
                  )}
                </View>
              </View>
            ) : (
              <Pressable disabled={!numeric} onPress={() => setSheet(true)} accessibilityRole={numeric ? "button" : undefined} accessibilityLabel={numeric ? "Update progress" : undefined}
                style={{ backgroundColor: t.card, borderWidth: 1, borderColor: t.line, borderRadius: 18, padding: 18, marginTop: 18 }}>
                <View style={{ flexDirection: "row", alignItems: "baseline", justifyContent: "space-between" }}>
                  {numeric ? (
                    <Text style={{ color: t.text, fontFamily: mono, fontSize: 40 }}>{Number(g.current_value)}{g.target_value ? <Text style={{ color: t.sub, fontSize: 24 }}> / {Number(g.target_value)}</Text> : null}</Text>
                  ) : <Text style={{ color: t.text, fontFamily: mono, fontSize: 40 }}>{Math.round(pct)}%</Text>}
                  <Text style={{ color: t.sub, fontSize: type.body }}>{numeric ? `${Math.round(pct)}%${g.unit ? ` \u00b7 ${g.unit}` : ""}` : view?.progress}</Text>
                </View>
                <View style={{ marginTop: 14 }}><Bar pct={pct} color={g.status === "paused" ? t.faint : t.accent} /></View>
                <View style={{ flexDirection: "row", justifyContent: "space-between", marginTop: 12 }}>
                  <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{view?.targetLabel ? `Target ${view.targetLabel}` : "No target date"}</Text>
                  {view?.daysLeft !== null && view?.daysLeft !== undefined ? (
                    <Text style={{ color: view.daysLeft < 0 ? t.warn : t.sub, fontFamily: mono, fontSize: type.small }}>{view.daysLeft < 0 ? `${-view.daysLeft} days overdue` : `${view.daysLeft} days left`}</Text>
                  ) : null}
                </View>
              </Pressable>
            )}

            {numeric && !done ? (
              <>
                <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 26 }}>
                  <Text style={{ color: t.text, fontSize: 22, fontWeight: "700" }}>Updates</Text>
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
                  <Text style={{ color: t.text, fontSize: 22, fontWeight: "700" }}>Milestones</Text>
                  <Pressable onPress={() => setAdding("")} accessibilityRole="button" accessibilityLabel="Add milestone" hitSlop={10}><Text style={{ color: t.accent, fontSize: type.body }}>+ Add</Text></Pressable>
                </View>
                {data.milestones.map((m) => (
                  <Pressable key={m.id} onPress={() => run(() => setMilestone(id, m.id, { done: !m.done }))}
                    onLongPress={() => Alert.alert("Delete milestone?", m.title, [{ text: "Cancel", style: "cancel" }, { text: "Delete", style: "destructive", onPress: () => run(() => deleteMilestone(id, m.id)) }])}
                    accessibilityRole="checkbox" accessibilityState={{ checked: m.done }} accessibilityLabel={m.title}
                    style={{ flexDirection: "row", alignItems: "center", minHeight: 60, borderBottomWidth: 1, borderColor: t.divider }}>
                    <View style={{ width: 24, height: 24, borderRadius: 5, backgroundColor: m.done ? t.accent : t.boxBg, borderWidth: m.done ? 0 : 1.5, borderColor: t.faint, alignItems: "center", justifyContent: "center", marginRight: 16 }}>
                      {m.done ? <Icon name="check" color={t.onAccent} size={16} /> : null}
                    </View>
                    <Text style={{ flex: 1, color: m.done ? t.faint : t.text, fontSize: 18, textDecorationLine: m.done ? "line-through" : "none" }}>{m.title}</Text>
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
                  <Text style={{ color: t.text, fontSize: 22, fontWeight: "700" }}>Linked tasks</Text>
                  <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>{data.tasks.filter((x) => x.status !== "done").length} open</Text>
                </View>
                {data.tasks.map((x) => {
                  const isDone = x.status === "done";
                  const when = x.due_date ? (x.due_date === view?.today ? "Today" : WD[parse(x.due_date).getDay()]) : "";
                  return (
                    <View key={x.id} style={{ flexDirection: "row", alignItems: "center", minHeight: 60, borderBottomWidth: 1, borderColor: t.divider }}>
                      <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: isDone ? 0 : 2, borderColor: x.priority === "high" ? t.warn : x.priority === "med" ? t.med : t.faint, backgroundColor: isDone ? t.line : "transparent", alignItems: "center", justifyContent: "center", marginRight: 14 }}>
                        {isDone ? <Icon name="check" color={t.sub} size={14} /> : null}
                      </View>
                      <Text numberOfLines={1} style={{ flex: 1, color: isDone ? t.faint : t.text, fontSize: 18, textDecorationLine: isDone ? "line-through" : "none" }}>{x.title}</Text>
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
