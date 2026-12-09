/**
 * Everything the screens read and write. Reads come from SQLite only; writes change SQLite at once and queue a sync operation.
 * The numbers (streaks, growth, goal progress) are computed here from local rows, with the same rules as the server (lib/*.ts).
 */
import type {
  CalendarData, CalendarItem, DayAgenda, GoalCard, GoalDetailData, GoalInput, GoalRaw, GrowthData, GrowthRange, HabitInput, HabitRaw,
  ParsedTaskPreview, TaskRow, TaskView, TodayData, TrackerData, TrackerHabit,
} from "../api";
import { ApiError } from "../net";
import { getRow, listRows, type Row } from "./db";
import { cleanGoal, cleanHabit } from "./shared/clean";
import {
  addDays, appTimeZone, diffDays, formatDayMonth, formatLongDate, formatShortDate, formatTimeOfDay, parseTime, startOfMonth, startOfWeek,
  WEEKDAYS_SHORT, zoned, zonedMidnight, type ISODate,
} from "./shared/dates";
import { buildGoalView } from "./shared/goals";
import { buildHabitView, HABIT_HISTORY_DAYS, isScheduled, weekHabitPct } from "./shared/habits";
import { parseQuickAdd } from "./shared/quickadd";
import { describeRule, sanitizeRule } from "./shared/recurrence";
import { localDelete, localInsert, localUpdate } from "./store";

const tz = () => appTimeZone();
const nowZ = () => zoned(new Date(), tz());
const PRIORITY_RANK = { high: 0, med: 1, low: 2 } as const;
const NO_CALENDAR = { configured: false, syncedMinutesAgo: null, error: null };

const topTasks = () => listRows("tasks", "WHERE parent_id IS NULL");
const activeHabits = () => listRows("habits", "WHERE archived = 0 ORDER BY sort_order, created_at");
const byGoal = <T extends Row>(rows: T[], key = "goal_id") => { const m = new Map<string, T[]>(); for (const r of rows) { const k = r[key] as string | null; if (k) (m.get(k) ?? m.set(k, []).get(k)!).push(r); } return m; };
async function habitLogs(from: ISODate) {
  const logs = await listRows("habit_logs", "WHERE date >= ?", [from]);
  const map = new Map<string, Set<ISODate>>();
  for (const l of logs) (map.get(l.habit_id) ?? map.set(l.habit_id, new Set()).get(l.habit_id)!).add(l.date);
  return { logs, map };
}
const fail = (msg: string) => new ApiError(msg);

// ── Tasks ─────────────────────────────────────────────────────────────

interface Extras { goalTitle: Map<string, string>; subs: Map<string, { done: number; total: number }> }
async function taskExtras(): Promise<Extras> {
  const [goals, subs] = await Promise.all([listRows("goals"), listRows("tasks", "WHERE parent_id IS NOT NULL")]);
  const subCount = new Map<string, { done: number; total: number }>();
  for (const s of subs) { const c = subCount.get(s.parent_id) ?? { done: 0, total: 0 }; c.total++; if (s.status === "done") c.done++; subCount.set(s.parent_id, c); }
  return { goalTitle: new Map(goals.map((g) => [g.id, g.title as string])), subs: subCount };
}

const toTaskRow = (r: Row, x: Extras): TaskRow => ({
  id: r.id, title: r.title ?? "", notes: r.notes ?? null, due_date: r.due_date ?? null, due_time: r.due_time ? String(r.due_time).slice(0, 5) : null,
  priority: r.priority === "low" || r.priority === "high" ? r.priority : "med", status: r.status === "doing" || r.status === "done" ? r.status : "todo",
  tags: Array.isArray(r.tags) ? r.tags : [], completed_at: r.completed_at ?? null, goal_title: r.goal_id ? x.goalTitle.get(r.goal_id) ?? null : null,
  subtasks: x.subs.get(r.id) ?? null, repeat: r.recurrence ? describeRule(r.recurrence, r.due_date) : null,
});

