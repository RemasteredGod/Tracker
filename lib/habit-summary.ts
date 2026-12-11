import "server-only";
import { addDays, appTimeZone, startOfMonth, startOfWeek, WEEKDAYS_SHORT, zoned, type ISODate } from "./dates";
import { HABIT_HISTORY_DAYS, isScheduled, weekHabitPct } from "./habits";
import { allRows, must } from "./supabase";
import { udb } from "./tenant";
import type { HabitRow } from "./types";

export const HEATMAP_WEEKS = 20;

export interface HabitSummary {
  today: ISODate;
  doneToday: number;
  scheduledToday: number;
  habits: {
    id: string; name: string; schedule: string; scheduledToday: boolean; todayDone: boolean;
    /** Current and best run. Unit is days for daily habits, weeks for "N times a week" habits. */
    streak: number; best: number; unit: "d" | "wk";
    weekDone: number; target: number | null;
  }[];
  /** 20 columns (oldest first, Monday first), 7 rows each. -1 = future day, else 0..4 share of habits checked. */
  heatmap: { weekStart: ISODate; levels: number[] }[];
  weekPct: number;
  monthPct: number;
}

function scheduleText(h: HabitRow, weekDone: number): string {
  if (h.target_per_week) return `${h.target_per_week}\u00d7 a week \u00b7 ${weekDone} done`;
  const d = h.days ?? [];
  if (!d.length || d.length === 7) return "Daily";
  if (d.length === 5 && [0, 1, 2, 3, 4].every((x) => d.includes(x))) return "Weekdays";
  return [...d].sort().map((x) => WEEKDAYS_SHORT[x]).join(", ");
}

/** Run of days (scheduled days only) ending today, and the best run, over the history window. */
function dayRuns(h: HabitRow, done: Set<ISODate>, today: ISODate, since: ISODate) {
  let current = 0;
  let d = done.has(today) || !isScheduled(h, today) ? today : addDays(today, -1);
  while (d >= since) {
    if (isScheduled(h, d)) {
      if (!done.has(d)) break;
      current++;
    }
    d = addDays(d, -1);
  }
  let best = 0, run = 0;
  for (let day = since; day <= today; day = addDays(day, 1)) {
    if (!isScheduled(h, day)) continue;
    if (done.has(day)) best = Math.max(best, ++run);
    else if (day !== today) run = 0;
  }
  return { current, best: Math.max(best, current) };
}

/** Same for "N times a week" habits, counted in weeks that met the target. This week counts once it is met. */
function weekRuns(h: HabitRow, done: Set<ISODate>, today: ISODate, since: ISODate) {
  const target = h.target_per_week ?? 1;
  const count = (start: ISODate) => { let n = 0; for (let i = 0; i < 7; i++) if (done.has(addDays(start, i))) n++; return n; };
  const thisWeek = startOfWeek(today);
  let current = 0;
  for (let w = count(thisWeek) >= target ? thisWeek : addDays(thisWeek, -7); w >= startOfWeek(since); w = addDays(w, -7)) {
    if (count(w) < target) break;
    current++;
  }
  let best = 0, run = 0;
  for (let w = startOfWeek(since); w <= thisWeek; w = addDays(w, 7)) {
    if (count(w) >= target) best = Math.max(best, ++run);
    else if (w !== thisWeek) run = 0;
  }
  return { current, best: Math.max(best, current), weekDone: count(thisWeek) };
}

export async function loadHabitSummary(): Promise<HabitSummary> {
  const today = zoned(new Date(), appTimeZone()).iso;
  const sb = udb();
  const heatStart = addDays(startOfWeek(today), -7 * (HEATMAP_WEEKS - 1));
  const logFrom = addDays(today, -HABIT_HISTORY_DAYS);
  const [habits, logs] = await Promise.all([
    sb.from("habits").select("id,name,short_name,days,target_per_week,created_at").eq("archived", false).order("sort_order").order("created_at").then(must<HabitRow[]>),
    allRows<{ habit_id: string; date: string }>(() => sb.from("habit_logs").select("habit_id,date").gte("date", logFrom)),
  ]);
  const byHabit = new Map<string, Set<ISODate>>();
  const perDay = new Map<ISODate, number>();
  for (const l of logs) {
    if (!byHabit.has(l.habit_id)) byHabit.set(l.habit_id, new Set());
    byHabit.get(l.habit_id)!.add(l.date);
    perDay.set(l.date, (perDay.get(l.date) ?? 0) + 1);
  }

  const out: HabitSummary["habits"] = habits.map((h) => {
    const done = byHabit.get(h.id) ?? new Set<ISODate>();
    const created = h.created_at.slice(0, 10);
    let since = created > logFrom ? created : logFrom;
    for (const d of done) if (d < since) since = d;
    if (h.target_per_week) {
      const r = weekRuns(h, done, today, since);
      return { id: h.id, name: h.name, schedule: scheduleText(h, r.weekDone), scheduledToday: true, todayDone: done.has(today), streak: r.current, best: r.best, unit: "wk" as const, weekDone: r.weekDone, target: h.target_per_week };
    }
    const r = dayRuns(h, done, today, since);
    return { id: h.id, name: h.name, schedule: scheduleText(h, 0), scheduledToday: isScheduled(h, today), todayDone: done.has(today), streak: r.current, best: r.best, unit: "d" as const, weekDone: 0, target: null };
  });

  const n = habits.length;
  const heatmap: HabitSummary["heatmap"] = [];
  for (let w = 0; w < HEATMAP_WEEKS; w++) {
    const weekStart = addDays(heatStart, 7 * w);
    heatmap.push({
      weekStart,
      levels: Array.from({ length: 7 }, (_, i) => {
        const d = addDays(weekStart, i);
        if (d > today) return -1;
        return n ? Math.min(4, Math.ceil(((perDay.get(d) ?? 0) / n) * 4)) : 0;
      }),
    });
  }

  // Month so far: daily habits expect one check-in per scheduled day; "N a week" habits expect N per 7 days.
  const monthStart = startOfMonth(today);
  let expected = 0, got = 0;
  for (const h of habits) {
    const set = byHabit.get(h.id) ?? new Set<ISODate>();
    let days = 0;
    for (let d = monthStart; d <= today; d = addDays(d, 1)) {
      if (set.has(d)) got++;
      if (h.target_per_week) days++;
      else if (isScheduled(h, d)) expected++;
    }
    if (h.target_per_week) expected += Math.max(1, Math.round((h.target_per_week * days) / 7));
  }

  const scheduled = out.filter((h) => h.scheduledToday);
  return {
    today,
    doneToday: scheduled.filter((h) => h.todayDone).length,
    scheduledToday: scheduled.length,
    habits: out,
    heatmap,
    weekPct: weekHabitPct(habits, byHabit, today),
    monthPct: expected ? Math.min(100, Math.round((got / expected) * 100)) : 0,
  };
}
