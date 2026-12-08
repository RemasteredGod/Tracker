import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { completeGoalIfDone } from "@/lib/goal-complete";
import { db, must } from "@/lib/supabase";
import { UUID } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string; mid: string }> };

/** Edit. Body: any of { title, done }. */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const { id, mid } = await ctx.params;
  if (!UUID.test(id) || !UUID.test(mid)) return bad("Bad id.");
  const b = await readJson(req);
  if (!b) return bad();
  const v: Record<string, unknown> = {};
  if (typeof b.title === "string") {
    const t = b.title.trim().slice(0, 200);
    if (!t) return bad("Title can't be empty.");
    v.title = t;
  }
  // done_at feeds the goal progress chart and Growth, same as the web action.
  if (typeof b.done === "boolean") { v.done = b.done; v.done_at = b.done ? new Date().toISOString() : null; }
  if (!Object.keys(v).length) return bad("Nothing to update.");
  must(await db().from("goal_milestones").update(v).eq("id", mid).eq("goal_id", id));
  if (v.done === true) await completeGoalIfDone(id);
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const { id, mid } = await ctx.params;
  if (!UUID.test(id) || !UUID.test(mid)) return bad("Bad id.");
  must(await db().from("goal_milestones").delete().eq("id", mid).eq("goal_id", id));
  return NextResponse.json({ ok: true });
}