export type TaskViewName = "today" | "overdue" | "upcoming" | "done_today";
/** Same filters as GET /tasks on the server, run on the phone. Capped at 300 like the server. */
export async function queryTasks(q: { view?: TaskViewName; status?: "open" | "done" | "all"; tag?: string }): Promise<{ tasks: TaskRow[]; today: string }> {
  const today = nowZ().iso;
  const status = q.view === "done_today" ? "done" : q.status ?? "open";
  const midnight = zonedMidnight(today, tz()).toISOString();
  let rows = await topTasks();
  if (status === "open") rows = rows.filter((r) => r.status !== "done");
  else if (status === "done") rows = rows.filter((r) => r.status === "done");
  if (q.view === "today") rows = rows.filter((r) => r.due_date === today);
  else if (q.view === "overdue") rows = rows.filter((r) => r.status !== "done" && r.due_date && r.due_date < today);
  else if (q.view === "upcoming") rows = rows.filter((r) => r.due_date && r.due_date > today);
  else if (q.view === "done_today") rows = rows.filter((r) => r.completed_at && r.completed_at >= midnight);
  if (q.tag) rows = rows.filter((r) => Array.isArray(r.tags) && r.tags.includes(q.tag!.slice(0, 40)));
  const due = (r: Row) => (r.due_date ?? "9999") + (r.due_time ?? "99:99");
  rows.sort(status === "done" ? (a, b) => String(b.completed_at ?? "").localeCompare(String(a.completed_at ?? "")) : (a, b) => due(a).localeCompare(due(b)));
  const x = await taskExtras();
  return { tasks: rows.slice(0, 300).map((r) => toTaskRow(r, x)), today };
}
export const listTasks = async (status: "open" | "done" | "all" = "open") => (await queryTasks({ status })).tasks;

export async function listTags() {
  const counts = new Map<string, number>();
  for (const r of await listRows("tasks", "WHERE status <> 'done'")) for (const tag of Array.isArray(r.tags) ? r.tags : []) counts.set(tag, (counts.get(tag) ?? 0) + 1);
  return [...counts].map(([tag, count]) => ({ tag, count })).sort((a, b) => b.count - a.count || a.tag.localeCompare(b.tag));
}

function parseText(text: string) {
  const today = nowZ().iso;
  const p = parseQuickAdd(text.slice(0, 500), today, "dmy");
  let due_date = p.due_date;
  if (p.due_time && !due_date) due_date = today;
  if (p.recurrence && !due_date) due_date = today;
  const recurrence = p.recurrence ? sanitizeRule(p.recurrence, due_date ?? today) : null;
  return { ...p, due_date, recurrence };
}
export async function parseTask(text: string): Promise<ParsedTaskPreview> {
  const p = parseText(text);
  return { title: p.title, due_date: p.due_date, due_time: p.due_time, tags: p.tags, repeat: p.recurrence ? describeRule(p.recurrence, p.due_date) : null };
}
export async function quickAdd(text: string): Promise<{ id: string; title: string; when: string }> {
  const p = parseText(text.trim().slice(0, 300));
  if (!p.title) throw fail("Add a title for the task.");
  const row = await localInsert("tasks", {
    title: p.title, due_date: p.due_date, due_time: p.due_time, priority: p.priority, tags: p.tags, recurrence: p.recurrence,
    reminder_offset: p.due_time ? 0 : null, status: "todo", notes: null, goal_id: null, parent_id: null, sort_order: 0,
  });
  const parts = [p.due_date && formatShortDate(p.due_date), p.due_time && formatTimeOfDay(p.due_time), p.recurrence && describeRule(p.recurrence, p.due_date)].filter(Boolean);
  return { id: row.id, title: p.title, when: parts.join(" \u00b7 ") || "no due date" };
}

export async function setDone(id: string, done: boolean): Promise<void> {
  // completed_at is stamped here for the screens; the server stamps its own and ignores this one.
  const row = await localUpdate("tasks", id, { status: done ? "done" : "todo", completed_at: done ? new Date().toISOString() : null });
  // A repeating task's next copy is made by the server when this change is sent; it shows up after that sync.
  if (row?.goal_id) await completeGoalIfDone(row.goal_id);
}
export async function updateTask(id: string, patch: Partial<Pick<TaskRow, "title" | "notes" | "due_date" | "due_time" | "priority">>): Promise<void> {
  const v: Record<string, unknown> = {};
  if (patch.title !== undefined) { const t = patch.title.trim().slice(0, 300); if (!t) throw fail("Title can't be empty."); v.title = t; }
  if (patch.notes !== undefined) v.notes = patch.notes?.slice(0, 10_000) || null;
  if (patch.due_date !== undefined) v.due_date = patch.due_date || null;
  if (patch.due_time !== undefined) v.due_time = patch.due_time || null;
  if (patch.priority !== undefined) v.priority = patch.priority;
  if (Object.keys(v).length) await localUpdate("tasks", id, v);
}
export async function deleteTask(id: string): Promise<void> { await localDelete("tasks", id); }

