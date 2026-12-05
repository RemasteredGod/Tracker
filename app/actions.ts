"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { appTimeZone, formatShortDate, formatTimeOfDay, parseFmt, zoned } from "@/lib/dates";
import { parseQuickAdd } from "@/lib/quickadd";
import { SESSION_COOKIE } from "@/lib/session";
import { db, must } from "@/lib/supabase";
import { advanceRule, describeRule, nextDueFrom, sanitizeRule } from "@/lib/recurrence";
import type { Recurrence } from "@/lib/types";

const today = () => zoned(new Date(), appTimeZone()).iso;


/** Mark a task done or not done. Completing a recurring task creates its next instance. */
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  await requireSession();
  const sb = db();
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

  if (done) {
    let spawned: string | null = task.spawned_next_id;
    if (task.recurrence && !spawned) {
      // Advance past today so an overdue daily task doesn't spawn another overdue one.
      const anchor = task.due_date ?? today();
      const due = nextDueFrom(task.recurrence, anchor, today());
      const rule = advanceRule(task.recurrence, anchor);
      if (due && rule) {
        const next = must<{ id: string }>(
          await sb.from("tasks").insert({
            title: task.title, notes: task.notes, due_date: due, due_time: task.due_time, priority: task.priority,
            tags: task.tags, goal_id: task.goal_id, recurrence: rule, sort_order: task.sort_order, reminder_offset: task.reminder_offset,
          }).select("id").single(),
        );
        spawned = next.id;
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
  revalidatePath("/", "layout");
}

/** Check or uncheck a habit for today (app timezone). */
export async function setHabitToday(habitId: string, done: boolean): Promise<void> {
  await requireSession();
  const sb = db();
  const date = today();
  if (done) {
    must(await sb.from("habit_logs").upsert({ habit_id: habitId, date }, { onConflict: "habit_id,date", ignoreDuplicates: true }));
  } else {
    must(await sb.from("habit_logs").delete().eq("habit_id", habitId).eq("date", date));
  }
  revalidatePath("/", "layout");
}

export type QuickAddResult = { ok: true; title: string; when: string } | { ok: false; error: string };

/** What the composer picked. Fields left undefined fall back to what was parsed from the text. */
export interface QuickAddWhen {
  due_date?: string | null;
  due_time?: string | null;
  recurrence?: string | null;
}

const isDate = (v: unknown): v is string => typeof v === "string" && /^\d{4}-\d{2}-\d{2}$/.test(v);
const isTime = (v: unknown): v is string => typeof v === "string" && /^([01]\d|2[0-3]):[0-5]\d$/.test(v);

export async function quickAddTask(text: string, when: QuickAddWhen = {}): Promise<QuickAddResult> {
  await requireSession();
  const store = await cookies();
  const fmt = parseFmt(store.get("datefmt")?.value, store.get("clock")?.value);
  const parsed = parseQuickAdd(text.slice(0, 500), today(), fmt.order);
  if (!parsed.title) return { ok: false, error: "Add a title for the task." };

  let due_date = when.due_date === undefined ? parsed.due_date : isDate(when.due_date) ? when.due_date : null;
  const due_time = when.due_time === undefined ? parsed.due_time : isTime(when.due_time) ? when.due_time : null;
  if (due_time && !due_date) due_date = today();
  const rawRule = when.recurrence === undefined ? parsed.recurrence : when.recurrence;
  if (rawRule && !due_date) due_date = today();
  const recurrence = rawRule ? sanitizeRule(rawRule, due_date ?? today()) : null;

  must(
    await db().from("tasks").insert({
      title: parsed.title,
      due_date,
      due_time,
      priority: parsed.priority,
      tags: parsed.tags,
      recurrence,
      // Timed tasks remind at the due time by default (needs notifications turned on).
      reminder_offset: due_time ? 0 : null,
    }),
  );
  revalidatePath("/", "layout");

  const parts = [due_date && formatShortDate(due_date, fmt), due_time && formatTimeOfDay(due_time, fmt), recurrence && describeRule(recurrence, due_date, fmt)].filter(Boolean);
  return { ok: true, title: parsed.title, when: parts.join(" · ") || "no due date" };
}

export async function logout(): Promise<void> {
  (await cookies()).delete(SESSION_COOKIE);
  redirect("/login");
}

export async function setLayoutMode(mode: "auto" | "vertical" | "horizontal"): Promise<void> {
  await requireSession();
  const store = await cookies();
  if (mode === "auto") store.delete("layout");
  else store.set("layout", mode, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
