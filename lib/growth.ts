import "server-only";
import { addDays, appTimeZone, diffDays, formatDayMonth, startOfWeek, zoned, zonedMidnight, type ISODate } from "./dates";
import { isScheduled } from "./habits";
import { allRows, must } from "./supabase";
import { udb } from "./tenant";
import type { HabitRow } from "./types";

export const RANGES = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 } as const;
export type RangeKey = keyof typeof RANGES;

interface Task { id: string; due_date: string | null; status: string; completed_at: string | null; goal_id: string | null; parent_id: string | null }

function habitRate(habits: HabitRow[], logs: Map<string, Set<ISODate>>, from: ISODate, to: ISODate) {
  let due = 0;
  let done = 0;
  const per = new Map<string, { due: number; done: number }>();
  for (const h of habits) {
    const set = logs.get(h.id) ?? new Set();
    const created = h.created_at.slice(0, 10);
    const c = { due: 0, done: 0 };
    if (h.target_per_week) {
      for (let w = startOfWeek(from); w <= to; w = addDays(w, 7)) {
        let n = 0;
        let days = 0;
        for (let i = 0; i < 7; i++) {
          const d = addDays(w, i);
          if (d < from || d > to) continue;
          days++;
          if (set.has(d)) n++;
        }
        const expected = Math.round((h.target_per_week * days) / 7);
        c.due += expected;
        c.done += Math.min(n, expected);
      }
    } else {
      for (let d = from; d <= to; d = addDays(d, 1)) {
        if (d < created && !set.has(d)) continue;
        if (!isScheduled(h, d)) continue;
        c.due++;
        if (set.has(d)) c.done++;
      }
    }
    per.set(h.id, c);
    due += c.due;
    done += c.done;
  }
  return { pct: due ? Math.round((done / due) * 100) : 0, per };
}