// ── Habits ────────────────────────────────────────────────────────────

export async function setHabit(id: string, done: boolean): Promise<void> {
  const today = nowZ().iso;
  const have = (await listRows("habit_logs", "WHERE habit_id = ? AND date = ?", [id, today]))[0];
  if (done && !have) await localInsert("habit_logs", { habit_id: id, date: today });
  else if (!done && have) await localDelete("habit_logs", have.id);
}
export async function listHabits(): Promise<HabitRaw[]> {
  return (await activeHabits()).map((h) => ({ id: h.id, name: h.name ?? "", short_name: h.short_name ?? null, days: Array.isArray(h.days) ? h.days : null, target_per_week: typeof h.target_per_week === "number" ? h.target_per_week : null }));
}
export async function createHabit(b: HabitInput): Promise<void> {
  const v = cleanHabit({ ...b });
  if (typeof v === "string") throw fail(v);
  const max = Math.max(0, ...(await listRows("habits")).map((h) => Number(h.sort_order) || 0));
  await localInsert("habits", { ...v, archived: false, sort_order: max + 1 });
}
export async function updateHabit(id: string, b: HabitInput): Promise<void> {
  const v = cleanHabit({ ...b });
  if (typeof v === "string") throw fail(v);
  await localUpdate("habits", id, v);
}
export async function deleteHabit(id: string): Promise<void> { await localDelete("habits", id); }

function dayRuns(h: Row, done: Set<ISODate>, today: ISODate, since: ISODate) {
  let current = 0;
  let d = done.has(today) || !isScheduled(h as any, today) ? today : addDays(today, -1);
  while (d >= since) {
    if (isScheduled(h as any, d)) { if (!done.has(d)) break; current++; }
    d = addDays(d, -1);
  }
  let best = 0, run = 0;
  for (let day = since; day <= today; day = addDays(day, 1)) {
    if (!isScheduled(h as any, day)) continue;
    if (done.has(day)) best = Math.max(best, ++run); else if (day !== today) run = 0;
  }
  return { current, best: Math.max(best, current) };
}
function weekRuns(h: Row, done: Set<ISODate>, today: ISODate, since: ISODate) {
  const target = h.target_per_week ?? 1;
  const count = (start: ISODate) => { let n = 0; for (let i = 0; i < 7; i++) if (done.has(addDays(start, i))) n++; return n; };
  const thisWeek = startOfWeek(today);
  let current = 0;
  for (let w = count(thisWeek) >= target ? thisWeek : addDays(thisWeek, -7); w >= startOfWeek(since); w = addDays(w, -7)) { if (count(w) < target) break; current++; }
  let best = 0, run = 0;
  for (let w = startOfWeek(since); w <= thisWeek; w = addDays(w, 7)) { if (count(w) >= target) best = Math.max(best, ++run); else if (w !== thisWeek) run = 0; }
  return { current, best: Math.max(best, current), weekDone: count(thisWeek) };
}
function scheduleText(h: Row, weekDone: number): string {
  if (h.target_per_week) return `${h.target_per_week}\u00d7 a week \u00b7 ${weekDone} done`;
  const d: number[] = Array.isArray(h.days) ? h.days : [];
  if (!d.length || d.length === 7) return "Daily";
  if (d.length === 5 && [0, 1, 2, 3, 4].every((x) => d.includes(x))) return "Weekdays";
  return [...d].sort().map((x) => WEEKDAYS_SHORT[x]).join(", ");
}

