import "server-only";
import { appTimeZone, formatShortDate, formatTimeOfDay, zoned, type DateOrder, type Fmt } from "./dates";
import { parseQuickAdd } from "./quickadd";
import { advanceRule, describeRule, nextDueFrom, sanitizeRule } from "./recurrence";
import { must } from "./supabase";
import { udb } from "./tenant";
import { completeGoalIfDone } from "./goal-complete";
import type { Recurrence } from "./types";

/*
 * Task changes shared by the app's server actions and the MCP tools.
 * Nothing here checks the session: callers do (requireSession for the app,
 * an OAuth access token for MCP).
 */

export const PRIORITIES = ["low", "med", "high"] as const;
export const STATUSES = ["todo", "doing", "done"] as const;
export const REMINDER_OFFSETS = [0, 5, 10, 15, 30, 60, 120, 1440];
export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

export interface TaskPatch {
  title?: string;
  notes?: string | null;
  due_date?: string | null;
  due_time?: string | null;
  priority?: (typeof PRIORITIES)[number];
  status?: (typeof STATUSES)[number];
  /** Repeat rule string, see lib/recurrence.ts. */
  recurrence?: string | null;
  goal_id?: string | null;
  tags?: string[];
  /** Minutes before the due time to notify; null = no reminder. */
  reminder_offset?: number | null;
}

/** A real calendar date: "2026-02-31" has the right shape but is rejected. */
export const isDate = (v: unknown): v is string =>
  typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v) && new Date(`${v}T00:00:00Z`).toISOString().slice(0, 10) === v;
/**
 * Stricter than a bare /^\d{2}:\d{2}$/: that accepted "99:99", which Postgres
 * rejected with an error the UI showed as "Something went wrong". An invalid
 * time is now cleared to null, the same way an invalid date already was.
 */
export const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);
export const appToday = () => zoned(new Date(), appTimeZone()).iso;