export async function loadGrowth(range: RangeKey) {
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;
  const days = RANGES[range];
  const from = addDays(today, -(days - 1));
  const prevFrom = addDays(from, -days);
  const weekStart = startOfWeek(today);
  const earliest = prevFrom < addDays(weekStart, -7 * 12) ? prevFrom : addDays(weekStart, -7 * 12);

  const sb = udb();
  const [tasks, habits, logs, goals, milestones, journal, journalDates, review] = await Promise.all([
    allRows<Task>(() => sb.from("tasks").select("id,due_date,status,completed_at,goal_id,parent_id")
      .or(`due_date.gte.${earliest},completed_at.gte.${zonedMidnight(earliest, tz).toISOString()}`)),
    sb.from("habits").select("id,name,short_name,days,target_per_week,created_at").eq("archived", false).order("sort_order").then(must<HabitRow[]>),
    allRows<{ habit_id: string; date: string }>(() => sb.from("habit_logs").select("habit_id,date").gte("date", earliest)),
    sb.from("goals").select("id,title,type,target_value,current_value,status").eq("status", "active").then(must<{ id: string; title: string; type: string; target_value: number | null; current_value: number; status: string }[]>),
    sb.from("goal_milestones").select("goal_id,done,done_at").then(must<{ goal_id: string; done: boolean; done_at: string | null }[]>),
    // Text only for the 6 newest entries (today + 5 recent); the streak needs just the dates.
    sb.from("journal_entries").select("date,went_well,improve,notes").gte("date", addDays(today, -400)).order("date", { ascending: false }).limit(6).then(must<{ date: string; went_well: string | null; improve: string | null; notes: string | null }[]>),
    sb.from("journal_entries").select("date").gte("date", addDays(today, -400)).order("date", { ascending: false }).limit(1000).then(must<{ date: string }[]>),
    sb.from("weekly_reviews").select("reflection").eq("week_start", weekStart).limit(1).then(must<{ reflection: string | null }[]>),
  ]);

  const completedDay = (t: Task) => (t.completed_at ? zoned(new Date(t.completed_at), tz).iso : null);
  const top = tasks.filter((t) => !t.parent_id);

  // ── Tasks ───────────────────────────────────────────────────────
  const planned = top.filter((t) => t.due_date && t.due_date >= from && t.due_date <= today);
  const plannedDone = planned.filter((t) => t.status === "done").length;
  const perDay = new Map<ISODate, number>();
  for (const t of tasks) {
    const d = completedDay(t);
    if (d && d >= from && d <= today) perDay.set(d, (perDay.get(d) ?? 0) + 1);
  }
  const plannedPerDay = new Map<ISODate, number>();
  for (const t of planned) plannedPerDay.set(t.due_date!, (plannedPerDay.get(t.due_date!) ?? 0) + 1);

  // Bars: daily for ≤90d, weekly for 1y
  const bars: { label: string; value: number; planned: number; start: ISODate }[] = [];
  if (days <= 90) {
    for (let d = from; d <= today; d = addDays(d, 1)) bars.push({ label: formatDayMonth(d), value: perDay.get(d) ?? 0, planned: plannedPerDay.get(d) ?? 0, start: d });
  } else {
    for (let w = startOfWeek(from); w <= today; w = addDays(w, 7)) {
      let v = 0, p = 0;
      for (let i = 0; i < 7; i++) {
        const d = addDays(w, i);
        v += perDay.get(d) ?? 0;
        p += plannedPerDay.get(d) ?? 0;
      }
      bars.push({ label: `wk of ${formatDayMonth(w)}`, value: v, planned: p, start: w });
    }
  }

  // ── Habits ──────────────────────────────────────────────────────
  const logMap = new Map<string, Set<ISODate>>();
  for (const l of logs) {
    if (!logMap.has(l.habit_id)) logMap.set(l.habit_id, new Set());
    logMap.get(l.habit_id)!.add(l.date);
  }
  const habitNow = habitRate(habits, logMap, from, today);
  const habitPrev = habitRate(habits, logMap, prevFrom, addDays(from, -1));
  const bestHabitRange = habits
    .map((h) => ({ h, c: habitNow.per.get(h.id)! }))
    .filter((x) => x.c.due)
    .sort((a, b) => b.c.done / b.c.due - a.c.done / a.c.due)[0];

  const habitWeeks: { label: string; pct: number }[] = [];
  const nWeeks = days <= 30 ? 12 : days <= 90 ? 13 : 52;
  for (let i = nWeeks - 1; i >= 0; i--) {
    const w = addDays(weekStart, -7 * i);
    const end = addDays(w, 6) < today ? addDays(w, 6) : today;
    if (w < earliest) continue;
    habitWeeks.push({ label: formatDayMonth(w), pct: habitRate(habits, logMap, w, end).pct });
  }

  // ── Goals: average progress change in range (milestone & task goals) ──
  const goalDelta = (id: string, type: string, since: ISODate) => {
    if (type === "milestone") {
      const ms = milestones.filter((m) => m.goal_id === id);
      if (!ms.length) return null;
      const gained = ms.filter((m) => m.done && m.done_at && zoned(new Date(m.done_at), tz).iso >= since).length;
      return (gained / ms.length) * 100;
    }
    if (type === "tasks") {
      const ts = tasks.filter((t) => t.goal_id === id);
      if (!ts.length) return null;
      const gained = ts.filter((t) => t.status === "done" && (completedDay(t) ?? "") >= since).length;
      return (gained / ts.length) * 100;
    }
    return null;
  };
  const deltas = goals.map((g) => ({ g, d: goalDelta(g.id, g.type, from) })).filter((x) => x.d !== null) as { g: (typeof goals)[number]; d: number }[];
  const goalAvg = deltas.length ? Math.round(deltas.reduce((s, x) => s + x.d, 0) / deltas.length) : null;

  // ── This week's review ──────────────────────────────────────────
  const weekEnd = addDays(weekStart, 6);
  const weekPlanned = top.filter((t) => t.due_date && t.due_date >= weekStart && t.due_date <= weekEnd);
  const weekHabits = habitRate(habits, logMap, weekStart, today);
  const ranked = habits
    .map((h) => ({ h, c: weekHabits.per.get(h.id)! }))
    .filter((x) => x.c.due)
    .sort((a, b) => b.c.done / b.c.due - a.c.done / a.c.due);
  const weekGoals = goals
    .map((g) => ({ g, d: goalDelta(g.id, g.type, weekStart) }))
    .filter((x) => x.d !== null && x.d > 0)
    .sort((a, b) => b.d! - a.d!);
  const summary = {
    done: weekPlanned.filter((t) => t.status === "done").length,
    planned: weekPlanned.length,
    best: ranked[0] ? `${ranked[0].h.name} · ${ranked[0].c.done}/${ranked[0].c.due}` : "—",
    worst: ranked.length > 1 && ranked.at(-1)!.c.done / ranked.at(-1)!.c.due < ranked[0].c.done / ranked[0].c.due ? `${ranked.at(-1)!.h.name} · ${ranked.at(-1)!.c.done}/${ranked.at(-1)!.c.due}` : "—",
    goal: weekGoals[0] ? `${weekGoals[0].g.title} · +${Math.round(weekGoals[0].d!)}` : "—",
  };

  // ── Journal ─────────────────────────────────────────────────────
  const entryDates = new Set(journalDates.map((j) => j.date));
  let streak = 0;
  for (let d = entryDates.has(today) ? today : addDays(today, -1); entryDates.has(d); d = addDays(d, -1)) streak++;
  const todayEntry = journal.find((j) => j.date === today) ?? null;

  return {
    today,
    rangeLabel: `${formatDayMonth(from)} – ${formatDayMonth(today)}`,
    tasks: { done: plannedDone, planned: planned.length, completed: [...perDay.values()].reduce((a, b) => a + b, 0) },
    bars,
    barsWeekly: days > 90,
    habits: { pct: habitNow.pct, prev: habitPrev.pct, best: bestHabitRange?.h.name ?? null },
    habitWeeks,
    goals: { avg: goalAvg, count: goals.length },
    review: { weekLabel: `${formatDayMonth(weekStart)} – ${formatDayMonth(weekEnd)}`, summary, reflection: review[0]?.reflection ?? "" },
    journal: { today: todayEntry, streak, recent: journal.filter((j) => j.date !== today).slice(0, 5) },
    daysInRange: diffDays(from, today) + 1,
  };
}
