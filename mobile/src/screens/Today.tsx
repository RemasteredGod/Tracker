import { useEffect, useState } from "react";
import { Pressable, RefreshControl, ScrollView, View } from "react-native";
import { Text } from "../ui/Text";
import { quickAdd, setDone, setHabit, type AgendaItem, type TaskView, type TodayData } from "../api";
import { useAct } from "../hooks";
import { useNav } from "../nav";
import { HIT, LIST_BOTTOM, MIN_TAP, mono, priorityColor, type, useTheme, type Theme } from "../theme";
import { useToday } from "../today-cache";
import { Field, FormModal } from "../ui/Form";
import { Bar, Icon, Loading, toast, ErrorBanner, Empty } from "../ui/kit";

const hhmm = (m: number) => `${String(Math.floor(m / 60) % 24).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
const WD = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
const MON = ["Jan", "Feb", "Mar", "Apr", "May", "Jun", "Jul", "Aug", "Sep", "Oct", "Nov", "Dec"];
/** "Fri, 4 Dec" from "2026-12-04" (the design shows no year). */
const dateLine = (iso: string) => { const [y, m, d] = iso.split("-").map(Number); return `${WD[new Date(y, m - 1, d).getDay()]}, ${d} ${MON[m - 1]}`; };
const clock = (s: number) => `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
const inText = (m: number) => (m < 60 ? `in ${m}m` : `in ${Math.floor(m / 60)}h ${String(m % 60).padStart(2, "0")}m`);

function Heading({ title, note, link, onLink }: { title: string; note?: string; link?: string; onLink?: () => void }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "baseline", marginTop: 28, marginBottom: 8, minHeight: 32 }}>
      <Text accessibilityRole="header" style={{ color: t.text, fontSize: 22, fontWeight: "700", letterSpacing: -0.3 }}>{title}</Text>
      {note ? <Text style={{ color: t.faint, fontSize: type.small, fontFamily: mono, marginLeft: 10 }}>{note}</Text> : null}
      <View style={{ flex: 1 }} />
      {link ? (
        <Pressable onPress={onLink} accessibilityRole="button" hitSlop={12}><Text style={{ color: t.sub, fontSize: type.body }}>{link}</Text></Pressable>
      ) : null}
    </View>
  );
}

function Banner({ failed, loadedAt, nextIn, hasData, onRetry, t }: { failed: boolean; loadedAt: number | null; nextIn: number; hasData: boolean; onRetry: () => void; t: Theme }) {
  if (!failed) return null;
  const d = loadedAt ? new Date(loadedAt) : null;
  const when = d ? `${String(d.getHours()).padStart(2, "0")}:${String(d.getMinutes()).padStart(2, "0")}` : null;
  return (
    <View accessibilityRole="alert" style={{ backgroundColor: t.warnSoft, borderColor: t.warn + "55", borderWidth: 1, borderRadius: 16, padding: 16, marginTop: 16 }}>
      <View style={{ flexDirection: "row", alignItems: "center" }}>
        <Icon name="wifioff" color={t.warn} size={22} />
        <Text style={{ color: t.warn, fontSize: 17, fontWeight: "700", marginLeft: 12 }}>Can{"\u2019"}t reach the server</Text>
      </View>
      <Text style={{ color: t.text, fontSize: type.body, marginTop: 4 }}>
        {hasData && when ? `Showing what loaded at ${when}. ` : "Nothing is saved on this device yet. "}Changes won{"\u2019"}t save until you{"\u2019"}re back online.
      </Text>
      <View style={{ flexDirection: "row", alignItems: "center", justifyContent: "space-between", marginTop: 12 }}>
        <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>Next try in {clock(nextIn)}</Text>
        <Pressable hitSlop={HIT} onPress={onRetry} accessibilityRole="button" accessibilityLabel="Retry now"
          style={{ minHeight: 44, paddingHorizontal: 18, borderRadius: 12, borderWidth: 1, borderColor: t.warn, flexDirection: "row", alignItems: "center" }}>
          <Icon name="refresh" color={t.warn} size={16} />
          <Text style={{ color: t.warn, fontSize: type.body, fontWeight: "600", marginLeft: 8 }}>Retry now</Text>
        </Pressable>
      </View>
    </View>
  );
}

