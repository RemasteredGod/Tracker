import { NextResponse } from "next/server";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { db, must } from "@/lib/supabase";
import { cleanHabit } from "@/lib/mobile-api-clean";
import type { HabitRow } from "@/lib/types";

export const dynamic = "force-dynamic";

const COLS = "id,name,short_name,days,target_per_week,created_at";

/** Raw habit rows (for the edit form). */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const rows = must<HabitRow[]>(await db().from("habits").select(COLS).eq("archived", false).order("sort_order"));
  return NextResponse.json({ habits: rows });
}

/** Create. Body: { name, short_name?, days?: 0-6[], target_per_week? } */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const b = await readJson(req);
  if (!b) return bad();
  const v = cleanHabit(b);
  if (typeof v === "string") return bad(v);
  const last = must<{ sort_order: number }[]>(await db().from("habits").select("sort_order").order("sort_order", { ascending: false }).limit(1));
  const row = must<{ id: string }>(await db().from("habits").insert({ ...v, sort_order: (last[0]?.sort_order ?? 0) + 1 }).select("id").single());
  return NextResponse.json({ id: row.id }, { status: 201 });
}
