"use server";

import { revalidatePath } from "next/cache";
import { queueCalendarPush } from "@/lib/calendar-push";
import { redirect } from "next/navigation";
import { requireSession } from "@/lib/auth";
import { completeGoalIfDone } from "@/lib/goal-complete";
import { must } from "@/lib/supabase";
import { enterAs, udb } from "@/lib/tenant";

const TYPES = ["milestone", "numeric", "tasks"] as const;
const TIMEFRAMES = ["weekly", "monthly", "quarterly", "yearly"] as const;
const STATUSES = ["active", "paused", "completed", "dropped"] as const;

export interface GoalInput {
  title?: string;
  description?: string | null;
  category?: string;
  type?: (typeof TYPES)[number];
  timeframe?: (typeof TIMEFRAMES)[number];
  target_date?: string | null;
  target_value?: number | null;
  current_value?: number;
  unit?: string | null;
}

function clean(input: GoalInput): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  if (input.title !== undefined) {
    const t = input.title.trim().slice(0, 200);
    if (!t) throw new Error("Title can't be empty.");
    out.title = t;
  }
  if (input.description !== undefined) out.description = input.description?.trim().slice(0, 2000) || null;
  if (input.category !== undefined) out.category = input.category.trim().toLowerCase().slice(0, 40) || "personal";
  if (input.type !== undefined && TYPES.includes(input.type)) out.type = input.type;
  if (input.timeframe !== undefined && TIMEFRAMES.includes(input.timeframe)) out.timeframe = input.timeframe;
  if (input.target_date !== undefined) out.target_date = input.target_date && /^\d{4}-\d{2}-\d{2}$/.test(input.target_date) ? input.target_date : null;
  if (input.target_value !== undefined) out.target_value = Number.isFinite(input.target_value) ? input.target_value : null;
  if (input.current_value !== undefined && Number.isFinite(input.current_value)) out.current_value = input.current_value;
  if (input.unit !== undefined) out.unit = input.unit?.trim().slice(0, 20) || null;
  return out;
}

function refresh() {
  revalidatePath("/", "layout");
  queueCalendarPush(); // Google "Yearlong" calendar, after the response
}

export async function createGoal(input: GoalInput & { title: string; milestones?: string[] }): Promise<void> {
  enterAs(await requireSession());
  const goal = must<{ id: string }>(await udb().from("goals").insert(clean(input)).select("id").single());
  const milestones = (input.milestones ?? []).map((m) => m.trim()).filter(Boolean);
  if (milestones.length) {
    must(await udb().from("goal_milestones").insert(milestones.map((title, i) => ({ goal_id: goal.id, title, sort_order: i + 1 }))));
  }
  refresh();
  redirect(`/goals/${goal.id}`);
}

export async function updateGoal(id: string, input: GoalInput): Promise<void> {
  enterAs(await requireSession());
  const values = clean(input);
  if (Object.keys(values).length) must(await udb().from("goals").update(values).eq("id", id));
  refresh();
}

export async function setGoalStatus(id: string, status: (typeof STATUSES)[number]): Promise<void> {
  enterAs(await requireSession());
  if (!STATUSES.includes(status)) return;
  must(await udb().from("goals").update({ status }).eq("id", id));
  refresh();
}

export async function saveReflection(id: string, reflection: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("goals").update({ reflection: reflection.slice(0, 5000) || null }).eq("id", id));
  refresh();
}

export async function deleteGoal(id: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("goals").delete().eq("id", id));
  refresh();
  redirect("/goals");
}

export async function addMilestone(goalId: string, title: string): Promise<void> {
  enterAs(await requireSession());
  const t = title.trim().slice(0, 200);
  if (!t) return;
  const last = must<{ sort_order: number }[]>(
    await udb().from("goal_milestones").select("sort_order").eq("goal_id", goalId).order("sort_order", { ascending: false }).limit(1),
  );
  must(await udb().from("goal_milestones").insert({ goal_id: goalId, title: t, sort_order: (last[0]?.sort_order ?? 0) + 1 }));
  refresh();
}

export async function setMilestoneDone(id: string, done: boolean): Promise<void> {
  enterAs(await requireSession());
  const [row] = must<{ goal_id: string }[]>(await udb().from("goal_milestones").update({ done, done_at: done ? new Date().toISOString() : null }).eq("id", id).select("goal_id"));
  if (done && row) await completeGoalIfDone(row.goal_id);
  refresh();
}

export async function deleteMilestone(id: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("goal_milestones").delete().eq("id", id));
  refresh();
}

export async function linkTask(goalId: string, taskId: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("tasks").update({ goal_id: goalId }).eq("id", taskId));
  refresh();
}

export async function unlinkTask(taskId: string): Promise<void> {
  enterAs(await requireSession());
  must(await udb().from("tasks").update({ goal_id: null }).eq("id", taskId));
  refresh();
}