/** Pill with an optional icon; `value` is set in the mono font like the design. */
function Chip({ label, value, after, icon }: { label?: string; value: string; after?: string; icon?: "flame" }) {
  const t = useTheme();
  return (
    <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderColor: t.line, backgroundColor: t.card, borderRadius: 999, paddingHorizontal: 14, paddingVertical: 8, marginRight: 10, marginBottom: 8 }}>
      {icon ? <View style={{ marginRight: 8 }}><Icon name={icon} color={t.accent} size={14} /></View> : null}
      <Text style={{ color: t.sub, fontSize: type.body }}>
        {label ? `${label} ` : ""}<Text style={{ color: t.text, fontFamily: mono }}>{value}</Text>{after ?? ""}
      </Text>
    </View>
  );
}

function SetupCard({ setup, goTab, t }: { setup: NonNullable<TodayData["setup"]>; goTab: (k: string) => void; t: Theme }) {
  const rows = [
    { done: setup.calendarLinked, title: setup.calendarLinked ? "Google Calendar connected" : "Connect Google Calendar", sub: setup.calendarLinked ? "Read-only from your iCal link" : "Add your iCal link on the website", go: undefined },
    { done: setup.hasTask, title: "Add your first task", sub: "Try \u201cPlan the week sun 9am #personal\u201d", go: "tasks" },
    { done: setup.hasGoal, title: "Set a goal", sub: "Milestones, a number, or linked tasks", go: "goals" },
    { done: setup.hasHabit, title: "Add a habit", sub: "Daily, set weekdays, or a few times a week", go: "habits" },
  ];
  const n = rows.filter((r) => r.done).length;
  return (
    <View style={{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 16, marginTop: 20, overflow: "hidden" }}>
      <View style={{ padding: 16 }}>
        <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline" }}>
          <Text style={{ color: t.text, fontSize: 18, fontWeight: "700" }}>Get set up</Text>
          <Text style={{ color: t.faint, fontFamily: mono, fontSize: type.small }}>{n} of 4</Text>
        </View>
        <View style={{ marginTop: 12 }}><Bar pct={(n / 4) * 100} color={t.accent} /></View>
      </View>
      {rows.map((r) => (
        <Pressable hitSlop={HIT} key={r.title} disabled={r.done || !r.go} onPress={() => r.go && goTab(r.go)} accessibilityRole="button" accessibilityLabel={`${r.title}${r.done ? ", done" : ""}`}
          style={{ flexDirection: "row", alignItems: "center", minHeight: 64, paddingHorizontal: 16, borderTopWidth: 1, borderColor: t.line }}>
          <View style={{ width: 28, height: 28, borderRadius: 14, alignItems: "center", justifyContent: "center", marginRight: 14,
            backgroundColor: r.done ? t.accent : "transparent", borderWidth: r.done ? 0 : 1, borderStyle: "dashed", borderColor: t.faint }}>
            {r.done ? <Icon name="check" color={t.onAccent} size={16} /> : null}
          </View>
          <View style={{ flex: 1, paddingVertical: 10 }}>
            <Text style={{ color: r.done ? t.sub : t.text, fontSize: type.body }}>{r.title}</Text>
            <Text style={{ color: t.sub, fontSize: type.small, marginTop: 2 }}>{r.sub}</Text>
          </View>
          {!r.done && r.go ? <Text style={{ color: t.sub, fontSize: 22 }}>{"\u203A"}</Text> : null}
        </Pressable>
      ))}
    </View>
  );
}

