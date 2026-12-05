"use server";

import { cookies } from "next/headers";
import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { clearCalendarCache } from "@/lib/calendar";
import { appTimeZone, startOfWeek, zoned } from "@/lib/dates";
import { db, must } from "@/lib/supabase";

export async function saveJournal(entry: { went_well: string; improve: string; notes: string }): Promise<void> {
  await requireSession();
  const date = zoned(new Date(), appTimeZone()).iso;
  const values = {
    date,
    went_well: entry.went_well.trim().slice(0, 2000) || null,
    improve: entry.improve.trim().slice(0, 2000) || null,
    notes: entry.notes.trim().slice(0, 5000) || null,
  };
  if (!values.went_well && !values.improve && !values.notes) {
    must(await db().from("journal_entries").delete().eq("date", date));
  } else {
    must(await db().from("journal_entries").upsert(values, { onConflict: "date" }));
  }
  revalidatePath("/growth");
}

export async function saveWeeklyReview(reflection: string, summary: Record<string, unknown>): Promise<void> {
  await requireSession();
  const week_start = startOfWeek(zoned(new Date(), appTimeZone()).iso);
  must(
    await db().from("weekly_reviews").upsert(
      { week_start, reflection: reflection.trim().slice(0, 10_000) || null, summary_json: summary },
      { onConflict: "week_start" },
    ),
  );
  revalidatePath("/growth");
}

export async function setTheme(theme: "dark" | "light" | "system"): Promise<void> {
  await requireSession();
  const store = await cookies();
  if (theme === "dark") store.delete("theme");
  else store.set("theme", theme, { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" });
  revalidatePath("/", "layout");
}

export async function refreshCalendar(): Promise<void> {
  await requireSession();
  clearCalendarCache();
  revalidatePath("/", "layout");
}

/** Remove a tag from every task that has it. */
export async function removeTag(tag: string): Promise<void> {
  await requireSession();
  const rows = must<{ id: string; tags: string[] }[]>(await db().from("tasks").select("id,tags").contains("tags", [tag]));
  for (const r of rows) {
    must(await db().from("tasks").update({ tags: r.tags.filter((t) => t !== tag) }).eq("id", r.id));
  }
  revalidatePath("/", "layout");
}

/** Date order and clock, saved on this device. */
export async function setFormat(order: "dmy" | "mdy", clock: "24" | "12"): Promise<void> {
  await requireSession();
  const store = await cookies();
  const opts = { path: "/", maxAge: 60 * 60 * 24 * 365, sameSite: "lax" as const };
  store.set("datefmt", order === "mdy" ? "mdy" : "dmy", opts);
  store.set("clock", clock === "12" ? "12" : "24", opts);
  revalidatePath("/", "layout");
}
