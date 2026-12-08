import AsyncStorage from "@react-native-async-storage/async-storage";
import * as SecureStore from "expo-secure-store";
import { safeFileName, wipeExportFiles } from "./exports";

// https only: Android blocks cleartext traffic in release builds.
export const API_URL = process.env.EXPO_PUBLIC_API_URL ?? "https://www.reachify.quest";
const SESSION_KEY = "reachify_session";

export type Priority = "low" | "med" | "high";
export type HabitCell = "done" | "missed" | "future" | "off";

export interface TaskView {
  id: string;
  title: string;
  tags: string[];
  priority: Priority;
  done: boolean;
  overdue: boolean;
  dueDate: string | null;
  dueLabel: string;
  dueShort: string;
  goalTitle: string | null;
  subtasks: { done: number; total: number } | null;
  status?: "todo" | "doing" | "done";
}

/** Raw row from /tasks (the Tasks tab). */
export interface TaskRow {
  id: string;
  title: string;
  notes: string | null;
  due_date: string | null;
  due_time: string | null;
  priority: Priority;
  status: "todo" | "doing" | "done";
  tags: string[];
  completed_at?: string | null;
  goal_title?: string | null;
  subtasks?: { done: number; total: number } | null;
  /** Repeat label such as "daily", or null. */
  repeat?: string | null;
}

export interface HabitView {
  id: string;
  name: string;
  shortName: string;
  frequencyLabel: string | null;
  week: HabitCell[];
  todayIndex: number;
  todayDone: boolean;
  scheduledToday: boolean;
  streakLabel: string;
  bestLabel: string;
}

export interface AgendaItem {
  key: string;
  kind: "task" | "event";
  title: string;
  startMin: number;
  endMin: number | null;
  location: string | null;
  done: boolean;
  taskId?: string;
}
export interface DayAgenda {
  allDay: { key: string; title: string }[];
  timed: AgendaItem[];
  anytime: AgendaItem[];
}

export interface TodayData {
  /** Checklist flags for the first-launch screen. */
  setup?: { calendarLinked: boolean; hasTask: boolean; hasGoal: boolean; hasHabit: boolean };
  name: string;
  greeting: string;
  today: string;
  todayLong: string;
  overdue: TaskView[];
  todayTasks: TaskView[];
  tomorrowTasks: TaskView[];
  week: { label: string; done: number; total: number; habitsPct: number };
  habits: HabitView[];
  habitsDoneToday: number;
  habitsScheduledToday: number;
  topStreak: { name: string; days: number } | null;
  nowMin: number;
  goals: { id: string; title: string; pct: number; meta: string }[];
  agenda: DayAgenda;
  tomorrowAgenda: DayAgenda;
  calendar: { configured: boolean; syncedMinutesAgo: number | null; error: string | null };
}

export type CalendarStatus = { configured: boolean; syncedMinutesAgo: number | null; error: string | null };
export interface GoalCard {
  id: string;
  title: string;
  category: string;
  timeframe: string;
  status: "active" | "paused" | "completed" | "dropped";
  pct: number;
  progress: string;
  target: string | null;
  daysLeft: number | null;
  type: "milestone" | "numeric" | "tasks";
}

/** A request gets 10 s. Slower than that, or a 5xx, reads as a server problem, never as "No connection". */
const REQUEST_TIMEOUT_MS = 10000;
export const SERVER_SLOW = "Server did not answer. Try again.";

export class AuthError extends Error {}
/** The server answered with an error. `retryAfter` is the lockout in seconds, when the login route sends one. */
export class ApiError extends Error {
  constructor(message: string, readonly retryAfter?: number, readonly status?: number) { super(message); }
}
/** No answer from the server (offline, timeout, DNS). */
export class OfflineError extends Error {}

export const getSession = () => SecureStore.getItemAsync(SESSION_KEY);
/** On-device copy of the Dashboard payload (see today-cache.ts). Removed on sign-out. */
export const TODAY_CACHE_KEY = "reachify_today_cache";
export const clearSession = async () => {
  wipeExportFiles();
  await AsyncStorage.removeItem(TODAY_CACHE_KEY).catch(() => {});
  await SecureStore.deleteItemAsync(SESSION_KEY);
};

