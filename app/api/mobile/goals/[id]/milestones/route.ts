import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";
import { UUID } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const COLS = "id,goal_id,title,done,sort_order";

export async function GET(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const rows = must<unknown[]>(await udb().from("goal_milestones").select(COLS).eq("goal_id", id).order("sort_order").order("created_at"));
  return NextResponse.json({ milestones: rows });
}

/** Create. Body: { title } */
export async function POST(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const b = await readJson(req);
  const title = b && typeof b.title === "string" ? b.title.trim().slice(0, 200) : "";
  if (!title) return bad("Title can't be empty.");
  const last = must<{ sort_order: number }[]>(
    await udb().from("goal_milestones").select("sort_order").eq("goal_id", id).order("sort_order", { ascending: false }).limit(1),
  );
  const row = must<{ id: string }>(
    await udb().from("goal_milestones").insert({ goal_id: id, title, sort_order: (last[0]?.sort_order ?? -1) + 1 }).select("id").single(),
  );
  return NextResponse.json({ id: row.id }, { status: 201 });
}
