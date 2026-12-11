import "server-only";
import { displayName } from "./auth";
import { eventOnDay, getCalendarEvents, type CalEvent } from "./calendar";
import {
  addDays, appTimeZone, dayOfMonth, endOfMonth, formatLongDate, formatMonthYear, formatShortDate,
  formatDayMonth, formatTimeOfDay, parseTime, startOfMonth, startOfWeek, weekdayIndex, zoned, zonedMidnight, type ISODate,
} from "./dates";
import { buildGoalView } from "./goals";
import { buildHabitView, HABIT_HISTORY_DAYS, weekHabitPct } from "./habits";
import { allRows, must } from "./supabase";
import { udb } from "./tenant";
import type {
  AgendaItem, DashboardData, DayAgenda, GoalRow, HabitRow, MonthDay, TaskRow, TaskView,
} from "./types";

const TASK_COLS = "id,title,due_date,due_time,priority,status,tags,goal_id,recurrence,completed_at";
const PRIORITY_RANK = { high: 0, med: 1, low: 2 } as const;

function greetingFor(minutes: number): string {
  if (minutes < 5 * 60) return "Good evening";
  if (minutes < 12 * 60) return "Good morning";
  if (minutes < 17 * 60) return "Good afternoon";
  return "Good evening";
}

function sortTasks(a: TaskView & { _min: number | null }, b: TaskView & { _min: number | null }) {
  if (a.done !== b.done) return a.done ? 1 : -1;
  if (a._min !== b._min) return a._min === null ? 1 : b._min === null ? -1 : a._min - b._min;
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
}

function buildAgenda(day: ISODate, events: CalEvent[], tasks: TaskRow[]): DayAgenda {
  const allDay: DayAgenda["allDay"] = [];
  const timed: AgendaItem[] = [];
  const anytime: AgendaItem[] = [];

  for (const ev of events) {
    const span = eventOnDay(ev, day);
    if (!span) continue;
    if (ev.allDay || (span.start === 0 && span.end === 1440)) {
      allDay.push({ key: ev.id, title: ev.title });
    } else {
      timed.push({ key: ev.id, kind: "event", title: ev.title, startMin: span.start, endMin: span.end, location: ev.location, done: false });
    }
  }
  for (const t of tasks) {
    if (t.due_date !== day) continue;
    const min = parseTime(t.due_time);
    const item: AgendaItem = {
      key: t.id, kind: "task", title: t.title, startMin: min ?? 0, endMin: null, location: null,
      done: t.status === "done", taskId: t.id,
    };
    if (min === null) anytime.push(item);
    else timed.push(item);
  }
  timed.sort((a, b) => a.startMin - b.startMin || (a.kind === "event" ? -1 : 1));
  return { allDay, timed, anytime };
}

