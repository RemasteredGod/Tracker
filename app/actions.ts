"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { appTimeZone, parseFmt, zoned } from "@/lib/dates";
import { SESSION_COOKIE } from "@/lib/session";
import { db, must } from "@/lib/supabase";
import { quickAddRow, setTaskDoneRow, type QuickAddWhen } from "@/lib/task-ops";

const today = () => zoned(new Date(), appTimeZone()).iso;

/** Mark a task done or not done. Completing a recurring task creates its next instance. */
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  await requireSession();
  await setTaskDoneRow(id, done);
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
export type { QuickAddWhen };

export async function quickAddTask(text: string, when: QuickAddWhen = {}): Promise<QuickAddResult> {
  await requireSession();
  const store = await cookies();
  const fmt = parseFmt(store.get("datefmt")?.value, store.get("clock")?.value);
  const res = await quickAddRow(text, fmt.order, fmt, when);
  if (res.ok) revalidatePath("/", "layout");
  return res.ok ? { ok: true, title: res.title, when: res.when } : res;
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