export default function Today() {
  const t = useTheme();
  const { data, loadedAt, loading, refreshing, failed, error, stale, nextIn, reload, pull, retryNow } = useToday();
  const act = useAct();
  const nav = useNav();
  const [msg, setMsg] = useState<string | null>(null);
  const [adding, setAdding] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);
  const [tick, setTick] = useState(0);
  // Re-render each 30 s so the "in 1h 20m" countdown moves.
  useEffect(() => { const i = setInterval(() => setTick((n) => n + 1), 30000); return () => clearInterval(i); }, []);

  const offline = failed;
  const blocked = () => { if (offline) { toast("You're offline. Changes can't save."); return true; } return false; };
  const toggleTask = async (task: TaskView) => {
    if (blocked()) return;
    const e = await act(() => setDone(task.id, !task.done));
    setMsg(e);
    if (!e && !task.done) toast("Task done");
    reload();
  };
  const toggleHabit = async (id: string, done: boolean) => {
    if (blocked()) return;
    const e = await act(() => setHabit(id, !done));
    setMsg(e);
    if (!e && !done) toast("Habit checked in");
    reload();
  };
  async function addTask() {
    if (!adding?.trim() || busy) return;
    setBusy(true);
    const e = await act(() => quickAdd(adding.trim()));
    setBusy(false);
    if (e) return setMsg(e);
    setAdding(null);
    toast("Task added");
    reload();
  }

  const empty = !!data?.setup && !data.setup.hasTask && !data.setup.hasGoal && !data.setup.hasHabit;
  // The calendar is optional: the card hides once a task, goal and habit exist.
  const setupDone = !data?.setup || (data.setup.hasTask && data.setup.hasGoal && data.setup.hasHabit);

  // Next up: timed items later today. Minutes since the payload loaded are added to its clock.
  const elapsed = loadedAt ? Math.floor((Date.now() - loadedAt) / 60000) : 0;
  // A payload from an earlier day has no usable clock: show no countdown until the new one lands.
  const nowMin = Math.min(1439, (data?.nowMin ?? 0) + (offline || stale ? 0 : elapsed));
  void tick;
  const upcoming: AgendaItem[] = data && !stale ? data.agenda.timed.filter((a) => !a.done && (a.endMin ?? a.startMin) >= nowMin) : [];
  const next = upcoming[0];
  const later = upcoming.slice(1);

  const rowRight = (task: TaskView) => (
    <Text style={{ color: task.overdue ? t.warn : t.faint, fontFamily: task.overdue && !/\d/.test(task.dueShort) ? undefined : mono, fontSize: 12, textAlign: "right" }}>{task.dueShort}</Text>
  );
  const taskRow = (task: TaskView, last: boolean) => (
    <View key={task.id} style={{ flexDirection: "row", alignItems: "center", minHeight: 52, paddingRight: 56, borderBottomWidth: last ? 0 : 1, borderColor: t.divider }}>
      <Pressable onPress={() => toggleTask(task)} accessibilityRole="checkbox" accessibilityState={{ checked: task.done }} accessibilityLabel={`${task.done ? "Reopen" : "Complete"} ${task.title}`}
        style={{ width: MIN_TAP, height: MIN_TAP, justifyContent: "center" }}>
        <View style={{ width: 26, height: 26, borderRadius: 13, borderWidth: task.done ? 0 : 2, borderColor: offline ? t.faint : task.overdue ? t.warn : priorityColor(t, task.priority),
          backgroundColor: task.done ? t.seg : "transparent", alignItems: "center", justifyContent: "center" }}>
          {task.done ? <Icon name="check" color={t.sub} size={12} /> : null}
        </View>
      </Pressable>
      <Text numberOfLines={1} style={{ flex: 1, color: task.done ? t.faint : t.text, fontSize: 16, fontWeight: "500", textDecorationLine: task.done ? "line-through" : "none", marginRight: 12 }}>{task.title}</Text>
      {rowRight(task)}
    </View>
  );

  const habits = data ? data.habits.filter((h) => h.scheduledToday) : [];
  // Offline the design shows only today's list: no overdue row, chips, Growth or goals.
  const allToday = data ? (offline ? data.todayTasks : [...data.overdue, ...data.todayTasks]) : [];
  const openTasks = allToday.filter((x) => !x.done).slice(0, 4);
  const doneCount = allToday.filter((x) => x.done).length;

  return (
    <View style={{ flex: 1, backgroundColor: t.bg }}>
      <ScrollView contentContainerStyle={{ paddingHorizontal: 20, paddingTop: 12, paddingBottom: LIST_BOTTOM }} keyboardShouldPersistTaps="handled"
        refreshControl={<RefreshControl refreshing={refreshing} onRefresh={pull} colors={[t.accent]} tintColor={t.accent} progressBackgroundColor={t.card} />}>
        <View style={{ flexDirection: "row", alignItems: "flex-start" }}>
          <View style={{ flex: 1 }}>
            <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small, marginTop: 6 }}>{data ? dateLine(data.today) : ""}</Text>
            <Text accessibilityRole="header" style={{ color: t.text, fontSize: type.title, fontWeight: "700", letterSpacing: -0.3, marginTop: 4 }}>
              {data ? `${empty ? "Welcome" : data.greeting}, ${data.name}` : "Dashboard"}
            </Text>
          </View>
          {!empty && !offline ? (
            <Pressable onPress={() => nav.push({ name: "growth" })} accessibilityRole="button" accessibilityLabel="Growth"
              style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}><Icon name="trend" color={t.sub} size={22} /></Pressable>
          ) : null}
          <Pressable onPress={() => nav.push({ name: "settings" })} accessibilityRole="button" accessibilityLabel="Settings"
            style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center", marginTop: 4 }}>
            <Text style={{ color: t.accent, fontWeight: "700", fontSize: type.body }}>{(data?.name ?? "?").slice(0, 1).toUpperCase()}</Text>
          </Pressable>
        </View>

        <Banner failed={failed} loadedAt={loadedAt} nextIn={nextIn} hasData={!!data} onRetry={retryNow} t={t} />
        {error && !failed ? (
          <ErrorBanner title="Couldn't load today" text={error} onRetry={retryNow} />
        ) : null}
        {msg ? <Text accessibilityRole="alert" style={{ color: t.danger, fontSize: type.small, marginTop: 12 }}>{msg}</Text> : null}

        {!data ? (loading ? <Loading /> : null) : (
          <View style={{ opacity: offline || stale ? 0.55 : 1 }}>
            {empty ? (
              <Text style={{ color: t.sub, fontSize: 17, marginTop: 12 }}>Nothing to track yet. Start with any of these and the dashboard fills in.</Text>
            ) : offline ? null : (
              <View style={{ flexDirection: "row", marginTop: 16, flexWrap: "wrap" }}>
                {data.topStreak ? <Chip icon="flame" value={String(data.topStreak.days)} after="-day streak" /> : null}
                <Chip label="Habits" value={`${data.habitsDoneToday}/${data.habitsScheduledToday}`} />
                <Chip label="This week" value={`${data.week.done}/${data.week.total}`} />
              </View>
            )}

            {data.setup && !setupDone ? <SetupCard setup={data.setup} goTab={nav.goTab} t={t} /> : null}

            {!empty && next ? (
              <View style={{ backgroundColor: t.card, borderColor: t.line, borderWidth: 1, borderRadius: 16, padding: 16, marginTop: 24 }}>
                <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                  <Text style={{ color: t.sub, fontSize: type.small, letterSpacing: 1, fontWeight: "600" }}>NEXT UP</Text>
                  <Text style={{ color: t.info, fontFamily: mono, fontSize: type.body }}>{offline ? hhmm(next.startMin) : inText(Math.max(0, next.startMin - nowMin))}</Text>
                </View>
                <View style={{ flexDirection: "row", marginTop: 12 }}>
                  <View style={{ width: 4, borderRadius: 2, backgroundColor: t.info, marginRight: 14 }} />
                  <View style={{ flex: 1 }}>
                    <Text style={{ color: t.text, fontSize: 19 }}>{next.title}</Text>
                    <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small, marginTop: 6 }}>
                      {hhmm(next.startMin)}{next.endMin !== null ? ` \u2013 ${hhmm(next.endMin)}` : ""}{next.location ? `  \u00b7  ${next.location}` : ""}
                    </Text>
                  </View>
                </View>
                {later[0] ? (
                  <View style={{ flexDirection: "row", alignItems: "center", borderTopWidth: 1, borderColor: t.divider, marginTop: 14, paddingTop: 12 }}>
                    <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body }}>{hhmm(later[0].startMin)}</Text>
                    <Text numberOfLines={1} style={{ color: t.sub, fontSize: type.body, flex: 1, marginLeft: 10 }}>{later[0].title}</Text>
                    {later.length > 1 ? <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.small }}>+{later.length - 1} more</Text> : null}
                  </View>
                ) : null}
              </View>
            ) : null}

            {empty ? (
              <>
                <Heading title="Today" link="Calendar" onLink={() => nav.goTab("calendar")} />
                {[...data.agenda.timed].map((a) => (
                  <View key={a.key} style={{ flexDirection: "row", alignItems: "center", minHeight: 48 }}>
                    <Text style={{ width: 62, color: t.sub, fontFamily: mono, fontSize: type.body }}>{hhmm(a.startMin)}</Text>
                    <View style={{ width: 10, height: 10, borderRadius: 3, backgroundColor: t.info, marginRight: 14 }} />
                    <Text style={{ color: t.text, fontSize: 17, flex: 1 }}>{a.title}</Text>
                  </View>
                ))}
                <View style={{ flexDirection: "row", alignItems: "center", borderWidth: 1, borderStyle: "dashed", borderColor: t.line, borderRadius: 12, padding: 14, marginTop: 14 }}>
                  <Icon name="checksq" color={t.sub} size={20} />
                  <Text style={{ color: t.sub, fontSize: type.body, marginLeft: 12, flex: 1 }}>Your tasks for today will show here too.</Text>
                </View>
              </>
            ) : (
              <>
                <Heading title="Today" note={`${data.todayTasks.filter((x) => !x.done).length}${data.overdue.length ? ` + ${data.overdue.length} overdue` : ""}`} link="See all" onLink={() => nav.goTab("tasks")} />
                {openTasks.length ? openTasks.map((task, i) => taskRow(task, i === openTasks.length - 1 && !doneCount)) : (
                  <Text style={{ color: t.sub, fontSize: type.body, paddingVertical: 12 }}>Nothing due today.</Text>
                )}
                {doneCount ? (
                  <Pressable onPress={() => nav.goTab("tasks")} accessibilityRole="button" accessibilityLabel={`${doneCount} done, see tasks`}
                    style={{ minHeight: 52, justifyContent: "center", borderTopWidth: openTasks.length ? 1 : 0, borderColor: t.divider }}>
                    <Text style={{ color: t.sub, fontSize: 13 }}>{doneCount} done</Text>
                  </Pressable>
                ) : null}

                <Heading title="Habits" link="Tracker" onLink={() => nav.goTab("habits")} />
                {habits.length ? (
                  <View style={{ flexDirection: "row", justifyContent: "space-between" }}>
                    {habits.slice(0, 5).map((h) => (
                      <Pressable key={h.id} onPress={() => toggleHabit(h.id, h.todayDone)} accessibilityRole="checkbox" accessibilityState={{ checked: h.todayDone }}
                        accessibilityLabel={`${h.todayDone ? "Undo" : "Check in"} ${h.name}`} style={{ alignItems: "center", width: 64 }}>
                        <View style={{ width: 48, height: 48, borderRadius: 24, borderWidth: 1, borderColor: h.todayDone ? t.accent : t.line,
                          backgroundColor: h.todayDone ? t.accent : t.card, alignItems: "center", justifyContent: "center" }}>
                          {h.todayDone ? <Icon name="check" color={t.onAccent} size={22} /> : null}
                        </View>
                        <Text numberOfLines={1} style={{ color: t.sub, fontSize: type.small, marginTop: 8 }}>{h.shortName || h.name}</Text>
                      </Pressable>
                    ))}
                  </View>
                ) : <Empty icon="tracker" text="No habits yet" hint="Small things you repeat. Start with one." action={{ label: "Add a habit", onPress: () => nav.goTab("habits") }} />}

                {data.goals.length && !offline ? (
                  <>
                    <Heading title="Goals" link="All" onLink={() => nav.goTab("goals")} />
                    {data.goals.slice(0, 3).map((g) => (
                      <Pressable key={g.id} onPress={() => nav.push({ name: "goal", id: g.id })} accessibilityRole="button" accessibilityLabel={`${g.title}, ${Math.round(g.pct)} percent`}
                        style={{ paddingVertical: 10 }}>
                        <View style={{ flexDirection: "row", justifyContent: "space-between", marginBottom: 8 }}>
                          <Text numberOfLines={1} style={{ color: t.text, fontSize: 17, flex: 1 }}>{g.title}</Text>
                          <Text style={{ color: t.sub, fontFamily: mono, fontSize: type.body, marginLeft: 12 }}>{Math.round(g.pct)}%</Text>
                        </View>
                        <Bar pct={g.pct} color={t.accent} />
                      </Pressable>
                    ))}
                  </>
                ) : null}
              </>
            )}
          </View>
        )}
      </ScrollView>

      <Pressable onPress={() => !blocked() && setAdding("")} accessibilityRole="button" accessibilityLabel="Add a task" accessibilityState={{ disabled: offline }}
        style={{ position: "absolute", right: 20, bottom: 20, width: 56, height: 56, borderRadius: 16, alignItems: "center", justifyContent: "center",
          backgroundColor: offline ? t.raised : t.accent, borderWidth: offline ? 1 : 0, borderColor: t.line, elevation: offline ? 0 : 4 }}>
        <Icon name="plus" color={offline ? t.faint : t.onAccent} size={26} />
      </Pressable>

      {adding !== null ? (
        <FormModal title="New task" onClose={() => setAdding(null)} onSave={addTask} busy={busy} error={msg}>
          <Field label="Task" hint={"Try \u201cPlan the week sun 9am #personal\u201d"} value={adding} onChangeText={setAdding} autoFocus maxLength={300} returnKeyType="done" onSubmitEditing={addTask} />
        </FormModal>
      ) : null}
    </View>
  );
}