/** Validates a patch and turns it into column values. */
export function cleanTaskPatch(patch: TaskPatch, currentDue?: string | null): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (patch.title !== undefined) {
    const t = patch.title.trim().slice(0, 300);
    if (!t) throw new Error("Title can't be empty.");
    out.title = t;
  }
  if (patch.notes !== undefined) out.notes = patch.notes?.slice(0, 10_000) || null;
  if (patch.due_date !== undefined) out.due_date = patch.due_date && isDate(patch.due_date) ? patch.due_date : null;
  if (patch.due_time !== undefined) out.due_time = patch.due_time && isTime(patch.due_time) ? patch.due_time : null;
  if (patch.priority !== undefined && PRIORITIES.includes(patch.priority)) out.priority = patch.priority;
  if (patch.status !== undefined && STATUSES.includes(patch.status)) {
    out.status = patch.status;
    out.completed_at = patch.status === "done" ? new Date().toISOString() : null;
  }
  if (patch.recurrence !== undefined) {
    const anchor = (out.due_date as string | null | undefined) ?? currentDue ?? appToday();
    out.recurrence = sanitizeRule(patch.recurrence, anchor);
    // A repeating task needs a date: start it on the anchor day.
    if (out.recurrence && !out.due_date && !currentDue) out.due_date = anchor;
  }
  if (patch.goal_id !== undefined) out.goal_id = patch.goal_id || null;
  if (patch.reminder_offset !== undefined) {
    out.reminder_offset = patch.reminder_offset !== null && REMINDER_OFFSETS.includes(patch.reminder_offset) ? patch.reminder_offset : null;
  }
  // Changing when it's due (or the reminder) re-arms the reminder.
  if (patch.due_date !== undefined || patch.due_time !== undefined || patch.reminder_offset !== undefined) out.reminded_at = null;
  if (patch.tags !== undefined) {
    out.tags = [...new Set(patch.tags.map((t) => t.trim().replace(/^#/, "").toLowerCase()).filter(Boolean))].slice(0, 20);
  }
  return out;
}

export async function updateTaskRow(id: string, patch: TaskPatch): Promise<void> {
  let currentDue: string | null | undefined;
  if (patch.recurrence && patch.due_date === undefined) {
    currentDue = must<{ due_date: string | null }>(await udb().from("tasks").select("due_date").eq("id", id).single()).due_date;
  }
  const values = cleanTaskPatch(patch, currentDue);
  if (!Object.keys(values).length) return;
  must(await udb().from("tasks").update(values).eq("id", id));
}

export async function createTaskRow(input: TaskPatch & { title: string; parent_id?: string }): Promise<string> {
  const values = cleanTaskPatch(input);
  if (input.parent_id) values.parent_id = input.parent_id;
  // A task with a time and no date can never fire a reminder (the cron job
  // needs both) and shows on no calendar day, so it would be a silent dead
  // end. Quick add already does this; this makes createTask match. Every UI
  // caller passes a date, so in practice it only affects MCP's add_task.
  if (values.due_time && !values.due_date) values.due_date = appToday();
  return must<{ id: string }>(await udb().from("tasks").insert(values).select("id").single()).id;
}

/** Mark a task done or not done. Completing a recurring task creates its next instance. */
export async function setTaskDoneRow(id: string, done: boolean): Promise<{ spawnedDue: string | null }> {
  const sb = udb();
  const today = appToday();
  const task = must<{
    id: string; title: string; notes: string | null; due_date: string | null; due_time: string | null;
    priority: string; tags: string[]; goal_id: string | null; recurrence: Recurrence | null; reminder_offset: number | null;
    spawned_next_id: string | null; sort_order: number;
  }>(
    await sb.from("tasks")
      .select("id,title,notes,due_date,due_time,priority,tags,goal_id,recurrence,spawned_next_id,sort_order,reminder_offset")
      .eq("id", id)
      .single(),
  );

  let spawnedDue: string | null = null;
  if (done) {
    let spawned: string | null = task.spawned_next_id;
    if (task.recurrence && !spawned) {
      // Advance past today so an overdue daily task doesn't spawn another overdue one.
      const anchor = task.due_date ?? today;
      const due = nextDueFrom(task.recurrence, anchor, today);
      const rule = advanceRule(task.recurrence, anchor);
      if (due && rule) {
        const next = must<{ id: string }>(
          await sb.from("tasks").insert({
            title: task.title, notes: task.notes, due_date: due, due_time: task.due_time, priority: task.priority,
            tags: task.tags, goal_id: task.goal_id, recurrence: rule, sort_order: task.sort_order, reminder_offset: task.reminder_offset,
          }).select("id").single(),
        );
        spawned = next.id;
        spawnedDue = due;
      }
    }
    must(await sb.from("tasks").update({ status: "done", completed_at: new Date().toISOString(), spawned_next_id: spawned }).eq("id", id));
  } else {
    // Undo: remove the spawned next instance if it hasn't been touched yet.
    if (task.spawned_next_id) {
      must(await sb.from("tasks").delete().eq("id", task.spawned_next_id).eq("status", "todo"));
    }
    must(await sb.from("tasks").update({ status: "todo", completed_at: null, spawned_next_id: null }).eq("id", id));
  }
  if (done && task.goal_id) await completeGoalIfDone(task.goal_id);
  return { spawnedDue };
}

type Row = Record<string, unknown> & { id: string; parent_id: string | null };

/** Deletes a task and its subtasks. Returns the deleted rows (for undo). */
export async function deleteTaskRow(id: string): Promise<Row[]> {
  // The id goes into a PostgREST filter string below, so it must be a plain UUID.
  if (!UUID.test(id)) throw new Error("Unknown task.");
  const rows = must<Row[]>(await udb().from("tasks").select("*").or(`id.eq.${id},parent_id.eq.${id}`));
  must(await udb().from("tasks").delete().eq("id", id));
  return rows;
}

/** Move every open overdue task to today. Returns what moved. */
export async function moveOverdueRows(): Promise<{ id: string; due_date: string | null }[]> {
  const today = appToday();
  const rows = must<{ id: string; due_date: string | null }[]>(
    await udb().from("tasks").select("id,due_date").is("parent_id", null).neq("status", "done").lt("due_date", today),
  );
  if (rows.length) must(await udb().from("tasks").update({ due_date: today, reminded_at: null }).in("id", rows.map((r) => r.id)));
  return rows;
}

export interface QuickAddWhen {
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: string | null;
}

export type QuickAddResult = { ok: true; id: string; title: string; when: string } | { ok: false; error: string };

/** Creates a task from quick-add text like "Gym tomorrow 7am #health !high every week". */
export async function quickAddRow(text: string, order: DateOrder, fmt: Fmt, when: QuickAddWhen = {}): Promise<QuickAddResult> {
  const today = appToday();
  const parsed = parseQuickAdd(text.slice(0, 500), today, order);
  if (!parsed.title) return { ok: false, error: "Add a title for the task." };

  let due_date = when.due_date === undefined ? parsed.due_date : isDate(when.due_date) ? when.due_date : null;
  const due_time = when.due_time === undefined ? parsed.due_time : isTime(when.due_time) ? when.due_time : null;
  if (due_time && !due_date) due_date = today;
  const rawRule = when.recurrence === undefined ? parsed.recurrence : when.recurrence;
  if (rawRule && !due_date) due_date = today;
  const recurrence = rawRule ? sanitizeRule(rawRule, due_date ?? today) : null;

  const row = must<{ id: string }>(
    await udb().from("tasks").insert({
      title: parsed.title,
      due_date,
      due_time,
      priority: parsed.priority,
      tags: parsed.tags,
      recurrence,
      // Timed tasks remind at the due time by default (needs notifications turned on).
      reminder_offset: due_time ? 0 : null,
    }).select("id").single(),
  );

  const parts = [due_date && formatShortDate(due_date, fmt), due_time && formatTimeOfDay(due_time, fmt), recurrence && describeRule(recurrence, due_date, fmt)].filter(Boolean);
  return { ok: true, id: row.id, title: parsed.title, when: parts.join(" · ") || "no due date" };
}
