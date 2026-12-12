"use server";

import { revalidatePath } from "next/cache";
import { queueCalendarPush } from "@/lib/calendar-push";
import { requireSession } from "@/lib/auth";
import { advanceRule, nextDueFrom } from "@/lib/recurrence";
import { must } from "@/lib/supabase";
import { enterAs, udb } from "@/lib/tenant";
import {
  appToday, createTaskRow, deleteTaskRow, isDate, moveOverdueRows, updateTaskRow, UUID, type TaskPatch,
} from "@/lib/task-ops";

export type { TaskPatch };

function refresh() {
  revalidatePath("/", "layout");
  queueCalendarPush(); // Google "Yearlong" calendar, after the response
}

export async function updateTask(id: string, patch: TaskPatch): Promise<void> {
  enterAs(await requireSession());
  // Status changes to/from "done" go through setTaskDone so recurring tasks spawn correctly.
  await updateTaskRow(id, patch);
  refresh();
}

export async function createTask(input: TaskPatch & { title: string; parent_id?: string }): Promise<string> {
  enterAs(await requireSession());
  const id = await createTaskRow(input);
  refresh();
  return id;
}

type Row = Record<string, unknown> & { id: string; parent_id: string | null };

/** Columns a restored task may carry (Undo sends rows back from the browser). */
const TASK_COLUMNS = [
  "id", "parent_id", "title", "notes", "due_date", "due_time", "priority", "status", "tags", "goal_id",
  "recurrence", "sort_order", "completed_at", "created_at", "updated_at", "reminder_offset", "reminded_at",
] as const;

/** Deletes a task and its subtasks. Returns the rows so the deletion can be undone. */
export async function deleteTask(id: string): Promise<Row[]> {
  enterAs(await requireSession());
  const rows = await deleteTaskRow(id);
  refresh();
  return rows;
}

/** Puts back rows returned by deleteTask (parents first). */
export async function restoreTasks(rows: Row[]): Promise<void> {
  enterAs(await requireSession());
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
  if (parents.length) must(await udb().from("tasks").insert(parents));
  if (children.length) must(await udb().from("tasks").insert(children));
  refresh();
}

/** Move one task to another day (keeps its time). */
export async function snoozeTask(id: string, to: string): Promise<void> {
  enterAs(await requireSession());
  if (!isDate(to)) throw new Error("Pick a valid date.");
  must(await udb().from("tasks").update({ due_date: to, reminded_at: null }).eq("id", id));
  refresh();
}

export type SkipResult = { ok: true; date: string } | { ok: false; error: string };

/** Skip the current occurrence of a repeating task: it moves to the next date in its series. */
export async function skipOccurrence(id: string): Promise<SkipResult> {
  enterAs(await requireSession());
  const t = must<{ due_date: string | null; recurrence: string | null }>(
    await udb().from("tasks").select("due_date,recurrence").eq("id", id).single(),
  );
  if (!t.recurrence) return { ok: false, error: "This task doesn’t repeat." };
  const today = appToday();
  const anchor = t.due_date ?? today;
  const next = nextDueFrom(t.recurrence, anchor, today);
  const rule = advanceRule(t.recurrence, anchor);
  if (!next || !rule) return { ok: false, error: "That’s the last one in the series. Complete or delete it instead." };
  must(await udb().from("tasks").update({ due_date: next, recurrence: rule, reminded_at: null }).eq("id", id));
  refresh();
  return { ok: true, date: next };
}

/** Undo for skip/snooze/move: put due dates (and rules) back. */
export async function restoreDue(items: { id: string; due_date: string | null; recurrence?: string | null }[]): Promise<void> {
  enterAs(await requireSession());
  for (const it of items.slice(0, 500)) {
    const values: Record<string, unknown> = { due_date: it.due_date && isDate(it.due_date) ? it.due_date : null, reminded_at: null };
    if (it.recurrence !== undefined) values.recurrence = it.recurrence;
    must(await udb().from("tasks").update(values).eq("id", it.id));
  }
  refresh();
}

/** Move every open overdue task to today. Returns what moved, for undo. */
export async function moveOverdueToToday(): Promise<{ id: string; due_date: string | null }[]> {
  enterAs(await requireSession());
  const rows = await moveOverdueRows();
  refresh();
  return rows;
}
