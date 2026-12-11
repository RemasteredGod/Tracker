import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { cleanHabit } from "@/lib/mobile-api-clean";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";
import { appToday, UUID } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

/** Tick or untick a habit for today. Body: { done: boolean } */
export async function POST(req: Request, ctx: { params: Promise<{ id: string }> }) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const body = await readJson(req);
  if (!body || typeof body.done !== "boolean") return bad("done must be true or false.");

  const date = appToday();
  const sb = udb();
  if (body.done) {
    must(await sb.from("habit_logs").upsert({ habit_id: id, date }, { onConflict: "habit_id,date", ignoreDuplicates: true }));
  } else {
    must(await sb.from("habit_logs").delete().eq("habit_id", id).eq("date", date));
  }
  return NextResponse.json({ ok: true });
}

type Ctx = { params: Promise<{ id: string }> };

/** Edit. Body as for create (name, short_name?, days?, target_per_week?). */
export async function PATCH(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  const b = await readJson(req);
  if (!b) return bad();
  const v = cleanHabit(b);
  if (typeof v === "string") return bad(v);
  must(await udb().from("habits").update(v).eq("id", id));
  return NextResponse.json({ ok: true });
}

export async function DELETE(req: Request, ctx: Ctx) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const { id } = await ctx.params;
  if (!UUID.test(id)) return bad("Bad id.");
  must(await udb().from("habits").delete().eq("id", id));
  return NextResponse.json({ ok: true });
}
