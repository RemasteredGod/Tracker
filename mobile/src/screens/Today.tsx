import { useState } from "react";
import { Pressable, Text, View } from "react-native";
import { getToday, setDone, setHabit, type AgendaItem, type TaskView } from "../api";
import { useAct, useLoad } from "../hooks";
import { priorityColor, useTheme } from "../theme";
import { Bar, Empty, ErrorBanner, fmtMin, Loading, Screen, Section } from "../ui/kit";

export default function Today() {
  const t = useTheme();
  const { data, error, loading, refreshing, reload } = useLoad(getToday);
  const act = useAct();
  const [msg, setMsg] = useState<string | null>(null);

  const toggleTask = async (task: TaskView) => { setMsg(await act(() => setDone(task.id, !task.done))); reload(); };
  const toggleHabit = async (id: string, done: boolean) => { setMsg(await act(() => setHabit(id, !done))); reload(); };

  const taskRow = (task: TaskView) => (
    <Pressable key={task.id} onPress={() => toggleTask(task)} style={{ flexDirection: "row", alignItems: "center", padding: 12, borderBottomWidth: 1, borderColor: t.line }}>
      <View style={{ width: 22, height: 22, borderRadius: 11, borderWidth: 2, borderColor: priorityColor(t, task.priority), marginRight: 12, backgroundColor: task.done ? t.ok : "transparent" }} />
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text, fontSize: 16, textDecorationLine: task.done ? "line-through" : "none" }}>{task.title}</Text>
        <Text style={{ color: task.overdue ? t.danger : t.sub, fontSize: 12 }}>{task.dueLabel}{task.goalTitle ? `  ·  ${task.goalTitle}` : ""}</Text>
      </View>
    </Pressable>
  );

  const agendaRow = (a: AgendaItem) => (
    <View key={a.key} style={{ flexDirection: "row", padding: 12, borderBottomWidth: 1, borderColor: t.line }}>
      <Text style={{ width: 84, color: t.sub }}>{a.kind === "event" ? fmtMin(a.startMin) : "Task"}</Text>
      <View style={{ flex: 1 }}>
        <Text style={{ color: t.text }}>{a.title}</Text>
        {a.location ? <Text style={{ color: t.sub, fontSize: 12 }}>{a.location}</Text> : null}
      </View>
    </View>
  );

  return (
    <Screen title={data ? `${data.greeting}, ${data.name}` : "Today"} subtitle={data?.todayLong} refreshing={refreshing} onRefresh={reload}>
      <ErrorBanner text={error} onRetry={reload} />
      <ErrorBanner text={msg} />
      {!data ? (loading ? <Loading /> : null) : (
        <>
          <Section title="This week">
            <View style={{ padding: 12 }}>
              <Text style={{ color: t.text, marginBottom: 6 }}>{data.week.label}: {data.week.done}/{data.week.total} tasks, habits {data.week.habitsPct}%</Text>
              <Bar pct={data.week.total ? (data.week.done / data.week.total) * 100 : 0} color={t.accent} />
              {data.topStreak ? <Text style={{ color: t.sub, marginTop: 6 }}>Top streak: {data.topStreak.name} ({data.topStreak.days} days)</Text> : null}
            </View>
          </Section>
          {data.overdue.length ? <Section title="Overdue" count={data.overdue.length}>{data.overdue.map(taskRow)}</Section> : null}
          <Section title="Today" count={data.todayTasks.length}>
            {data.todayTasks.length ? data.todayTasks.map(taskRow) : <Empty text="Nothing due today." />}
          </Section>
          <Section title={`Habits ${data.habitsDoneToday}/${data.habitsScheduledToday}`}>
            {data.habits.filter((h) => h.scheduledToday).map((h) => (
              <Pressable key={h.id} onPress={() => toggleHabit(h.id, h.todayDone)} style={{ flexDirection: "row", alignItems: "center", padding: 12, borderBottomWidth: 1, borderColor: t.line }}>
                <View style={{ width: 22, height: 22, borderRadius: 6, borderWidth: 2, borderColor: t.ok, marginRight: 12, backgroundColor: h.todayDone ? t.ok : "transparent" }} />
                <Text style={{ flex: 1, color: t.text }}>{h.name}</Text>
                <Text style={{ color: t.sub, fontSize: 12 }}>{h.streakLabel}</Text>
              </Pressable>
            ))}
            {data.habitsScheduledToday === 0 ? <Empty text="No habits today." /> : null}
          </Section>
          <Section title="Calendar">
            {!data.calendar.configured ? <Empty text="Calendar not connected." /> : null}
            {data.calendar.error ? <Empty text={data.calendar.error} /> : null}
            {data.agenda.allDay.map((a) => <Text key={a.key} style={{ color: t.text, padding: 12 }}>All day: {a.title}</Text>)}
            {[...data.agenda.timed, ...data.agenda.anytime].map(agendaRow)}
            {data.calendar.configured && !data.agenda.allDay.length && !data.agenda.timed.length && !data.agenda.anytime.length ? <Empty text="Nothing scheduled." /> : null}
          </Section>
          {data.tomorrowTasks.length ? <Section title="Tomorrow" count={data.tomorrowTasks.length}>{data.tomorrowTasks.map(taskRow)}</Section> : null}
        </>
      )}
    </Screen>
  );
}
