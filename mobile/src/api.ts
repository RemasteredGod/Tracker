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
  const timer = setTimeout(() => ctl.abort(), 15000);
  try {
    res = await fetch(`${API_URL}/api/mobile${path}`, { ...init, headers, signal: ctl.signal });
  } catch {
    throw new OfflineError("No connection. Check your internet and try again.");
  } finally {
    clearTimeout(timer);
  }
  if (res.status === 401 && auth) {
    await clearSession();
    throw new AuthError("Session expired");
  }
  const data = (await res.json().catch(() => null)) ?? {};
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

export const getToday = () => call<TodayData>("/today");
export const listTasks = (status: "open" | "done" | "all" = "open") =>
  call<{ tasks: TaskRow[] }>(`/tasks?status=${encodeURIComponent(status)}`).then((r) => r.tasks);
export type TaskView_ = "today" | "overdue" | "upcoming" | "done_today";
/** Tasks for one tab. `view` and `tag` are the server-side filters from GET /tasks. */
export const queryTasks = (q: { view?: TaskView_; status?: "open" | "done" | "all"; tag?: string }) => {
  const p = new URLSearchParams();
  if (q.view) p.set("view", q.view);
  if (q.status) p.set("status", q.status);
  if (q.tag) p.set("tag", q.tag);
  return call<{ tasks: TaskRow[] }>(`/tasks?${p.toString()}`).then((r) => r.tasks);
};
export const listTags = () => call<{ tags: { tag: string; count: number }[] }>("/tags").then((r) => r.tags);
export interface ParsedTaskPreview { title: string; due_date: string | null; due_time: string | null; tags: string[]; repeat: string | null }
export const parseTask = (text: string) => call<ParsedTaskPreview>("/tasks/parse", send("POST", { text }));

export interface CalendarItem {
  key: string; kind: "event" | "task"; date: string; title: string; allDay: boolean;
  startMin: number | null; endMin: number | null; location: string | null; done: boolean; taskId?: string;
}
export interface CalendarData {
  from: string; to: string; today: string; nowMin: number; items: CalendarItem[];
  calendar: { configured: boolean; syncedMinutesAgo: number | null; error: string | null };
}
export const getCalendar = (from: string, to: string) => call<CalendarData>(`/calendar?from=${from}&to=${to}`);

export interface TrackerHabit {
  id: string; name: string; schedule: string; scheduledToday: boolean; todayDone: boolean;
  streak: number; best: number; unit: "d" | "wk"; weekDone: number; target: number | null;
}
export interface TrackerData {
  today: string; doneToday: number; scheduledToday: number; habits: TrackerHabit[];
  heatmap: { weekStart: string; levels: number[] }[]; weekPct: number; monthPct: number;
}
export const getTracker = () => call<TrackerData>("/habits/summary");

export const quickAdd = (text: string) => call<{ id: string; title: string; when: string }>("/tasks", send("POST", { text }));
export const setDone = (id: string, done: boolean) => call(`/tasks/${encodeURIComponent(id)}`, send("POST", { done }));
export const updateTask = (
  id: string,
  patch: Partial<Pick<TaskRow, "title" | "notes" | "due_date" | "due_time" | "priority">>,
) => call(`/tasks/${encodeURIComponent(id)}`, send("PATCH", patch));
export const deleteTask = (id: string) => call(`/tasks/${encodeURIComponent(id)}`, send("DELETE"));
export const setHabit = (id: string, done: boolean) => call(`/habits/${encodeURIComponent(id)}`, send("POST", { done }));
export const listGoals = () => call<{ goals: GoalCard[] }>("/goals").then((r) => r.goals);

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
export const listHabits = () => call<{ habits: HabitRaw[] }>("/habits").then((r) => r.habits);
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
export const getGoalDetail = (id: string) => call<GoalDetailData>(`/goals/${encodeURIComponent(id)}`);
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
export const getGrowth = (range: GrowthRange) => call<GrowthData>(`/growth?range=${range}`);
export const saveReflection = (reflection: string) => call("/growth", send("POST", { reflection }));
export const refreshCalendar = () => call<{ calendar: { configured: boolean; syncedMinutesAgo: number | null; error: string | null } }>("/calendar/refresh", send("POST"));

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
export const getGoal = (id: string) => call<{ goal: GoalRaw }>(`/goals/${encodeURIComponent(id)}`).then((r) => r.goal);
export const createGoal = (b: GoalInput & { title: string }) => call("/goals", send("POST", b));
export const updateGoal = (id: string, b: GoalInput) => call<{ ok: boolean; completed?: boolean }>(`/goals/${encodeURIComponent(id)}`, send("PATCH", b));
export const deleteGoal = (id: string) => call(`/goals/${encodeURIComponent(id)}`, send("DELETE"));