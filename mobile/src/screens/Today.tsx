import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { getToday, setDone, setHabit, type AgendaItem, type TaskView } from "../api";
import { useAct, useLoad } from "../hooks";
import { useNav } from "../nav";
import { MIN_TAP, type, useTheme } from "../theme";
import { Bar, Check, Empty, ErrorBanner, fmtMin, Icon, Loading, Screen, Section, toast } from "../ui/kit";
import { TaskItem } from "../ui/TaskItem";

export default function Today() {
  const t = useTheme();
  const { data, error, loading, refreshing, reload } = useLoad(getToday);
  const act = useAct();
  const nav = useNav();
  const [msg, setMsg] = useState<string | null>(null);

  const toggleTask = async (task: TaskView) => {
    const e = await act(() => setDone(task.id, !task.done));
    setMsg(e);
    if (!e && !task.done) toast("Task done");
    reload();
  };
  const toggleHabit = async (id: string, done: boolean) => {
    const e = await act(() => setHabit(id, !done));
    setMsg(e);
    if (!e && !done) toast("Habit checked in");
    reload();
  };

  const taskList = (list: TaskView[]) => list.map((task, i) => (
    <TaskItem key={task.id} last={i === list.length - 1} onToggle={() => toggleTask(task)}
      task={{ id: task.id, title: task.title, priority: task.priority, done: task.done, overdue: task.overdue,
        meta: `${task.dueLabel}${task.goalTitle ? `  \u00b7  ${task.goalTitle}` : ""}` }} />
  ));

  const agendaRow = (a: AgendaItem) => (
    <View key={a.key} style={{ flexDirection: "row", padding: 14, borderBottomWidth: 1, borderColor: t.line }}>
      <Text style={{ width: 84, color: t.accent, fontSize: type.small, fontWeight: "700", paddingTop: 2 }}>{a.kind === "event" ? fmtMin(a.startMin) : "Task"}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: type.body }}>{a.title}</Text>
        {a.location ? <Text style={{ color: t.sub, fontSize: type.small }}>{a.location}</Text> : null}
      </View>
    </View>
  );

  const pct = data && data.week.total ? (data.week.done / data.week.total) * 100 : 0;
  const scheduled = data ? data.habits.filter((h) => h.scheduledToday) : [];

  return (
    <Screen title={data ? `${data.greeting}, ${data.name}` : "Today"} subtitle={data?.todayLong} refreshing={refreshing} onRefresh={reload}
      right={<View style={{ flexDirection: "row", alignItems: "center" }}>
        <Pressable onPress={() => nav.push({ name: "growth" })} accessibilityRole="button" accessibilityLabel="Growth"
          style={{ width: MIN_TAP, height: MIN_TAP, alignItems: "center", justifyContent: "center" }}><Icon name="growth" color={t.sub} size={22} /></Pressable>
        <Pressable onPress={() => nav.push({ name: "settings" })} accessibilityRole="button" accessibilityLabel="Settings"
          style={{ width: 40, height: 40, borderRadius: 20, backgroundColor: t.accentSoft, alignItems: "center", justifyContent: "center" }}>
          <Text style={{ color: t.accent, fontWeight: "700", fontSize: type.body }}>{(data?.name ?? "?").slice(0, 1).toUpperCase()}</Text>
        </Pressable>
      </View>}>
      <ErrorBanner text={error} onRetry={reload} />
      <ErrorBanner text={msg} />
      {!data ? (loading ? <Loading /> : null) : (
        <>
          <View style={{ backgroundColor: t.card, borderRadius: 16, borderWidth: 1, borderColor: t.line, padding: 16, marginBottom: 20 }}>
            <View style={{ flexDirection: "row", justifyContent: "space-between", alignItems: "baseline", marginBottom: 10 }}>
              <Text style={{ color: t.text, fontSize: type.h2, fontWeight: "700" }}>{data.week.done}/{data.week.total} tasks</Text>
              <Text style={{ color: t.sub, fontSize: type.small }}>{data.week.label}</Text>
            </View>
            <Bar pct={pct} color={t.accent} />
            <Text style={{ color: t.sub, fontSize: type.small, marginTop: 10 }}>
              Habits {data.week.habitsPct}%{data.topStreak ? `  \u00b7  Top streak: ${data.topStreak.name} (${data.topStreak.days} days)` : ""}
            </Text>
          </View>
          {data.overdue.length ? <Section title="Overdue" count={data.overdue.length}>{taskList(data.overdue)}</Section> : null}
          <Section title="Today" count={data.todayTasks.length}>
            {data.todayTasks.length ? taskList(data.todayTasks) : <Empty icon="check" text="Nothing due today" hint="Add a task from the Tasks tab." />}
          </Section>
          <Section title={`Habits  \u00b7  ${data.habitsDoneToday}/${data.habitsScheduledToday}`}>
            {scheduled.map((h, i) => (
              <View key={h.id} style={{ flexDirection: "row", alignItems: "center", paddingLeft: 4, borderBottomWidth: i === scheduled.length - 1 ? 0 : 1, borderColor: t.line }}>
                <Check square done={h.todayDone} color={t.ok} onPress={() => toggleHabit(h.id, h.todayDone)} label={`${h.todayDone ? "Undo" : "Check in"} ${h.name}`} />
                <Pressable onPress={() => toggleHabit(h.id, h.todayDone)} style={{ flex: 1, minHeight: MIN_TAP, justifyContent: "center", paddingRight: 14 }}>
                  <Text style={{ color: t.text, fontSize: type.body }}>{h.name}</Text>
                  {h.streakLabel ? <Text style={{ color: t.sub, fontSize: type.small }}>{h.streakLabel}</Text> : null}
                </Pressable>
              </View>
            ))}
            {data.habitsScheduledToday === 0 ? <Empty icon="habits" text="No habits today" hint="Enjoy the rest day." /> : null}
          </Section>
          <Section title="Calendar">
            {!data.calendar.configured ? <Empty text="Calendar not connected" hint="Connect it on the website." /> : null}
            {data.calendar.error ? <Empty text={data.calendar.error} /> : null}
            {data.agenda.allDay.map((a) => <Text key={a.key} style={{ color: t.text, padding: 14, fontSize: type.body }}>All day: {a.title}</Text>)}
            {[...data.agenda.timed, ...data.agenda.anytime].map(agendaRow)}
            {data.calendar.configured && !data.agenda.allDay.length && !data.agenda.timed.length && !data.agenda.anytime.length ? <Empty icon="today" text="Nothing scheduled" /> : null}
          </Section>
          {data.tomorrowTasks.length ? <Section title="Tomorrow" count={data.tomorrowTasks.length}>{taskList(data.tomorrowTasks)}</Section> : null}
        </>
      )}
    </Screen>
  );
}
