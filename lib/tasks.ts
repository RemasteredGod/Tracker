import "server-only";
import { diffDays, formatDayMonth, formatShortDate, formatTimeOfDay, parseTime, WEEKDAYS_SHORT, weekdayIndex, type ISODate } from "./dates";
import { must } from "./supabase";
import { udb } from "./tenant";
import type { TaskRow, TaskView } from "./types";

export const TASK_COLS =
  "id,parent_id,title,notes,due_date,due_time,priority,status,tags,goal_id,recurrence,completed_at,created_at,updated_at,reminder_offset";

const PRIORITY_RANK = { high: 0, med: 1, low: 2 } as const;

/** Human label for a due date relative to today. */
export function dueLabels(t: Pick<TaskRow, "due_date" | "due_time" | "status">, today: ISODate): { label: string; short: string; overdue: boolean } {
  const time = parseTime(t.due_time) !== null ? formatTimeOfDay(t.due_time!) : "";
  if (!t.due_date) return { label: "", short: "", overdue: false };
  const overdue = t.due_date < today && t.status !== "done";
  const days = diffDays(today, t.due_date);
  if (t.due_date === today) return { label: time || "Today", short: time || "Today", overdue };
  if (days === 1) return { label: time ? `Tmrw ${time}` : "Tomorrow", short: time || "Tmrw", overdue };
  if (days > 1 && days < 7) {
    const wd = WEEKDAYS_SHORT[weekdayIndex(t.due_date)];
    return { label: time ? `${wd} ${time}` : wd, short: wd, overdue };
  }
  const label = days < 0 ? formatShortDate(t.due_date) : formatShortDate(t.due_date);
  return { label, short: overdue ? WEEKDAYS_SHORT[weekdayIndex(t.due_date)] : formatDayMonth(t.due_date), overdue };
}

export function toTaskView(
  t: TaskRow,
  today: ISODate,
  extras: { goalTitle?: Map<string, string>; subtasks?: Map<string, { done: number; total: number }> } = {},
): TaskView {
  const d = dueLabels(t, today);
  return {
    id: t.id,
    title: t.title,
    tags: t.tags ?? [],
    priority: t.priority,
    done: t.status === "done",
    overdue: d.overdue,
    dueDate: t.due_date,
    dueLabel: d.label,
    dueShort: d.short,
    recurrence: t.recurrence,
    goalTitle: t.goal_id ? extras.goalTitle?.get(t.goal_id) ?? null : null,
    goalId: t.goal_id,
    subtasks: extras.subtasks?.get(t.id) ?? null,
    status: t.status,
  };
}

export function compareTasks(a: TaskRow, b: TaskRow): number {
  if ((a.status === "done") !== (b.status === "done")) return a.status === "done" ? 1 : -1;
  const ad = a.due_date ?? "9999-99-99";
  const bd = b.due_date ?? "9999-99-99";
  if (ad !== bd) return ad < bd ? -1 : 1;
  const at = parseTime(a.due_time);
  const bt = parseTime(b.due_time);
  if (at !== bt) return at === null ? 1 : bt === null ? -1 : at - bt;
  return PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority];
}

export async function subtaskCounts(parentIds: string[]): Promise<Map<string, { done: number; total: number }>> {
  const map = new Map<string, { done: number; total: number }>();
  if (!parentIds.length) return map;
  const rows = must<{ parent_id: string; status: string }[]>(
    await udb().from("tasks").select("parent_id,status").in("parent_id", parentIds),
  );
  for (const r of rows) {
    const c = map.get(r.parent_id) ?? { done: 0, total: 0 };
    c.total++;
    if (r.status === "done") c.done++;
    map.set(r.parent_id, c);
  }
  return map;
}

export async function goalTitles(): Promise<{ id: string; title: string; status: string }[]> {
  return must(await udb().from("goals").select("id,title,status").order("created_at"));
}