export async function loadDashboard(): Promise<DashboardData> {
  const tz = appTimeZone();
  const now = zoned(new Date(), tz);
  const today = now.iso;
  const tomorrow = addDays(today, 1);
  const weekStart = startOfWeek(today);
  const weekEnd = addDays(weekStart, 6);
  const monthStart = startOfMonth(today);
  const gridStart = startOfWeek(monthStart);
  const gridEnd = addDays(startOfWeek(endOfMonth(today)), 6);
  const rangeStart = gridStart < weekStart ? gridStart : weekStart;
  const rangeEnd = [gridEnd, weekEnd, tomorrow].sort().at(-1)!;

  const sb = udb();
  const [rangeTasks, overdueTasks, completedThisWeek, habits, logs, goals, calendar] = await Promise.all([
    sb.from("tasks").select(TASK_COLS).is("parent_id", null).gte("due_date", rangeStart).lte("due_date", rangeEnd).then(must<TaskRow[]>),
    sb.from("tasks").select(TASK_COLS).is("parent_id", null).neq("status", "done").lt("due_date", today).order("due_date").then(must<TaskRow[]>),
    sb.from("tasks").select("completed_at").eq("status", "done").gte("completed_at", zonedMidnight(weekStart, tz).toISOString()).then(must<{ completed_at: string }[]>),
    sb.from("habits").select("id,name,short_name,days,target_per_week,created_at").eq("archived", false).order("sort_order").order("created_at").then(must<HabitRow[]>),
    allRows<{ habit_id: string; date: string }>(() => sb.from("habit_logs").select("habit_id,date").gte("date", addDays(today, -HABIT_HISTORY_DAYS))),
    sb.from("goals").select("id,title,category,type,target_value,current_value,unit,target_date").eq("status", "active").order("target_date", { ascending: true, nullsFirst: false }).then(must<GoalRow[]>),
    getCalendarEvents(rangeStart, rangeEnd, tz),
  ]);

  // ── Tasks ────────────────────────────────────────────────────────
  const todayRows = rangeTasks.filter((t) => t.due_date === today);
  const tomorrowRows = rangeTasks.filter((t) => t.due_date === tomorrow && t.status !== "done");
  const listed = [...overdueTasks, ...todayRows, ...tomorrowRows];
  const listedIds = listed.map((t) => t.id);
  const goalIds = [...new Set([...listed.map((t) => t.goal_id), ...goals.map((g) => g.id)].filter(Boolean))] as string[];

  const [subtasks, goalTitles, milestones, linked] = await Promise.all([
    listedIds.length
      ? sb.from("tasks").select("parent_id,status").in("parent_id", listedIds).then(must<{ parent_id: string; status: string }[]>)
      : [],
    goalIds.length ? sb.from("goals").select("id,title").in("id", goalIds).then(must<{ id: string; title: string }[]>) : [],
    goals.length
      ? sb.from("goal_milestones").select("goal_id,done").in("goal_id", goals.map((g) => g.id)).then(must<{ goal_id: string; done: boolean }[]>)
      : [],
    goals.length
      ? sb.from("tasks").select("goal_id,status").in("goal_id", goals.map((g) => g.id)).then(must<{ goal_id: string; status: string }[]>)
      : [],
  ]);

  const subCounts = new Map<string, { done: number; total: number }>();
  for (const s of subtasks) {
    const c = subCounts.get(s.parent_id) ?? { done: 0, total: 0 };
    c.total++;
    if (s.status === "done") c.done++;
    subCounts.set(s.parent_id, c);
  }
  const goalTitle = new Map(goalTitles.map((g) => [g.id, g.title]));

  const toView = (t: TaskRow) => {
    const min = parseTime(t.due_time);
    const overdue = !!t.due_date && t.due_date < today && t.status !== "done";
    const time = min !== null ? formatTimeOfDay(t.due_time!) : "";
    let dueLabel = time;
    let dueShort = time;
    if (overdue) {
      dueLabel = formatShortDate(t.due_date!);
      dueShort = dueLabel.split(" ")[0];
    } else if (t.due_date === tomorrow) {
      dueLabel = time || "Tomorrow";
      dueShort = time || "Tmrw";
    }
    return {
      id: t.id,
      title: t.title,
      tags: t.tags ?? [],
      priority: t.priority,
      done: t.status === "done",
      overdue,
      dueDate: t.due_date,
      dueLabel,
      dueShort,
      recurrence: t.recurrence,
      goalTitle: t.goal_id ? goalTitle.get(t.goal_id) ?? null : null,
      subtasks: subCounts.get(t.id) ?? null,
      _min: min,
    };
  };
  const strip = ({ _min, ...v }: TaskView & { _min: number | null }): TaskView => v;

  const overdue = overdueTasks.map(toView).map(strip);
  const todayTasks = todayRows.map(toView).sort(sortTasks).map(strip);
  const tomorrowTasks = tomorrowRows.map(toView).sort(sortTasks).map(strip);

  // ── This week ────────────────────────────────────────────────────
  const weekRows = rangeTasks.filter((t) => t.due_date! >= weekStart && t.due_date! <= weekEnd);
  const completedPerDay = Array(7).fill(0) as number[];
  for (const t of completedThisWeek) {
    const iso = zoned(new Date(t.completed_at), tz).iso;
    if (iso >= weekStart && iso <= weekEnd) completedPerDay[weekdayIndex(iso)]++;
  }

  // ── Habits ───────────────────────────────────────────────────────
  const logMap = new Map<string, Set<ISODate>>();
  for (const l of logs) {
    let set = logMap.get(l.habit_id);
    if (!set) logMap.set(l.habit_id, (set = new Set()));
    set.add(l.date);
  }
  const habitViews = habits.map((h) => buildHabitView(h, logMap.get(h.id) ?? new Set(), today));
  const scheduledToday = habitViews.filter((h) => h.scheduledToday);
  const top = habitViews.reduce<(typeof habitViews)[number] | null>(
    (best, h) => (h.currentStreakDays > (best?.currentStreakDays ?? 0) ? h : best),
    null,
  );

  // ── Goals ────────────────────────────────────────────────────────
  const count = <T extends { done: boolean }>(rows: T[]) => ({ done: rows.filter((r) => r.done).length, total: rows.length });
  const goalViews = goals.map((g) =>
    buildGoalView(
      g,
      count(milestones.filter((m) => m.goal_id === g.id)),
      count(linked.filter((t) => t.goal_id === g.id).map((t) => ({ done: t.status === "done" }))),
      today,
    ),
  );

  // ── Calendar ─────────────────────────────────────────────────────
  const days: MonthDay[] = [];
  for (let d = gridStart; d <= gridEnd; d = addDays(d, 1)) {
    days.push({
      iso: d,
      day: dayOfMonth(d),
      inMonth: d.slice(0, 7) === today.slice(0, 7),
      isToday: d === today,
      hasEvent: calendar.events.some((ev) => d >= ev.startISO && d <= ev.endISO),
      hasTask: rangeTasks.some((t) => t.due_date === d),
    });
  }

  return {
    name: displayName(),
    greeting: greetingFor(now.minutes),
    today,
    todayLong: formatLongDate(today),
    todayShort: formatShortDate(today),
    tomorrowShort: formatShortDate(tomorrow),
    nowMin: now.minutes,

    overdue,
    todayTasks,
    tomorrowTasks,
    openTodayCount: todayTasks.filter((t) => !t.done).length,

    week: {
      label: `${formatDayMonth(weekStart)} – ${formatDayMonth(weekEnd)}`,
      done: weekRows.filter((t) => t.status === "done").length,
      total: weekRows.length,
      completedPerDay,
      todayIndex: weekdayIndex(today),
      habitsPct: weekHabitPct(habits, logMap, today),
    },

    habits: habitViews,
    habitsDoneToday: scheduledToday.filter((h) => h.todayDone).length,
    habitsScheduledToday: scheduledToday.length,
    topStreak: top && top.currentStreakDays >= 2 ? { name: top.name, days: top.currentStreakDays } : null,

    goals: goalViews,

    agenda: buildAgenda(today, calendar.events, rangeTasks),
    tomorrowAgenda: buildAgenda(tomorrow, calendar.events, rangeTasks.filter((t) => t.status !== "done")),
    month: { label: formatMonthYear(today), days },
    calendar: calendar.status,
  };
}
