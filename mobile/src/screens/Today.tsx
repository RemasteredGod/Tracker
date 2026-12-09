import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "../ui/Text";
import { setDone, setHabit, type AgendaItem, type HabitView, type TaskView, type TodayData } from "../api";
import { useAct } from "../hooks";
import { useNav } from "../nav";
import { clearSpotlight, spotlightPending } from "../onboarding";
import { LIST_BOTTOM, useTheme, useTopBand, type Theme } from "../theme";
import { useToday } from "../today-cache";
import { Check, Diamond, ErrorBanner, Icon, Loading, toast } from "../ui/kit";

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const DAYS = ["Sunday", "Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday"];
const MONTHS = ["January", "February", "March", "April", "May", "June", "July", "August", "September", "October", "November", "December"];
/** "Friday, 4 December" from "2026-12-04". */
const longDate = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${DAYS[new Date(y, m - 1, d).getDay()]}, ${d} ${MONTHS[m - 1]}`; };
const inText = (m: number) => (m < 60 ? `in ${m} min` : `in ${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);
/** The day band runs 08:00 to 22:00. */
const DAY_START = 480, DAY_END = 1320;

function HabitsRow({ habits, onToggle, t }: { habits: HabitView[]; onToggle: (h: HabitView) => void; t: Theme }) {
  const shown = habits.filter((h) => h.scheduledToday).slice(0, 5);
  return (
    <View style={{ flexDirection: "row", gap: 4 }}>
      {shown.map((h) => (
        <Pressable key={h.id} onPress={() => onToggle(h)} accessibilityRole="checkbox" accessibilityState={{ checked: h.todayDone }}
          accessibilityLabel={`${h.todayDone ? "Undo" : "Check in"} ${h.name}, ${h.streakLabel}`}
          style={{ flex: 1, minHeight: 64, paddingVertical: 4, alignItems: "center", gap: 4 }}>
          {h.todayDone ? <Diamond size={30} fill={t.turmeric} /> : <Diamond size={30} fill={t.raised} stroke={t.faint} />}
          <Text numberOfLines={1} style={{ fontSize: 12, fontWeight: "500", color: t.text }}>{h.shortName || h.name}</Text>
          <Text style={{ fontSize: 11, fontWeight: "600", color: h.todayDone ? t.turmeric : t.faint }}>{h.streakLabel.endsWith("d") ? h.streakLabel : `${h.streakLabel} wk`}</Text>
        </Pressable>
      ))}
    </View>
  );
}

type PlanItem = { key: string; kind: "task" | "event"; title: string; start: number | null; end: number | null; done: boolean; taskId?: string; meta?: string };

