/**
 * The screens' one data module. Types live here. Reads and writes are served from the phone's SQLite copy (./local/data);
 * only login, export and the sync engine (./local/sync) talk to the server (./net).
 */
export * from "./net";
export {
  addMilestone, createGoal, createHabit, deleteGoal, deleteHabit, deleteMilestone, deleteTask, getCalendar, getGoal, getGoalDetail, getGrowth, getToday, getTracker,
  listGoals, listHabits, listTags, listTasks, parseTask, queryTasks, quickAdd, saveReflection, setDone, setHabit, setMilestone, updateGoal, updateHabit, updateTask,
} from "./local/data";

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

/** A task row as the Tasks tab shows it. */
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

export type TaskView_ = "today" | "overdue" | "upcoming" | "done_today";
export interface ParsedTaskPreview { title: string; due_date: string | null; due_time: string | null; tags: string[]; repeat: string | null }

export interface CalendarItem {
  key: string; kind: "event" | "task"; date: string; title: string; allDay: boolean;
  startMin: number | null; endMin: number | null; location: string | null; done: boolean; taskId?: string;
}
export interface CalendarData {
  from: string; to: string; today: string; nowMin: number; items: CalendarItem[];
  calendar: { configured: boolean; syncedMinutesAgo: number | null; error: string | null };
}

export interface TrackerHabit {
  id: string; name: string; schedule: string; scheduledToday: boolean; todayDone: boolean;
  streak: number; best: number; unit: "d" | "wk"; weekDone: number; target: number | null;
}
export interface TrackerData {
  today: string; doneToday: number; scheduledToday: number; habits: TrackerHabit[];
  heatmap: { weekStart: string; levels: number[] }[]; weekPct: number; monthPct: number;
}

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
