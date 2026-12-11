"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { appTimeZone, parseFmt, zoned } from "@/lib/dates";
import { ACCOUNT_COOKIE_NAME, SESSION_COOKIE } from "@/lib/session";
import { db, must } from "@/lib/supabase";
import { enterAs, udb, validTimeZone } from "@/lib/tenant";
import { quickAddRow, setTaskDoneRow, type QuickAddWhen } from "@/lib/task-ops";

const today = () => zoned(new Date(), appTimeZone()).iso;

/** Mark a task done or not done. Completing a recurring task creates its next instance. */
export async function setTaskDone(id: string, done: boolean): Promise<void> {
  enterAs(await requireSession());
  await setTaskDoneRow(id, done);
  revalidatePath("/", "layout");
}

/** Check or uncheck a habit for today (app timezone). */
export async function setHabitToday(habitId: string, done: boolean): Promise<void> {
  enterAs(await requireSession());
  const sb = udb();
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
  enterAs(await requireSession());
  const store = await cookies();
  const fmt = parseFmt(store.get("datefmt")?.value, store.get("clock")?.value);
  const res = await quickAddRow(text, fmt.order, fmt, when);
  if (res.ok) revalidatePath("/", "layout");
  return res.ok ? { ok: true, title: res.title, when: res.when } : res;
}

/** Signs this device out: the owner back to /login, a customer back to /signin. */
export async function logout(): Promise<void> {
  const store = await cookies();
  const wasOwner = Boolean(store.get(SESSION_COOKIE)?.value);
  store.delete(SESSION_COOKIE);
  store.delete(ACCOUNT_COOKIE_NAME);
  redirect(wasOwner ? "/login" : "/signin");
}

/** A customer's own time zone (Settings). The owner's comes from APP_TIMEZONE. */
export async function setTimeZone(tz: string): Promise<void> {
  const user = await requireSession();
  enterAs(user);
  if (user.isOwner || !validTimeZone(tz)) return;
  must(await db().from("accounts").update({ timezone: tz }).eq("id", user.userId).eq("is_owner", false));
  revalidatePath("/", "layout");
}

export async function setLayoutMode(mode: "auto" | "vertical" | "horizontal"): Promise<void> {
  enterAs(await requireSession());
  const store = await cookies();
  if (mode === "auto") store.delete("layout");
  else store.set("layout", mode, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}
