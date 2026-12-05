"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { appTimeZone, zoned } from "@/lib/dates";
import { advanceRule, nextDueFrom, sanitizeRule } from "@/lib/recurrence";
import { db, must } from "@/lib/supabase";

const PRIORITIES = ["low", "med", "high"] as const;
const STATUSES = ["todo", "doing", "done"] as const;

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

const REMINDER_OFFSETS = [0, 5, 10, 15, 30, 60, 120, 1440];

const isDate = (v: unknown) => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v: unknown) => typeof v === "string" && /^\d{2}:\d{2}$/.test(v);

function clean(patch: TaskPatch, currentDue?: string | null): Record<string, unknown> {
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
    const anchor = (out.due_date as string | null | undefined) ?? currentDue ?? zoned(new Date(), appTimeZone()).iso;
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

function refresh() {
  revalidatePath("/", "layout");
}

export async function updateTask(id: string, patch: TaskPatch): Promise<void> {
  await requireSession();
  let currentDue: string | null | undefined;
  if (patch.recurrence && patch.due_date === undefined) {
    currentDue = must<{ due_date: string | null }>(await db().from("tasks").select("due_date").eq("id", id).single()).due_date;
  }
  const values = clean(patch, currentDue);
  if (!Object.keys(values).length) return;
  // Status changes to/from "done" go through setTaskDone so recurring tasks spawn correctly.
  must(await db().from("tasks").update(values).eq("id", id));
  refresh();
}

export async function createTask(input: TaskPatch & { title: string; parent_id?: string }): Promise<string> {
  await requireSession();
  const values = clean(input);
  if (input.parent_id) values.parent_id = input.parent_id;
  const row = must<{ id: string }>(await db().from("tasks").insert(values).select("id").single());
  refresh();
  return row.id;
}

type Row = Record<string, unknown> & { id: string; parent_id: string | null };

/** Deletes a task and its subtasks. Returns the rows so the deletion can be undone. */
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

/** Columns a restored task may carry (Undo sends rows back from the browser). */
const TASK_COLUMNS = [
  "id", "parent_id", "title", "notes", "due_date", "due_time", "priority", "status", "tags", "goal_id",
  "recurrence", "sort_order", "completed_at", "created_at", "updated_at", "reminder_offset", "reminded_at",
] as const;

export async function deleteTask(id: string): Promise<Row[]> {
  await requireSession();
  // The id goes into a PostgREST filter string below, so it must be a plain UUID.
  if (!UUID.test(id)) throw new Error("Unknown task.");
  const rows = must<Row[]>(await db().from("tasks").select("*").or(`id.eq.${id},parent_id.eq.${id}`));
  must(await db().from("tasks").delete().eq("id", id));
  refresh();
  return rows;
}

/** Puts back rows returned by deleteTask (parents first). */
export async function restoreTasks(rows: Row[]): Promise<void> {
  await requireSession();
  if (!Array.isArray(rows) || !rows.length || rows.length > 500) return;
  const clean = rows
    .filter((r) => r && typeof r === "object" && UUID.test(String(r.id)))
    .map((r) => {
      const out: Row = { id: String(r.id), parent_id: null };
      for (const c of TASK_COLUMNS) if (c in r) (out as Record<string, unknown>)[c] = r[c];
      return out;
    });
  const ids = new Set(clean.map((r) => r.id));
  const parents = clean.filter((r) => !r.parent_id || !ids.has(r.parent_id));
  const children = clean.filter((r) => r.parent_id && ids.has(r.parent_id));
  if (parents.length) must(await db().from("tasks").insert(parents));
  if (children.length) must(await db().from("tasks").insert(children));
  refresh();
}

const isISO = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const appToday = () => zoned(new Date(), appTimeZone()).iso;

/** Move one task to another day (keeps its time). */
export async function snoozeTask(id: string, to: string): Promise<void> {
  await requireSession();
  if (!isISO(to)) throw new Error("Pick a valid date.");
  must(await db().from("tasks").update({ due_date: to, reminded_at: null }).eq("id", id));
  refresh();
}

export type SkipResult = { ok: true; date: string } | { ok: false; error: string };

/** Skip the current occurrence of a repeating task: it moves to the next date in its series. */
export async function skipOccurrence(id: string): Promise<SkipResult> {
  await requireSession();
  const t = must<{ due_date: string | null; recurrence: string | null }>(
    await db().from("tasks").select("due_date,recurrence").eq("id", id).single(),
  );
  if (!t.recurrence) return { ok: false, error: "This task doesn’t repeat." };
  const today = appToday();
  const anchor = t.due_date ?? today;
  const next = nextDueFrom(t.recurrence, anchor, today);
  const rule = advanceRule(t.recurrence, anchor);
  if (!next || !rule) return { ok: false, error: "That’s the last one in the series. Complete or delete it instead." };
  must(await db().from("tasks").update({ due_date: next, recurrence: rule, reminded_at: null }).eq("id", id));
  refresh();
  return { ok: true, date: next };
}

/** Undo for skip/snooze/move: put due dates (and rules) back. */
export async function restoreDue(items: { id: string; due_date: string | null; recurrence?: string | null }[]): Promise<void> {
  await requireSession();
  for (const it of items.slice(0, 500)) {
    const values: Record<string, unknown> = { due_date: it.due_date && isISO(it.due_date) ? it.due_date : null, reminded_at: null };
    if (it.recurrence !== undefined) values.recurrence = it.recurrence;
    must(await db().from("tasks").update(values).eq("id", it.id));
  }
  refresh();
}

/** Move every open overdue task to today. Returns what moved, for undo. */
export async function moveOverdueToToday(): Promise<{ id: string; due_date: string | null }[]> {
  await requireSession();
  const today = appToday();
  const rows = must<{ id: string; due_date: string | null }[]>(
    await db().from("tasks").select("id,due_date").is("parent_id", null).neq("status", "done").lt("due_date", today),
  );
  if (rows.length) must(await db().from("tasks").update({ due_date: today, reminded_at: null }).in("id", rows.map((r) => r.id)));
  refresh();
  return rows;
}