export async function getTracker(): Promise<TrackerData> {
  const HEATMAP_WEEKS = 20;
  const today = nowZ().iso;
  const logFrom = addDays(today, -HABIT_HISTORY_DAYS);
  const heatStart = addDays(startOfWeek(today), -7 * (HEATMAP_WEEKS - 1));
  const [habits, { logs, map }] = await Promise.all([activeHabits(), habitLogs(logFrom)]);
  const perDay = new Map<ISODate, number>();
  for (const l of logs) perDay.set(l.date, (perDay.get(l.date) ?? 0) + 1);
  const out: TrackerHabit[] = habits.map((h) => {
    const done = map.get(h.id) ?? new Set<ISODate>();
    const created = String(h.created_at ?? today).slice(0, 10);
    let since = created > logFrom ? created : logFrom;
    for (const d of done) if (d < since) since = d;
    if (h.target_per_week) {
      const r = weekRuns(h, done, today, since);
      return { id: h.id, name: h.name, schedule: scheduleText(h, r.weekDone), scheduledToday: true, todayDone: done.has(today), streak: r.current, best: r.best, unit: "wk", weekDone: r.weekDone, target: h.target_per_week };
    }
    const r = dayRuns(h, done, today, since);
    return { id: h.id, name: h.name, schedule: scheduleText(h, 0), scheduledToday: isScheduled(h as any, today), todayDone: done.has(today), streak: r.current, best: r.best, unit: "d", weekDone: 0, target: null };
  });
  const n = habits.length;
  const heatmap = Array.from({ length: HEATMAP_WEEKS }, (_, w) => {
    const weekStart = addDays(heatStart, 7 * w);
    return { weekStart, levels: Array.from({ length: 7 }, (_, i) => { const d = addDays(weekStart, i); return d > today ? -1 : n ? Math.min(4, Math.ceil(((perDay.get(d) ?? 0) / n) * 4)) : 0; }) };
  });
  const monthStart = startOfMonth(today);
  let expected = 0, got = 0;
  for (const h of habits) {
    const set = map.get(h.id) ?? new Set<ISODate>();
    let days = 0;
    for (let d = monthStart; d <= today; d = addDays(d, 1)) { if (set.has(d)) got++; if (h.target_per_week) days++; else if (isScheduled(h as any, d)) expected++; }
    if (h.target_per_week) expected += Math.max(1, Math.round((h.target_per_week * days) / 7));
  }
  const scheduled = out.filter((h) => h.scheduledToday);
  return {
    today, doneToday: scheduled.filter((h) => h.todayDone).length, scheduledToday: scheduled.length, habits: out, heatmap,
    weekPct: weekHabitPct(habits as any, map, today), monthPct: expected ? Math.min(100, Math.round((got / expected) * 100)) : 0,
  };
}

// ── Goals ─────────────────────────────────────────────────────────────

const counts = (rows: { done: boolean }[]) => ({ done: rows.filter((r) => r.done).length, total: rows.length });
function progressText(g: Row, ms: { done: number; total: number }, linked: { done: number; total: number }): string {
  if (g.type === "numeric") {
    const fmt = (n: number) => new Intl.NumberFormat("en-IN", { maximumFractionDigits: 2 }).format(n);
    const cur = Number(g.current_value) || 0, tgt = Number(g.target_value) || 0;
    return g.unit && /^[₹$€£¥]$/.test(g.unit) ? `${g.unit}${fmt(cur)} / ${g.unit}${fmt(tgt)}` : `${fmt(cur)} / ${fmt(tgt)}${g.unit ? ` ${g.unit}` : ""}`;
  }
  return g.type === "tasks" ? `${linked.done} of ${linked.total} linked tasks` : `${ms.done} of ${ms.total} milestones`;
}
const fmtFull = (iso: ISODate) => `${formatDayMonth(iso)} ${iso.slice(0, 4)}`;

export async function listGoals(): Promise<GoalCard[]> {
  const [goals, ms, tasks] = await Promise.all([listRows("goals", "ORDER BY target_date IS NULL, target_date"), listRows("goal_milestones"), listRows("tasks", "WHERE goal_id IS NOT NULL")]);
  const today = nowZ().iso;
  const msBy = byGoal(ms), tkBy = byGoal(tasks);
  return goals.map((g) => {
    const msC = counts((msBy.get(g.id) ?? []).map((m) => ({ done: !!m.done })));
    const lkC = counts((tkBy.get(g.id) ?? []).map((t) => ({ done: t.status === "done" })));
    const view = buildGoalView(g as any, msC, lkC, today);
    return {
      id: g.id, title: g.title, category: g.category ?? "personal", timeframe: g.timeframe ?? "yearly",
      status: ["paused", "completed", "dropped"].includes(g.status) ? g.status : "active", type: g.type === "numeric" || g.type === "tasks" ? g.type : "milestone",
      pct: view.pct, progress: progressText(g, msC, lkC), target: g.target_date ? fmtFull(g.target_date) : null, daysLeft: g.target_date ? diffDays(today, g.target_date) : null,
    };
  });
}

const toGoalRaw = (x: Row): GoalRaw => ({
  ...x, id: x.id, title: x.title ?? "", category: x.category ?? "", timeframe: x.timeframe ?? "", status: ["paused", "completed", "dropped"].includes(x.status) ? x.status : "active",
  target_date: x.target_date ?? null, target_value: typeof x.target_value === "number" ? x.target_value : x.target_value != null ? Number(x.target_value) : null,
  current_value: Number(x.current_value) || 0, unit: x.unit ?? null,
});
export async function getGoal(id: string): Promise<GoalRaw> {
  const g = await getRow("goals", id);
  if (!g) throw fail("This goal is gone.");
  return toGoalRaw(g);
}

