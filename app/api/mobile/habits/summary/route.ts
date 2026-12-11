import { enterAs, ownerCtx } from "@/lib/tenant";
import { NextResponse } from "next/server";
import { loadHabitSummary } from "@/lib/habit-summary";
import { mobileGuard } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

/** Tracker screen: habits with current and best streak, schedule text, and a 20-week heatmap. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  return NextResponse.json(await loadHabitSummary());
}
