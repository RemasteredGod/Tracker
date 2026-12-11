"use server";

import { revalidatePath } from "next/cache";
import { requireSession } from "@/lib/auth";
import { appTimeZone, zoned } from "@/lib/dates";
import { must } from "@/lib/supabase";
import { enterAs, udb } from "@/lib/tenant";

export interface HabitInput {
  name: string;
  short_name?: string | null;
  /** 0=Mon … 6=Sun; null/empty = every day */
  days?: number[] | null;
  target_per_week?: number | null;
}

function clean(input: HabitInput): Record<string, unknown> {
  const name = input.name.trim().slice(0, 80);
  if (!name) throw new Error("Name can't be empty.");
  const target = input.target_per_week ? Math.min(7, Math.max(1, Math.round(input.target_per_week))) : null;
  const days = target ? null : [...new Set((input.days ?? []).filter((d) => d >= 0 && d <= 6))].sort();
  return {
    name,
    short_name: input.short_name?.trim().slice(0, 20) || null,
    target_per_week: target,
    days: days && days.length && days.length < 7 ? days : null,
  };
}

function refresh() {
  revalidatePath("/", "layout");
}

export async function createHabit(input: HabitInput): Promise<void> {
  enterAs(await requireSession());
  const last = must<{ sort_order: number }[]>(await udb().from("habits").select("sort_order").order("sort_order", { ascending: false }).limit(1));
  must(await udb().from("habits").insert({ ...clean(input), sort_order: (last[0]?.sort_order ?? 0) + 1 }));
  refresh();
}

export async function updateHabit(id: string, input: HabitInput): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("habits").update(clean(input)).eq("id", id));
  refresh();
}

export async function archiveHabit(id: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("habits").update({ archived: true }).eq("id", id));
  refresh();
}

export async function deleteHabit(id: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("habits").delete().eq("id", id));
  refresh();
}

/** Check or uncheck a habit on a given day (today or earlier). */
export async function setHabitLog(habitId: string, date: string, done: boolean): Promise<void> {
  enterAs(await requireSession());
  const today = zoned(new Date(), appTimeZone()).iso;
  if (!/^\d{4}-\d{2}-\d{2}$/.test(date) || date > today) throw new Error("Can't log a future day.");
  if (done) {
    must(await udb().from("habit_logs").upsert({ habit_id: habitId, date }, { onConflict: "habit_id,date", ignoreDuplicates: true }));
  } else {
    must(await udb().from("habit_logs").delete().eq("habit_id", habitId).eq("date", date));
  }
  refresh();
}

// ── Numeric trackers ────────────────────────────────────────────────
export async function createMetric(name: string, unit: string): Promise<void> {
  enterAs(await requireSession());
  const n = name.trim().slice(0, 40);
  if (!n) return;
  must(await udb().from("metrics").insert({ name: n, unit: unit.trim().slice(0, 12) || null }));
  refresh();
}

export async function deleteMetric(id: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("metrics").delete().eq("id", id));
  refresh();
}

export async function logMetric(metricId: string, value: number | null): Promise<void> {
  enterAs(await requireSession());
  const date = zoned(new Date(), appTimeZone()).iso;
  if (value === null || !Number.isFinite(value)) {
    must(await udb().from("metric_logs").delete().eq("metric_id", metricId).eq("date", date));
  } else {
    must(await udb().from("metric_logs").upsert({ metric_id: metricId, date, value }, { onConflict: "metric_id,date" }));
  }
  refresh();
}
