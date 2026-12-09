// Copied from ../../../../lib/habits.ts (pure code, no server imports). Keep both in step; see offline-sync report.
import { addDays, startOfWeek, weekdayIndex, type ISODate } from "./dates";
import type { HabitCell, HabitRow, HabitView } from "./types";

/** How far back streaks are computed. */
export const HABIT_HISTORY_DAYS = 400;

export function isScheduled(h: HabitRow, iso: ISODate): boolean {
  if (h.target_per_week) return true;
  if (!h.days || h.days.length === 0) return true;
  return h.days.includes(weekdayIndex(iso));
}

function dailyStreaks(h: HabitRow, done: Set<ISODate>, today: ISODate, since: ISODate) {
  // Current: walk back over scheduled days. Today not being done yet doesn't break it.
  let current = 0;
  let d = done.has(today) || !isScheduled(h, today) ? today : addDays(today, -1);
  while (d >= since) {
    if (isScheduled(h, d)) {
      if (!done.has(d)) break;
      current++;
    }
    d = addDays(d, -1);
  }

  let best = 0;
  let run = 0;
  for (let day = since; day <= today; day = addDays(day, 1)) {
    if (!isScheduled(h, day)) continue;
    if (done.has(day)) best = Math.max(best, ++run);
    else if (day !== today) run = 0;
  }
  return { current, best: Math.max(best, current) };
}

function weeklyStreaks(h: HabitRow, done: Set<ISODate>, today: ISODate, since: ISODate) {
  const target = h.target_per_week ?? 1;
  const thisWeek = startOfWeek(today);
  const countWeek = (start: ISODate) => {
    let n = 0;
    for (let i = 0; i < 7; i++) if (done.has(addDays(start, i))) n++;
    return n;
  };

  let best = 0;
  let run = 0;
  for (let w = startOfWeek(since); w <= thisWeek; w = addDays(w, 7)) {
    const met = countWeek(w) >= target;
    if (met) best = Math.max(best, ++run);
    else if (w !== thisWeek) run = 0;
  }
  return { thisWeek: countWeek(thisWeek), target, best };
}

export function buildHabitView(h: HabitRow, logs: Set<ISODate>, today: ISODate): HabitView {
  const weekStart = startOfWeek(today);
  const todayIndex = weekdayIndex(today);
  const created = h.created_at.slice(0, 10);
  const historyStart = addDays(today, -HABIT_HISTORY_DAYS);
  // Count from creation, but never later than the earliest log (handles back-filled data).
  let since = created > historyStart ? created : historyStart;
  for (const d of logs) if (d < since && d >= historyStart) since = d;

  const week: HabitCell[] = Array.from({ length: 7 }, (_, i) => {
    const iso = addDays(weekStart, i);
    const scheduled = isScheduled(h, iso);
    if (iso > today) return scheduled ? "future" : "off";
    if (logs.has(iso)) return "done";
    return scheduled ? "missed" : "off";
  });

  const base = {
    id: h.id,
    name: h.name,
    shortName: h.short_name || h.name,
    week,
    todayIndex,
    todayDone: logs.has(today),
    scheduledToday: isScheduled(h, today),
  };

  if (h.target_per_week) {
    const s = weeklyStreaks(h, logs, today, since);
    return {
      ...base,
      frequencyLabel: `${s.target}× / week`,
      streakLabel: `${s.thisWeek}/${s.target}`,
      bestLabel: `${s.best} wk`,
      currentStreakDays: 0,
    };
  }

  const s = dailyStreaks(h, logs, today, since);
  return {
    ...base,
    frequencyLabel: null,
    streakLabel: `${s.current}d`,
    bestLabel: `${s.best}d`,
    currentStreakDays: s.current,
  };
}

/** Share of this week's expected check-ins that are done so far (0–100). */
export function weekHabitPct(habits: HabitRow[], logs: Map<string, Set<ISODate>>, today: ISODate): number {
  const weekStart = startOfWeek(today);
  let expected = 0;
  let done = 0;
  for (const h of habits) {
    const set = logs.get(h.id) ?? new Set();
    if (h.target_per_week) {
      let n = 0;
      for (let i = 0; i < 7; i++) if (set.has(addDays(weekStart, i))) n++;
      expected += h.target_per_week;
      done += Math.min(n, h.target_per_week);
      continue;
    }
    for (let d = weekStart; d <= today; d = addDays(d, 1)) {
      if (!isScheduled(h, d)) continue;
      expected++;
      if (set.has(d)) done++;
    }
  }
  return expected ? Math.round((done / expected) * 100) : 0;
}
