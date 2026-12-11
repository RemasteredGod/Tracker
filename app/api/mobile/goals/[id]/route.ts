import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { cleanGoal } from "@/lib/mobile-api-clean";
import { completeGoalIfDone } from "@/lib/goal-complete";
import { loadGoal } from "@/lib/goals-data";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";
import { UUID } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const COLS = "id,title,description,category,type,timeframe,status,target_date,target_value,current_value,unit,started_at,completed_at,reflection,created_at";

/** Goal row plus milestones, linked tasks and the update log (for the detail screen and edit form). */
export async function GET(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const row = must<Record<string, unknown>>(await udb().from("goals").select(COLS).eq("id", id).single());
  const sb = udb();
  const [milestones, tasks, updates] = await Promise.all([
    sb.from("goal_milestones").select("id,title,done,sort_order").eq("goal_id", id).order("sort_order").order("created_at").then(must<unknown[]>),
    sb.from("tasks").select("id,title,due_date,due_time,status,priority").eq("goal_id", id).is("parent_id", null).order("due_date", { nullsFirst: false }).limit(100).then(must<unknown[]>),
    sb.from("goal_updates").select("id,value,delta,note,created_at").eq("goal_id", id).order("created_at", { ascending: false }).limit(50).then(must<unknown[]>),
  ]);
  // Same progress numbers as the goals list and the web detail page.
  const full = await loadGoal(id);
  const view = full
    ? { pct: full.pct, progress: full.progress, targetLabel: full.targetLabel, daysLeft: full.daysLeft, today: full.today, created: full.created }
    : null;
  return NextResponse.json({ goal: row, milestones, tasks, updates, view });
}

/** Edit any of title, reflection, started_at, note (logged with a number change), category, timeframe, status, target_date, target_value, current_value, unit. */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const b = await readJson(req);
  if (!b) return bad();
  const v = cleanGoal(b, false);
  if (typeof v === "string") return bad(v);
  if (!Object.keys(v).length) return bad("Nothing to update.");
  const note = typeof b.note === "string" ? b.note.trim().slice(0, 500) || null : null;
  const sb = udb();
  let prev: number | null = null;
  if (typeof v.current_value === "number" || v.status) {
    const cur = must<{ current_value: number; status: string; target_value: number | null }>(await sb.from("goals").select("current_value,status,target_value").eq("id", id).single());
    if (typeof v.current_value === "number") prev = Number(cur.current_value);
    // Stamp completion only when the status flips, so re-sending "completed" keeps the real time. Re-opening clears it.
    if (v.status === "completed") { if (cur.status !== "completed") v.completed_at = new Date().toISOString(); }
    else if (v.status) v.completed_at = null;
    // Lowering the value of a completed number goal below its target re-opens it (unless a status was sent).
    else if (cur.status === "completed" && typeof v.current_value === "number" && cur.target_value && v.current_value < Number(cur.target_value)) {
      v.status = "active";
      v.completed_at = null;
    }
  }
  must(await sb.from("goals").update(v).eq("id", id));
  if (prev !== null && v.current_value !== prev) {
    must(await sb.from("goal_updates").insert({ goal_id: id, value: v.current_value, delta: (v.current_value as number) - prev, note }));
  }
  // Reaching the target (number), the last milestone or the last linked task completes an active goal.
  const completed = await completeGoalIfDone(id);
  return NextResponse.json({ ok: true, completed });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  must(await udb().from("goals").delete().eq("id", id));
  return NextResponse.json({ ok: true });
}
