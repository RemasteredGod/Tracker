import { NextResponse } from "next/server";
import { loadGoalCards } from "@/lib/goals-data";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { cleanGoal } from "@/lib/mobile-api-clean";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  return NextResponse.json({ goals: await loadGoalCards() });
}

/** Create. Body: { title, category?, type?, timeframe?, target_date?, target_value?, unit? } */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const b = await readJson(req);
  if (!b) return bad();
  const v = cleanGoal(b, true);
  if (typeof v === "string") return bad(v);
  const row = must<{ id: string }>(await udb().from("goals").insert(v).select("id").single());
  return NextResponse.json({ id: row.id }, { status: 201 });
}