export async function getGoalDetail(id: string): Promise<GoalDetailData> {
  const g = await getRow("goals", id);
  if (!g) throw fail("This goal is gone.");
  const [ms, linked, ups] = await Promise.all([
    listRows("goal_milestones", "WHERE goal_id = ? ORDER BY sort_order, created_at", [id]),
    listRows("tasks", "WHERE goal_id = ? AND parent_id IS NULL", [id]),
    listRows("goal_updates", "WHERE goal_id = ? ORDER BY created_at DESC LIMIT 50", [id]),
  ]);
  const today = nowZ().iso;
  const msC = counts(ms.map((m) => ({ done: !!m.done })));
  const lkC = counts(linked.map((t) => ({ done: t.status === "done" })));
  const view = buildGoalView(g as any, msC, lkC, today);
  linked.sort((a, b) => (a.due_date ?? "9").localeCompare(b.due_date ?? "9"));
  return {
    goal: toGoalRaw(g),
    milestones: ms.map((m) => ({ id: m.id, title: m.title ?? "", done: !!m.done, sort_order: Number(m.sort_order) || 0 })),
    tasks: linked.map((t) => ({ id: t.id, title: t.title ?? "", due_date: t.due_date ?? null, due_time: t.due_time ? String(t.due_time).slice(0, 5) : null, status: t.status === "doing" || t.status === "done" ? t.status : "todo", priority: t.priority === "low" || t.priority === "high" ? t.priority : "med" })),
    updates: ups.map((u) => ({ id: u.id, value: Number(u.value) || 0, delta: Number(u.delta) || 0, note: u.note ?? null, created_at: u.created_at ?? "" })),
    view: { pct: view.pct, progress: progressText(g, msC, lkC), targetLabel: g.target_date ? fmtFull(g.target_date) : null, daysLeft: g.target_date ? diffDays(today, g.target_date) : null, today, created: zoned(new Date(g.created_at ?? Date.now()), tz()).iso },
  };
}

/** Same rule as lib/goal-complete.ts: an active goal at 100% becomes completed. */
async function completeGoalIfDone(goalId: string): Promise<boolean> {
  const g = await getRow("goals", goalId);
  if (!g || g.status !== "active") return false;
  let done = false;
  if (g.type === "numeric") { const t = Number(g.target_value) || 0; done = t > 0 && Number(g.current_value) >= t; }
  else if (g.type === "tasks") { const r = await listRows("tasks", "WHERE goal_id = ? AND parent_id IS NULL", [goalId]); done = r.length > 0 && r.every((x) => x.status === "done"); }
  else { const r = await listRows("goal_milestones", "WHERE goal_id = ?", [goalId]); done = r.length > 0 && r.every((x) => !!x.done); }
  if (!done) return false;
  await localUpdate("goals", goalId, { status: "completed", completed_at: new Date().toISOString() });
  return true;
}

export async function createGoal(b: GoalInput & { title: string }): Promise<void> {
  const v = cleanGoal(b as Record<string, unknown>, true);
  if (typeof v === "string") throw fail(v);
  await localInsert("goals", { category: "personal", type: "milestone", timeframe: "yearly", status: "active", current_value: 0, ...v });
}
export async function updateGoal(id: string, b: GoalInput): Promise<{ ok: boolean; completed?: boolean }> {
  const v = cleanGoal(b as Record<string, unknown>, false);
  if (typeof v === "string") throw fail(v);
  if (!Object.keys(v).length) throw fail("Nothing to update.");
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 500) || null : null;
  const cur = await getRow("goals", id);
  if (!cur) throw fail("This goal is gone.");
  const prev = typeof v.current_value === "number" ? Number(cur.current_value) : null;
  if (v.status === "completed") { if (cur.status !== "completed") v.completed_at = new Date().toISOString(); }
  else if (v.status) v.completed_at = null;
  else if (cur.status === "completed" && typeof v.current_value === "number" && cur.target_value && v.current_value < Number(cur.target_value)) { v.status = "active"; v.completed_at = null; }
  await localUpdate("goals", id, v);
  if (prev !== null && v.current_value !== prev) await localInsert("goal_updates", { goal_id: id, value: v.current_value, delta: (v.current_value as number) - prev, note });
  return { ok: true, completed: await completeGoalIfDone(id) };
}
export async function deleteGoal(id: string): Promise<void> { await localDelete("goals", id); }