async function call<T>(path: string, init: RequestInit = {}, auth = true): Promise<T> {
  const headers: Record<string, string> = { "Content-Type": "application/json" };
  if (auth) {
    const stored = await getSession();
    if (!stored) throw new AuthError("Signed out");
    headers.Authorization = `Bearer ${stored}`;
  }
  let res: Response;
  const ctl = new AbortController();
  let timedOut = false;
  const timer = setTimeout(() => { timedOut = true; ctl.abort(); }, REQUEST_TIMEOUT_MS);
  try {
    res = await fetch(`${API_URL}/api/mobile${path}`, { ...init, headers, signal: ctl.signal });
  } catch {
    // Only a fetch that never reached the server is "offline". A request that ran out of time is the server's problem.
    if (timedOut) throw new ApiError(SERVER_SLOW, undefined, 0);
    throw new OfflineError("No connection. Check your internet and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && auth) {
    await clearSession();
    throw new AuthError("Session expired");
  }
  const data = (await res.json().catch(() => null)) ?? {};
  if (res.status >= 500) throw new ApiError(SERVER_SLOW, undefined, res.status);
  if (!res.ok) {
    const wait = typeof data.retryAfter === "number" && data.retryAfter > 0 ? Math.ceil(data.retryAfter) : undefined;
    throw new ApiError(String(data.error ?? `Request failed (${res.status})`).slice(0, 200), wait, res.status);
  }
  return data as T;
}
const send = (method: string, body?: unknown): RequestInit => ({
  method,
  body: body === undefined ? undefined : JSON.stringify(body),
});

export async function login(id: string, password: string, remember = true): Promise<void> {
  const res = await call<{ token: string }>("/login", send("POST", { id, password, remember }), false);
  await SecureStore.setItemAsync(SESSION_KEY, res.token);
}

// The server may be older than this app (a route missing, a field missing). Every read below is
// normalised to the shape the screens expect, so a partial answer shows empty data instead of crashing.
const isObj = (x: unknown): x is Record<string, any> => typeof x === "object" && x !== null && !Array.isArray(x);
const arr = <T,>(x: unknown): T[] => (Array.isArray(x) ? (x as T[]) : []);
const num = (x: unknown, d = 0) => (typeof x === "number" && Number.isFinite(x) ? x : d);
const str = (x: unknown, d = "") => (typeof x === "string" ? x : d);
const strOrNull = (x: unknown) => (typeof x === "string" ? x : null);
const localIso = () => { const d = new Date(); return `${d.getFullYear()}-${String(d.getMonth() + 1).padStart(2, "0")}-${String(d.getDate()).padStart(2, "0")}`; };
const stale = () => new ApiError("The server does not support this yet. Try again later.");
const calStatus = (x: unknown): CalendarStatus => {
  const c = isObj(x) ? x : {};
  return { configured: c.configured === true, syncedMinutesAgo: typeof c.syncedMinutesAgo === "number" ? c.syncedMinutesAgo : null, error: strOrNull(c.error) };
};
const taskView = (x: any): TaskView => ({
  id: str(x?.id), title: str(x?.title), tags: arr<string>(x?.tags), priority: x?.priority ?? "med", done: x?.done === true, overdue: x?.overdue === true,
  dueDate: strOrNull(x?.dueDate), dueLabel: str(x?.dueLabel), dueShort: str(x?.dueShort), goalTitle: strOrNull(x?.goalTitle),
  subtasks: isObj(x?.subtasks) ? { done: num(x.subtasks.done), total: num(x.subtasks.total) } : null, status: x?.status,
});
const habitView = (x: any): HabitView => ({
  id: str(x?.id), name: str(x?.name), shortName: str(x?.shortName, str(x?.name)), frequencyLabel: strOrNull(x?.frequencyLabel), week: arr<HabitCell>(x?.week),
  todayIndex: num(x?.todayIndex), todayDone: x?.todayDone === true, scheduledToday: x?.scheduledToday === true, streakLabel: str(x?.streakLabel), bestLabel: str(x?.bestLabel),
});
const agendaItem = (x: any): AgendaItem => ({
  key: str(x?.key, str(x?.title)), kind: x?.kind === "event" ? "event" : "task", title: str(x?.title), startMin: num(x?.startMin),
  endMin: typeof x?.endMin === "number" ? x.endMin : null, location: strOrNull(x?.location), done: x?.done === true, taskId: typeof x?.taskId === "string" ? x.taskId : undefined,
});
const dayAgenda = (x: any): DayAgenda => ({
  allDay: arr<any>(x?.allDay).map((a) => ({ key: str(a?.key, str(a?.title)), title: str(a?.title) })),
  timed: arr(x?.timed).map(agendaItem), anytime: arr(x?.anytime).map(agendaItem),
});
export function normalizeToday(x: unknown): TodayData {
  if (!isObj(x)) throw stale();
  const w = isObj(x.week) ? x.week : {};
  return {
    setup: isObj(x.setup) ? { calendarLinked: x.setup.calendarLinked === true, hasTask: x.setup.hasTask === true, hasGoal: x.setup.hasGoal === true, hasHabit: x.setup.hasHabit === true } : undefined,
    name: str(x.name), greeting: str(x.greeting), today: str(x.today, localIso()), todayLong: str(x.todayLong),
    overdue: arr(x.overdue).map(taskView), todayTasks: arr(x.todayTasks).map(taskView), tomorrowTasks: arr(x.tomorrowTasks).map(taskView),
    week: { label: str(w.label), done: num(w.done), total: num(w.total), habitsPct: num(w.habitsPct) },
    habits: arr(x.habits).map(habitView), habitsDoneToday: num(x.habitsDoneToday), habitsScheduledToday: num(x.habitsScheduledToday),
    topStreak: isObj(x.topStreak) ? { name: str(x.topStreak.name), days: num(x.topStreak.days) } : null,
    nowMin: num(x.nowMin, new Date().getHours() * 60 + new Date().getMinutes()),
    goals: arr<any>(x.goals).map((g) => ({ id: str(g?.id), title: str(g?.title), pct: num(g?.pct), meta: str(g?.meta) })),
    agenda: dayAgenda(x.agenda), tomorrowAgenda: dayAgenda(x.tomorrowAgenda), calendar: calStatus(x.calendar),
  };
}
const taskRow = (x: any): TaskRow => ({
  id: str(x?.id), title: str(x?.title), notes: strOrNull(x?.notes), due_date: strOrNull(x?.due_date), due_time: strOrNull(x?.due_time),
  priority: x?.priority === "low" || x?.priority === "high" ? x.priority : "med", status: x?.status === "doing" || x?.status === "done" ? x.status : "todo",
  tags: arr<string>(x?.tags), completed_at: strOrNull(x?.completed_at), goal_title: strOrNull(x?.goal_title),
  subtasks: isObj(x?.subtasks) ? { done: num(x.subtasks.done), total: num(x.subtasks.total) } : null, repeat: strOrNull(x?.repeat),
});
const goalCard = (x: any): GoalCard => ({
  id: str(x?.id), title: str(x?.title), category: str(x?.category), timeframe: str(x?.timeframe),
  status: ["paused", "completed", "dropped"].includes(x?.status) ? x.status : "active", pct: num(x?.pct), progress: str(x?.progress),
  target: strOrNull(x?.target), daysLeft: typeof x?.daysLeft === "number" ? x.daysLeft : null, type: x?.type === "numeric" || x?.type === "tasks" ? x.type : "milestone",
});
const goalRaw = (x: any): GoalRaw => ({
  ...(isObj(x) ? x : {}), id: str(x?.id), title: str(x?.title), category: str(x?.category), timeframe: str(x?.timeframe),
  status: ["paused", "completed", "dropped"].includes(x?.status) ? x.status : "active", target_date: strOrNull(x?.target_date),
  target_value: typeof x?.target_value === "number" ? x.target_value : null, current_value: num(x?.current_value), unit: strOrNull(x?.unit),
});

export const getToday = () => call<unknown>("/today").then(normalizeToday);
export const listTasks = (status: "open" | "done" | "all" = "open") =>
  call<any>(`/tasks?status=${encodeURIComponent(status)}`).then((r) => arr(r?.tasks).map(taskRow));
export type TaskView_ = "today" | "overdue" | "upcoming" | "done_today";
/** Tasks for one tab. `view` and `tag` are the server-side filters from GET /tasks. */
export const queryTasks = (q: { view?: TaskView_; status?: "open" | "done" | "all"; tag?: string }) => {
  const p = new URLSearchParams();
  if (q.view) p.set("view", q.view);
  if (q.status) p.set("status", q.status);
  if (q.tag) p.set("tag", q.tag);
  return call<any>(`/tasks?${p.toString()}`).then((r): { tasks: TaskRow[]; today: string } => ({ tasks: arr(r?.tasks).map(taskRow), today: str(r?.today, localIso()) }));
};
export const listTags = () => call<any>("/tags").then((r) => arr<any>(r?.tags).filter((t) => typeof t?.tag === "string").map((t) => ({ tag: t.tag as string, count: num(t.count) })));
export interface ParsedTaskPreview { title: string; due_date: string | null; due_time: string | null; tags: string[]; repeat: string | null }
export const parseTask = (text: string) => call<any>("/tasks/parse", send("POST", { text })).then((r): ParsedTaskPreview => ({ title: str(r?.title), due_date: strOrNull(r?.due_date), due_time: strOrNull(r?.due_time), tags: arr<string>(r?.tags), repeat: strOrNull(r?.repeat) }));

export interface CalendarItem {
  key: string; kind: "event" | "task"; date: string; title: string; allDay: boolean;
  startMin: number | null; endMin: number | null; location: string | null; done: boolean; taskId?: string;
}
export interface CalendarData {
  from: string; to: string; today: string; nowMin: number; items: CalendarItem[];
  calendar: { configured: boolean; syncedMinutesAgo: number | null; error: string | null };
}
export const getCalendar = (from: string, to: string) => call<any>(`/calendar?from=${from}&to=${to}`).then((r): CalendarData => {
  if (!isObj(r) || !Array.isArray(r.items)) throw stale();
  return {
    from: str(r.from, from), to: str(r.to, to), today: str(r.today, localIso()), nowMin: num(r.nowMin, new Date().getHours() * 60 + new Date().getMinutes()),
    items: r.items.filter((i: any) => isObj(i) && typeof i.date === "string").map((i: any): CalendarItem => ({
      key: str(i.key, `${i.date}-${str(i.title)}`), kind: i.kind === "event" ? "event" : "task", date: i.date, title: str(i.title), allDay: i.allDay === true,
      startMin: typeof i.startMin === "number" ? i.startMin : null, endMin: typeof i.endMin === "number" ? i.endMin : null, location: strOrNull(i.location), done: i.done === true,
      taskId: typeof i.taskId === "string" ? i.taskId : undefined,
    })),
    calendar: calStatus(r.calendar),
  };
});

export interface TrackerHabit {
  id: string; name: string; schedule: string; scheduledToday: boolean; todayDone: boolean;
  streak: number; best: number; unit: "d" | "wk"; weekDone: number; target: number | null;
}
export interface TrackerData {
  today: string; doneToday: number; scheduledToday: number; habits: TrackerHabit[];
  heatmap: { weekStart: string; levels: number[] }[]; weekPct: number; monthPct: number;
}
export const getTracker = () => call<any>("/habits/summary").then((r): TrackerData => {
  if (!isObj(r) || !Array.isArray(r.habits)) throw stale();
  return {
    today: str(r.today, localIso()), doneToday: num(r.doneToday), scheduledToday: num(r.scheduledToday), weekPct: num(r.weekPct), monthPct: num(r.monthPct),
    habits: r.habits.map((h: any): TrackerHabit => ({
      id: str(h?.id), name: str(h?.name), schedule: str(h?.schedule), scheduledToday: h?.scheduledToday === true, todayDone: h?.todayDone === true,
      streak: num(h?.streak), best: num(h?.best), unit: h?.unit === "wk" ? "wk" : "d", weekDone: num(h?.weekDone), target: typeof h?.target === "number" ? h.target : null,
    })),
    heatmap: arr<any>(r.heatmap).map((w) => ({ weekStart: str(w?.weekStart), levels: arr<unknown>(w?.levels).map((l) => num(l)) })),
  };
});

export const quickAdd = (text: string) => call<{ id: string; title: string; when: string }>("/tasks", send("POST", { text }));
export const setDone = (id: string, done: boolean) => call(`/tasks/${encodeURIComponent(id)}`, send("POST", { done }));
export const updateTask = (
  id: string,
  patch: Partial<Pick<TaskRow, "title" | "notes" | "due_date" | "due_time" | "priority">>,
) => call(`/tasks/${encodeURIComponent(id)}`, send("PATCH", patch));
export const deleteTask = (id: string) => call(`/tasks/${encodeURIComponent(id)}`, send("DELETE"));
export const setHabit = (id: string, done: boolean) => call(`/habits/${encodeURIComponent(id)}`, send("POST", { done }));
export const listGoals = () => call<any>("/goals").then((r) => arr(r?.goals).map(goalCard));

export interface HabitRaw {
  id: string;
  name: string;
  short_name: string | null;
  days: number[] | null;
  target_per_week: number | null;
}
export interface HabitInput {
  name: string;
  short_name?: string | null;
  days?: number[];
  target_per_week?: number | null;
}
export const listHabits = () => call<any>("/habits").then((r) => arr<any>(r?.habits).map((h): HabitRaw => ({ id: str(h?.id), name: str(h?.name), short_name: strOrNull(h?.short_name), days: Array.isArray(h?.days) ? h.days : null, target_per_week: typeof h?.target_per_week === "number" ? h.target_per_week : null })));
export const createHabit = (b: HabitInput) => call("/habits", send("POST", b));
export const updateHabit = (id: string, b: HabitInput) => call(`/habits/${encodeURIComponent(id)}`, send("PATCH", b));
export const deleteHabit = (id: string) => call(`/habits/${encodeURIComponent(id)}`, send("DELETE"));

export interface GoalRaw {
  id: string;
  title: string;
  category: string;
  timeframe: string;
  status: "active" | "paused" | "completed" | "dropped";
  target_date: string | null;
  target_value: number | null;
  current_value: number;
  unit: string | null;
  type?: "milestone" | "numeric" | "tasks";
  description?: string | null;
  started_at?: string | null;
  completed_at?: string | null;
  reflection?: string | null;
  created_at?: string;
}
/** `note` is saved with a number change in the goal update log. */
export type GoalInput = Partial<Omit<GoalRaw, "id">> & { note?: string };

export interface Milestone { id: string; title: string; done: boolean; sort_order: number }
export interface GoalUpdate { id: string; value: number; delta: number; note: string | null; created_at: string }
export interface GoalDetailData {
  goal: GoalRaw;
  milestones: Milestone[];
  tasks: { id: string; title: string; due_date: string | null; due_time: string | null; status: "todo" | "doing" | "done"; priority: Priority }[];
  updates: GoalUpdate[];
  view: { pct: number; progress: string; targetLabel: string | null; daysLeft: number | null; today: string; created: string } | null;
}
export const getGoalDetail = (id: string) => call<any>(`/goals/${encodeURIComponent(id)}`).then((r): GoalDetailData => {
  if (!isObj(r) || !isObj(r.goal)) throw stale();
  const v = r.view;
  return {
    goal: goalRaw(r.goal),
    milestones: arr<any>(r.milestones).map((m) => ({ id: str(m?.id), title: str(m?.title), done: m?.done === true, sort_order: num(m?.sort_order) })),
    tasks: arr<any>(r.tasks).map((t) => ({ id: str(t?.id), title: str(t?.title), due_date: strOrNull(t?.due_date), due_time: strOrNull(t?.due_time), status: t?.status === "doing" || t?.status === "done" ? t.status : "todo", priority: t?.priority === "low" || t?.priority === "high" ? t.priority : "med" })),
    updates: arr<any>(r.updates).map((u) => ({ id: str(u?.id), value: num(u?.value), delta: num(u?.delta), note: strOrNull(u?.note), created_at: str(u?.created_at) })),
    view: isObj(v) ? { pct: num(v.pct), progress: str(v.progress), targetLabel: strOrNull(v.targetLabel), daysLeft: typeof v.daysLeft === "number" ? v.daysLeft : null, today: str(v.today, localIso()), created: str(v.created) } : null,
  };
});
export const addMilestone = (goalId: string, title: string) => call(`/goals/${encodeURIComponent(goalId)}/milestones`, send("POST", { title }));
export const setMilestone = (goalId: string, mid: string, patch: { title?: string; done?: boolean }) =>
  call(`/goals/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(mid)}`, send("PATCH", patch));
export const deleteMilestone = (goalId: string, mid: string) => call(`/goals/${encodeURIComponent(goalId)}/milestones/${encodeURIComponent(mid)}`, send("DELETE"));

export type GrowthRange = "7d" | "30d" | "90d" | "1y";
export interface GrowthData {
  today: string;
  rangeLabel: string;
  tasks: { done: number; planned: number; completed: number };
  bars: { label: string; value: number; planned: number; start: string }[];
  barsWeekly: boolean;
  habits: { pct: number; prev: number; best: string | null };
  review: { weekLabel: string; summary: { done: number; planned: number; best: string; worst: string }; reflection: string };
}
export const getGrowth = (range: GrowthRange) => call<any>(`/growth?range=${range}`).then((r): GrowthData => {
  if (!isObj(r) || !Array.isArray(r.bars)) throw stale();
  const t = isObj(r.tasks) ? r.tasks : {}, h = isObj(r.habits) ? r.habits : {}, rv = isObj(r.review) ? r.review : {}, sm = isObj(rv.summary) ? rv.summary : {};
  return {
    today: str(r.today, localIso()), rangeLabel: str(r.rangeLabel), barsWeekly: r.barsWeekly === true,
    tasks: { done: num(t.done), planned: num(t.planned), completed: num(t.completed) },
    bars: r.bars.map((b: any) => ({ label: str(b?.label), value: num(b?.value), planned: num(b?.planned), start: str(b?.start) })),
    habits: { pct: num(h.pct), prev: num(h.prev), best: strOrNull(h.best) },
    review: { weekLabel: str(rv.weekLabel), reflection: str(rv.reflection), summary: { done: num(sm.done), planned: num(sm.planned), best: str(sm.best), worst: str(sm.worst) } },
  };
});
export const saveReflection = (reflection: string) => call("/growth", send("POST", { reflection }));
export const refreshCalendar = () => call<any>("/calendar/refresh", send("POST")).then((r) => ({ calendar: calStatus(r?.calendar) }));

/** Download an export as text. Returns the file name the server chose and its content. */
export async function fetchExport(format: "json" | "csv", table?: string): Promise<{ filename: string; text: string }> {
  const stored = await getSession();
  if (!stored) throw new AuthError("Signed out");
  const q = format === "csv" ? `?format=csv&table=${encodeURIComponent(table ?? "tasks")}` : "?format=json";
  let res: Response;
  try {
    res = await fetch(`${API_URL}/api/mobile/export${q}`, { headers: { Authorization: `Bearer ${stored}` } });
  } catch {
    throw new OfflineError("No connection. Check your internet and try again.");
  }
  if (res.status === 401) { await clearSession(); throw new AuthError("Session expired"); }
  if (!res.ok) throw new ApiError(`Export failed (${res.status})`, undefined, res.status);
  return { filename: safeFileName(res.headers.get("x-filename") ?? "", `tracker-export.${format}`), text: await res.text() };
}
export const getGoal = (id: string) => call<any>(`/goals/${encodeURIComponent(id)}`).then((r) => { if (!isObj(r?.goal)) throw stale(); return goalRaw(r.goal); });
export const createGoal = (b: GoalInput & { title: string }) => call("/goals", send("POST", b));
export const updateGoal = (id: string, b: GoalInput) => call<{ ok: boolean; completed?: boolean }>(`/goals/${encodeURIComponent(id)}`, send("PATCH", b));
export const deleteGoal = (id: string) => call(`/goals/${encodeURIComponent(id)}`, send("DELETE"));