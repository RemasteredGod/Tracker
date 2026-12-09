// Copied from ../../../../lib/types.ts
import type { ISODate } from "./dates";
import type { Priority, Recurrence } from "./quickadd";

export type { Priority, Recurrence };

// ── Database rows ─────────────────────────────────────────────────────
export interface TaskRow {
  id: string;
  parent_id?: string | null;
  notes?: string | null;
  created_at?: string;
  updated_at?: string;
  title: string;
  due_date: ISODate | null;
  due_time: string | null;
  priority: Priority;
  status: "todo" | "doing" | "done";
  tags: string[];
  goal_id: string | null;
  recurrence: Recurrence | null;
  completed_at: string | null;
  /** Minutes before due time to send a push reminder; null = none. */
  reminder_offset?: number | null;
}

export interface HabitRow {
  id: string;
  name: string;
  short_name: string | null;
  days: number[] | null;
  target_per_week: number | null;
  created_at: string;
}

export interface GoalRow {
  id: string;
  title: string;
  category: string;
  type: "milestone" | "numeric" | "tasks";
  target_value: number | null;
  current_value: number;
  unit: string | null;
  target_date: ISODate | null;
}

// ── View models ───────────────────────────────────────────────────────
export interface TaskView {
  id: string;
  title: string;
  tags: string[];
  priority: Priority;
  done: boolean;
  overdue: boolean;
  dueDate: ISODate | null;
  /** "11:00", "Wed 2 Dec", "Tomorrow", or "" */
  dueLabel: string;
  dueShort: string;
  recurrence: Recurrence | null;
  goalTitle: string | null;
  subtasks: { done: number; total: number } | null;
  status?: "todo" | "doing" | "done";
  goalId?: string | null;
}

export type HabitCell = "done" | "missed" | "future" | "off";

export interface HabitView {
  id: string;
  name: string;
  shortName: string;
  /** e.g. "4× / week" for weekly-target habits */
  frequencyLabel: string | null;
  week: HabitCell[]; // Mon..Sun of current week
  todayIndex: number;
  todayDone: boolean;
  scheduledToday: boolean;
  streakLabel: string;
  bestLabel: string;
  currentStreakDays: number; // 0 for weekly-target habits
}

export interface GoalView {
  id: string;
  title: string;
  pct: number;
  meta: string;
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
  /** Tasks for the day with no time */
  anytime: AgendaItem[];
}

export interface MonthDay {
  iso: ISODate;
  day: number;
  inMonth: boolean;
  isToday: boolean;
  hasEvent: boolean;
  hasTask: boolean;
}

export interface DashboardData {
  name: string;
  greeting: string;
  today: ISODate;
  todayLong: string;
  todayShort: string;
  tomorrowShort: string;
  nowMin: number;

  overdue: TaskView[];
  todayTasks: TaskView[];
  tomorrowTasks: TaskView[];
  openTodayCount: number;

  week: {
    label: string;
    done: number;
    total: number;
    completedPerDay: number[];
    todayIndex: number;
    habitsPct: number;
  };

  habits: HabitView[];
  habitsDoneToday: number;
  habitsScheduledToday: number;
  topStreak: { name: string; days: number } | null;

  goals: GoalView[];

  agenda: DayAgenda;
  tomorrowAgenda: DayAgenda;
  month: { label: string; days: MonthDay[] };
  calendar: { configured: boolean; syncedMinutesAgo: number | null; error: string | null };
}