export async function addMilestone(goalId: string, title: string): Promise<void> {
  const t = title.trim().slice(0, 200);
  if (!t) throw fail("Title can't be empty.");
  const max = Math.max(0, ...(await listRows("goal_milestones", "WHERE goal_id = ?", [goalId])).map((m) => Number(m.sort_order) || 0));
  await localInsert("goal_milestones", { goal_id: goalId, title: t, done: false, sort_order: max + 1 });
}
export async function setMilestone(goalId: string, mid: string, patch: { title?: string; done?: boolean }): Promise<void> {
  const v: Record<string, unknown> = {};
  if (patch.title !== undefined) { const t = patch.title.trim().slice(0, 200); if (!t) throw fail("Title can't be empty."); v.title = t; }
  if (patch.done !== undefined) { v.done = patch.done; v.done_at = patch.done ? new Date().toISOString() : null; }
  await localUpdate("goal_milestones", mid, v);
  if (patch.done) await completeGoalIfDone(goalId);
}
export async function deleteMilestone(_goalId: string, mid: string): Promise<void> { await localDelete("goal_milestones", mid); }

// ── Dashboard ─────────────────────────────────────────────────────────

function greetingFor(minutes: number): string {
  if (minutes < 5 * 60) return "Good evening";
  if (minutes < 12 * 60) return "Good morning";
  if (minutes < 17 * 60) return "Good afternoon";
  return "Good evening";
}

function buildAgenda(day: ISODate, tasks: Row[]): DayAgenda {
  const timed: DayAgenda["timed"] = [], anytime: DayAgenda["anytime"] = [];
  for (const t of tasks) {
    if (t.due_date !== day) continue;
    const min = parseTime(t.due_time);
    const item = { key: t.id, kind: "task" as const, title: t.title, startMin: min ?? 0, endMin: null, location: null, done: t.status === "done", taskId: t.id };
    (min === null ? anytime : timed).push(item);
  }
  timed.sort((a, b) => a.startMin - b.startMin);
  return { allDay: [], timed, anytime };
}

export async function getToday(): Promise<TodayData> {
  const now = nowZ();
  const today = now.iso, tomorrow = addDays(today, 1);
  const weekStart = startOfWeek(today), weekEnd = addDays(weekStart, 6);
  const [tasks, habits, goals, ms, x, { map }] = await Promise.all([
    topTasks(), activeHabits(), listRows("goals", "WHERE status = 'active' ORDER BY target_date IS NULL, target_date"), listRows("goal_milestones"), taskExtras(), habitLogs(addDays(today, -HABIT_HISTORY_DAYS)),
  ]);
  const allTasks = await listRows("tasks", "WHERE goal_id IS NOT NULL");

  const toView = (t: Row): TaskView & { _min: number | null } => {
    const min = parseTime(t.due_time);
    const overdue = !!t.due_date && t.due_date < today && t.status !== "done";
    const time = min !== null ? formatTimeOfDay(t.due_time) : "";
    let dueLabel = time, dueShort = time;
    if (overdue) { dueLabel = formatShortDate(t.due_date); dueShort = dueLabel.split(" ")[0]; }
    else if (t.due_date === tomorrow) { dueLabel = time || "Tomorrow"; dueShort = time || "Tmrw"; }
    return {
      id: t.id, title: t.title, tags: Array.isArray(t.tags) ? t.tags : [], priority: t.priority === "low" || t.priority === "high" ? t.priority : "med", done: t.status === "done", overdue,
      dueDate: t.due_date ?? null, dueLabel, dueShort, goalTitle: t.goal_id ? x.goalTitle.get(t.goal_id) ?? null : null, subtasks: x.subs.get(t.id) ?? null, status: t.status, _min: min,
    };
  };
  const strip = ({ _min, ...v }: TaskView & { _min: number | null }): TaskView => v;
  const sortTasks = (a: TaskView & { _min: number | null }, b: TaskView & { _min: number | null }) => {
    if (a.done !== b.done) return a.done ? 1 : -1;
    if (a._min !== b._min) return a._min === null ? 1 : b._min === null ? -1 : a._min - b._min;
    return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
  };
  const overdueRows = tasks.filter((t) => t.status !== "done" && t.due_date && t.due_date < today).sort((a, b) => a.due_date.localeCompare(b.due_date));
  const todayRows = tasks.filter((t) => t.due_date === today);
  const tomorrowRows = tasks.filter((t) => t.due_date === tomorrow && t.status !== "done");

  const habitViews = habits.map((h) => buildHabitView(h as any, map.get(h.id) ?? new Set(), today));
  const scheduledToday = habitViews.filter((h) => h.scheduledToday);
  const top = habitViews.reduce<(typeof habitViews)[number] | null>((best, h) => (h.currentStreakDays > (best?.currentStreakDays ?? 0) ? h : best), null);
  const weekRows = tasks.filter((t) => t.due_date && t.due_date >= weekStart && t.due_date <= weekEnd);
  const msBy = byGoal(ms), tkBy = byGoal(allTasks);

  return {
    setup: { calendarLinked: false, hasTask: tasks.length > 0, hasGoal: (await listRows("goals")).length > 0, hasHabit: (await listRows("habits")).length > 0 },
    name: "", greeting: greetingFor(now.minutes), today, todayLong: formatLongDate(today),
    overdue: overdueRows.map(toView).map(strip), todayTasks: todayRows.map(toView).sort(sortTasks).map(strip), tomorrowTasks: tomorrowRows.map(toView).sort(sortTasks).map(strip),
    week: { label: `${formatDayMonth(weekStart)} \u2013 ${formatDayMonth(weekEnd)}`, done: weekRows.filter((t) => t.status === "done").length, total: weekRows.length, habitsPct: weekHabitPct(habits as any, map, today) },
    habits: habitViews.map((h) => ({ id: h.id, name: h.name, shortName: h.shortName, frequencyLabel: h.frequencyLabel, week: h.week, todayIndex: h.todayIndex, todayDone: h.todayDone, scheduledToday: h.scheduledToday, streakLabel: h.streakLabel, bestLabel: h.bestLabel })),
    habitsDoneToday: scheduledToday.filter((h) => h.todayDone).length, habitsScheduledToday: scheduledToday.length,
    topStreak: top && top.currentStreakDays >= 2 ? { name: top.name, days: top.currentStreakDays } : null,
    nowMin: now.minutes,
    goals: goals.map((g) => buildGoalView(g as any, counts((msBy.get(g.id) ?? []).map((m) => ({ done: !!m.done }))), counts((tkBy.get(g.id) ?? []).map((t) => ({ done: t.status === "done" }))), today)),
    agenda: buildAgenda(today, tasks), tomorrowAgenda: buildAgenda(tomorrow, tasks.filter((t) => t.status !== "done")), calendar: NO_CALENDAR,
  };
}