export default function Today() {
  const t = useTheme();
  const { data, loadedAt, loading, refreshing, error, stale, reload, pull, retryNow } = useToday();
  const act = useAct();
  const nav = useNav();
  const [msg, setMsg] = useState<string | null>(null);
  const [tick, setTick] = useState(0);
  const [spot, setSpot] = useState(false);
  const [habitsY, setHabitsY] = useState<{ y: number; h: number } | null>(null);
  useTopBand(t.accent);
  useEffect(() => { const i = setInterval(() => setTick((n) => n + 1), 30000); return () => clearInterval(i); }, []);
  useEffect(() => { void spotlightPending().then(setSpot); }, []);

  const toggleTask = async (taskId: string, done: boolean) => {
    const e = await act(() => setDone(taskId, !done));
    setMsg(e);
    if (!e && !done) toast("Task done");
    reload();
  };
  const toggleHabit = async (h: HabitView) => {
    const e = await act(() => setHabit(h.id, !h.todayDone));
    setMsg(e);
    if (!e && !h.todayDone) toast("Habit checked in");
    reload();
  };

  const elapsed = loadedAt ? Math.floor((Date.now() - loadedAt) / 60000) : 0;
  const nowMin = Math.min(1439, (data?.nowMin ?? 0) + (stale ? 0 : elapsed));
  void tick;

  const title = data ? (data.name ? `${data.greeting}, ${data.name}` : data.greeting) : "";
  const upcoming: AgendaItem[] = data && !stale ? data.agenda.timed.filter((a) => !a.done && (a.endMin ?? a.startMin) >= nowMin) : [];
  const next = upcoming[0];
  const after = upcoming[1];

  // One plan: timed tasks and events in order, then tasks with no time. Overdue sits above it.
  const plan: PlanItem[] = data ? [
    ...data.agenda.timed.map((a) => ({ key: a.key, kind: a.kind, title: a.title, start: a.startMin, end: a.endMin, done: a.done, taskId: a.taskId, meta: a.location ?? undefined })),
    ...data.agenda.anytime.map((a) => ({ key: a.key, kind: "task" as const, title: a.title, start: null, end: null, done: a.done, taskId: a.taskId })),
  ] : [];
  const sub = (id?: string) => { const x = data?.todayTasks.find((v) => v.id === id); return x?.subtasks ? `${x.subtasks.done}/${x.subtasks.total}` : undefined; };
  const nowAt = plan.findIndex((p) => p.start !== null && p.start > nowMin);
  const openToday = data ? data.todayTasks.filter((x) => !x.done).length : 0;
  const counts = data ? `${openToday + data.overdue.length} tasks \u00b7 ${data.overdue.length} overdue \u00b7 ${data.agenda.timed.filter((a) => a.kind === "event").length} events` : "";
  const empty = !!data?.setup && !data.setup.hasTask && !data.setup.hasGoal && !data.setup.hasHabit;
  const pct = Math.max(0, Math.min(100, ((nowMin - DAY_START) / (DAY_END - DAY_START)) * 100));

  const row = (key: string, lead: React.ReactNode, titleEl: React.ReactNode, right: React.ReactNode, last?: boolean) => (
    <View key={key} style={{ flexDirection: "row", alignItems: "center", gap: 10, minHeight: 44, borderBottomWidth: last ? 0 : 1, borderColor: t.line }}>
      {lead}{titleEl}{right}
    </View>
  );
  const overdueRow = (x: TaskView) => row(`o${x.id}`,
    <View style={{ marginLeft: -12 }}><Check done={x.done} color={t.accent} onPress={() => toggleTask(x.id, x.done)} label={`Complete ${x.title}`} /></View>,
    <Text numberOfLines={1} style={{ flex: 1, marginLeft: -4, fontSize: 15, color: t.text }}>{x.title}</Text>,
    <Text style={{ fontSize: 13, fontWeight: "600", color: t.accent }}>{x.dueShort}</Text>);
  const planRow = (p: PlanItem) => {
    const time = p.start === null ? "" : p.end ? `${hhmm(p.start)}\u2013${hhmm(p.end)}` : hhmm(p.start);
    const lead = p.kind === "event"
      ? <View style={{ width: 44, marginLeft: -12, alignItems: "center" }}><View style={{ width: 8, height: 8, borderRadius: 2, backgroundColor: t.info }} /></View>
      : <View style={{ marginLeft: -12 }}><Check done={p.done} color={t.faint} onPress={() => p.taskId && toggleTask(p.taskId, p.done)} label={`${p.done ? "Reopen" : "Complete"} ${p.title}`} /></View>;
    const s = p.kind === "task" ? sub(p.taskId) : undefined;
    return row(p.key, lead,
      <View style={{ flex: 1, marginLeft: -4, flexDirection: "row", alignItems: "baseline", gap: 6 }}>
        <Text numberOfLines={1} style={{ flexShrink: 1, fontSize: 15, color: p.done ? t.faint : p.kind === "event" ? t.sub : t.text, textDecorationLine: p.done ? "line-through" : "none" }}>{p.title}</Text>
        {s ? <Text style={{ fontSize: 11, color: t.faint }}>{s}</Text> : null}
        {p.kind === "event" && p.meta ? <Text numberOfLines={1} style={{ fontSize: 12, color: t.faint, flexShrink: 1 }}>{p.meta}</Text> : null}
      </View>,
      <Text style={{ fontSize: 13, fontWeight: "600", color: p.kind === "event" ? t.info : t.text }}>{time}</Text>);
  };

  const spotlight = spot && habitsY && data;
  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled" scrollEnabled={!spotlight}
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.onAccent} progressBackgroundColor={t.card} />}>
        <View style={{ backgroundColor: t.accent, paddingTop: 18, paddingHorizontal: 20, paddingBottom: 16, gap: 12 }}>
          <View style={{ flexDirection: "row", alignItems: "flex-start", justifyContent: "space-between" }}>
            <View style={{ flex: 1, gap: 2 }}>
              <Text accessibilityRole="header" numberOfLines={1} adjustsFontSizeToFit minimumFontScale={0.7} style={{ fontSize: 32, fontWeight: "700", letterSpacing: -0.3, lineHeight: 34, color: t.onAccent }}>{data ? longDate(data.today) : "Today"}</Text>
              <Text style={{ fontSize: 14, fontWeight: "500", color: t.onMadderMuted }}>{empty && data ? `Welcome${data.name ? `, ${data.name}` : ""}` : title}</Text>
            </View>
            <Pressable onPress={() => nav.push({ name: "settings" })} accessibilityRole="button" accessibilityLabel="Settings"
              style={{ width: 44, height: 44, marginTop: -4, marginRight: -8, alignItems: "center", justifyContent: "center" }}>
              <View style={{ width: 32, height: 32, borderRadius: 16, borderWidth: 1.5, borderColor: t.onAccent, alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: t.onAccent, fontSize: 14, fontWeight: "700" }}>{(data?.name || "A").slice(0, 1).toUpperCase()}</Text>
              </View>
            </Pressable>
          </View>
          <View style={{ gap: 6 }}>
            <View accessibilityLabel={`Day ${Math.round(pct)} percent through, 08:00 to 22:00`} style={{ height: 4, borderRadius: 2, backgroundColor: "#1A090538" }}>
              <View style={{ width: `${pct}%`, height: 4, borderRadius: 2, backgroundColor: t.onAccent }} />
            </View>
            <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
              <Text style={{ fontSize: 12, fontWeight: "600", color: t.onMadderMuted }}>{hhmm(nowMin)}</Text>
              <Text style={{ fontSize: 12, fontWeight: "600", color: t.onMadderMuted }}>{counts}</Text>
              <Text style={{ fontSize: 12, fontWeight: "600", color: t.onMadderMuted }}>22:00</Text>
            </View>
          </View>
          {next ? (
            <Pressable onPress={() => nav.goTab("calendar")} accessibilityRole="button" accessibilityLabel={`Next: ${next.title} at ${hhmm(next.startMin)}. Open calendar`}
              style={{ flexDirection: "row", alignItems: "center", gap: 12, paddingVertical: 10, paddingHorizontal: 12, borderRadius: 10, backgroundColor: t.onAccent }}>
              <View style={{ minWidth: 44 }}>
                <Text style={{ fontSize: 11, fontWeight: "600", color: "#F08A6E" }}>Next</Text>
                <Text style={{ fontSize: 17, fontWeight: "600", color: "#EEE8DC" }}>{hhmm(next.startMin)}</Text>
              </View>
              <View style={{ flex: 1 }}>
                <Text numberOfLines={1} style={{ fontWeight: "500", color: "#EEE8DC" }}>{next.title}</Text>
                <Text numberOfLines={1} style={{ fontSize: 12, color: "#B0ADC2" }}>{inText(Math.max(0, next.startMin - nowMin))}{after ? ` \u00b7 then ${after.title} at ${hhmm(after.startMin)}` : ""}</Text>
              </View>
              <Icon name="forward" color="#B0ADC2" size={16} />
            </Pressable>
          ) : null}
        </View>

        {error ? <View style={{ paddingHorizontal: 20 }}><ErrorBanner title="Couldn't load today" text={error} onRetry={retryNow} /></View> : null}
        {msg ? <Text accessibilityRole="alert" style={{ color: t.accent, fontSize: 13, marginTop: 12, paddingHorizontal: 20 }}>{msg}</Text> : null}

        {!data ? (loading ? <View style={{ paddingHorizontal: 20 }}><Loading /></View> : null) : (
          <View style={{ opacity: stale ? 0.55 : 1 }}>
            <View onLayout={(e) => setHabitsY({ y: e.nativeEvent.layout.y, h: e.nativeEvent.layout.height })} style={{ paddingTop: 12, paddingHorizontal: 20, paddingBottom: 10, borderBottomWidth: 1, borderColor: t.line }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 6 }}>
                <Text accessibilityRole="header" style={{ fontSize: 15, fontWeight: "600", color: t.text }}>Habits</Text>
                <Pressable onPress={() => nav.goTab("habits")} hitSlop={10} accessibilityRole="button">
                  <Text style={{ fontSize: 13, fontWeight: "500", color: t.sub }}>{data.habitsDoneToday} of {data.habitsScheduledToday} {"\u00b7"} streaks</Text>
                </Pressable>
              </View>
              {data.habits.some((h) => h.scheduledToday) ? <HabitsRow habits={data.habits} onToggle={toggleHabit} t={t} /> : (
                <Pressable onPress={() => nav.goTab("habits")} accessibilityRole="button" style={{ minHeight: 44, justifyContent: "center" }}>
                  <Text style={{ color: t.sub, fontSize: 14 }}>No habits yet. Add one in Progress.</Text>
                </Pressable>
              )}
            </View>

            <View style={{ paddingHorizontal: 20, paddingTop: 8 }}>
              {data.overdue.length ? (
                <>
                  <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 4 }}>
                    <Text style={{ fontSize: 15, fontWeight: "600", color: t.accent }}>Overdue</Text>
                    <Text style={{ fontSize: 12, fontWeight: "600", color: t.accent }}>{data.overdue.length}</Text>
                  </View>
                  {data.overdue.map(overdueRow)}
                </>
              ) : null}
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingVertical: 4, marginTop: data.overdue.length ? 12 : 0 }}>
                <Text style={{ fontSize: 15, fontWeight: "600", color: t.text }}>Plan</Text>
                <View style={{ flexDirection: "row", alignItems: "center", gap: 12 }}>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><Diamond size={10} stroke={t.faint} /><Text style={{ fontSize: 11, color: t.faint }}>Task</Text></View>
                  <View style={{ flexDirection: "row", alignItems: "center", gap: 5 }}><View style={{ width: 7, height: 7, borderRadius: 2, backgroundColor: t.info }} /><Text style={{ fontSize: 11, color: t.faint }}>Google</Text></View>
                </View>
              </View>
              {plan.length === 0 ? (
                <Text style={{ color: t.sub, fontSize: 14, paddingVertical: 12 }}>Nothing planned today. Tap + to add a task.</Text>
              ) : plan.map((p, i) => (
                <View key={p.key}>
                  {i === nowAt && !stale ? (
                    <View style={{ flexDirection: "row", alignItems: "center", gap: 8, height: 14 }}>
                      <Text style={{ fontSize: 11, fontWeight: "600", color: t.accent }}>now {hhmm(nowMin)}</Text>
                      <View style={{ flex: 1, height: 1, backgroundColor: t.accent }} />
                    </View>
                  ) : null}
                  {planRow(p)}
                </View>
              ))}
            </View>
          </View>
        )}
      </ScrollView>

      {spotlight ? (
        <View style={{ position: "absolute", left: 0, right: 0, top: 0, bottom: 0, backgroundColor: "#0E1020BD" }}>
          <View style={{ position: "absolute", left: 8, right: 8, top: habitsY.y - 4 + 0, borderWidth: 2, borderColor: t.turmeric, borderRadius: 14, backgroundColor: t.bg, paddingTop: 4 }}>
            <View style={{ paddingHorizontal: 12, paddingTop: 8, paddingBottom: 6 }}>
              <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", paddingBottom: 6 }}>
                <Text style={{ fontSize: 15, fontWeight: "600", color: t.text }}>Habits</Text>
                <Text style={{ fontSize: 13, color: t.sub }}>{data!.habitsDoneToday} of {data!.habitsScheduledToday}</Text>
              </View>
              <HabitsRow habits={data!.habits} onToggle={() => {}} t={t} />
            </View>
          </View>
          <View style={{ position: "absolute", left: 20, right: 20, top: habitsY.y + habitsY.h + 16, backgroundColor: "#EEE8DC", borderRadius: 14, padding: 16, gap: 8 }}>
            <Text style={{ fontSize: 17, fontWeight: "700", color: "#1A1B2E" }}>Tap a diamond when it{"\u2019"}s done</Text>
            <Text style={{ fontSize: 13, color: "#4A4A64" }}>It fills in gold. Do it again tomorrow and the diamonds join into a streak you can see in Progress.</Text>
            <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 4 }}>
              <Text style={{ fontSize: 12, color: "#6B6985" }}>3 of 3</Text>
              <Pressable onPress={() => { setSpot(false); void clearSpotlight(); }} accessibilityRole="button" accessibilityLabel="Got it, start my day"
                style={{ height: 40, paddingHorizontal: 16, borderRadius: 10, backgroundColor: "#1A0905", alignItems: "center", justifyContent: "center" }}>
                <Text style={{ color: "#EEE8DC", fontWeight: "700", fontSize: 14 }}>Got it, start my day</Text>
              </Pressable>
            </View>
          </View>
        </View>
      ) : null}
    </View>
  );
}
