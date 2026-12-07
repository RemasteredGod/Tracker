import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { cleanGoal } from "@/lib/mobile-api-clean";
import { db, must } from "@/lib/supabase";
import { UUID } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

type Ctx = { params: Promise<{ id: string }> };
const COLS = "id,title,category,type,timeframe,status,target_date,target_value,current_value,unit";

/** Raw goal row (for the edit form). */
export async function GET(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const row = must<Record<string, unknown>>(await db().from("goals").select(COLS).eq("id", id).single());
  return NextResponse.json({ goal: row });
}

/** Edit any of title, category, timeframe, status, target_date, target_value, current_value, unit. */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const b = await readJson(req);
  if (!b) return bad();
  const v = cleanGoal(b, false);
  if (typeof v === "string") return bad(v);
  if (!Object.keys(v).length) return bad("Nothing to update.");
  must(await db().from("goals").update(v).eq("id", id));
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  must(await db().from("goals").delete().eq("id", id));
  return NextResponse.json({ ok: true });
}