// ── Calendar (tasks only while Google Calendar is off) ────────────────

export async function getCalendar(from: string, to: string): Promise<CalendarData> {
  const now = nowZ();
  const tasks = (await topTasks()).filter((t) => t.due_date && t.due_date >= from && t.due_date <= to);
  const items: CalendarItem[] = tasks.map((t) => ({ key: t.id, kind: "task", date: t.due_date, title: t.title, allDay: false, startMin: parseTime(t.due_time), endMin: null, location: null, done: t.status === "done", taskId: t.id }));
  items.sort((a, b) => (a.date === b.date ? (a.startMin ?? -1) - (b.startMin ?? -1) : a.date < b.date ? -1 : 1));
  return { from, to, today: now.iso, nowMin: now.minutes, items, calendar: NO_CALENDAR };
}

// ── Growth ────────────────────────────────────────────────────────────

const RANGES = { "7d": 7, "30d": 30, "90d": 90, "1y": 365 } as const;

function habitRate(habits: Row[], logs: Map<string, Set<ISODate>>, from: ISODate, to: ISODate) {
  let due = 0, done = 0;
  const per = new Map<string, { due: number; done: number }>();
  for (const h of habits) {
    const set = logs.get(h.id) ?? new Set<ISODate>();
    const created = String(h.created_at ?? from).slice(0, 10);
    const c = { due: 0, done: 0 };
    if (h.target_per_week) {
      for (let w = startOfWeek(from); w <= to; w = addDays(w, 7)) {
        let n = 0, days = 0;
        for (let i = 0; i < 7; i++) { const d = addDays(w, i); if (d < from || d > to) continue; days++; if (set.has(d)) n++; }
        const expected = Math.round((h.target_per_week * days) / 7);
        c.due += expected; c.done += Math.min(n, expected);
      }
    } else {
      for (let d = from; d <= to; d = addDays(d, 1)) {
        if (d < created && !set.has(d)) continue;
        if (!isScheduled(h as any, d)) continue;
        c.due++; if (set.has(d)) c.done++;
      }
    }
    per.set(h.id, c); due += c.due; done += c.done;
  }
  return { pct: due ? Math.round((done / due) * 100) : 0, per };
}

export async function getGrowth(range: GrowthRange): Promise<GrowthData> {
  const today = nowZ().iso;
  const days = RANGES[range];
  const from = addDays(today, -(days - 1)), prevFrom = addDays(from, -days);
  const weekStart = startOfWeek(today), weekEnd = addDays(weekStart, 6);
  const earliest = prevFrom < addDays(weekStart, -7 * 12) ? prevFrom : addDays(weekStart, -7 * 12);
  const [tasks, habits, { map }, review] = await Promise.all([
    listRows("tasks"), activeHabits(), habitLogs(earliest), listRows("weekly_reviews", "WHERE week_start = ? LIMIT 1", [weekStart]),
  ]);
  const completedDay = (t: Row) => (t.completed_at ? zoned(new Date(t.completed_at), tz()).iso : null);
  const top = tasks.filter((t) => !t.parent_id);
  const planned = top.filter((t) => t.due_date && t.due_date >= from && t.due_date <= today);
  const perDay = new Map<ISODate, number>();
  for (const t of tasks) { const d = completedDay(t); if (d && d >= from && d <= today) perDay.set(d, (perDay.get(d) ?? 0) + 1); }
  const plannedPerDay = new Map<ISODate, number>();
  for (const t of planned) plannedPerDay.set(t.due_date, (plannedPerDay.get(t.due_date) ?? 0) + 1);
  const bars: GrowthData["bars"] = [];
  if (days <= 90) for (let d = from; d <= today; d = addDays(d, 1)) bars.push({ label: formatDayMonth(d), value: perDay.get(d) ?? 0, planned: plannedPerDay.get(d) ?? 0, start: d });
  else for (let w = startOfWeek(from); w <= today; w = addDays(w, 7)) {
    let v = 0, p = 0;
    for (let i = 0; i < 7; i++) { const d = addDays(w, i); v += perDay.get(d) ?? 0; p += plannedPerDay.get(d) ?? 0; }
    bars.push({ label: `wk of ${formatDayMonth(w)}`, value: v, planned: p, start: w });
  }
  const now = habitRate(habits, map, from, today), prev = habitRate(habits, map, prevFrom, addDays(from, -1));
  const bestHabit = habits.map((h) => ({ h, c: now.per.get(h.id)! })).filter((x) => x.c.due).sort((a, b) => b.c.done / b.c.due - a.c.done / a.c.due)[0];
  const weekPlanned = top.filter((t) => t.due_date && t.due_date >= weekStart && t.due_date <= weekEnd);
  const wk = habitRate(habits, map, weekStart, today);
  const ranked = habits.map((h) => ({ h, c: wk.per.get(h.id)! })).filter((x) => x.c.due).sort((a, b) => b.c.done / b.c.due - a.c.done / a.c.due);
  const last = ranked.at(-1);
  return {
    today, rangeLabel: `${formatDayMonth(from)} \u2013 ${formatDayMonth(today)}`,
    tasks: { done: planned.filter((t) => t.status === "done").length, planned: planned.length, completed: [...perDay.values()].reduce((a, b) => a + b, 0) },
    bars, barsWeekly: days > 90, habits: { pct: now.pct, prev: prev.pct, best: bestHabit?.h.name ?? null },
    review: {
      weekLabel: `${formatDayMonth(weekStart)} \u2013 ${formatDayMonth(weekEnd)}`, reflection: review[0]?.reflection ?? "",
      summary: {
        done: weekPlanned.filter((t) => t.status === "done").length, planned: weekPlanned.length,
        best: ranked[0] ? `${ranked[0].h.name} \u00b7 ${ranked[0].c.done}/${ranked[0].c.due}` : "\u2014",
        worst: ranked.length > 1 && last && last.c.done / last.c.due < ranked[0].c.done / ranked[0].c.due ? `${last.h.name} \u00b7 ${last.c.done}/${last.c.due}` : "\u2014",
      },
    },
  };
}

/** Saves this week's reflection (one row per week). */
export async function saveReflection(reflection: string): Promise<void> {
  const week_start = startOfWeek(nowZ().iso);
  const text = reflection.trim().slice(0, 10_000) || null;
  const have = (await listRows("weekly_reviews", "WHERE week_start = ? LIMIT 1", [week_start]))[0];
  if (have) await localUpdate("weekly_reviews", have.id, { reflection: text });
  else await localInsert("weekly_reviews", { week_start, reflection: text, summary_json: null });
}
