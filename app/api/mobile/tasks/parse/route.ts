import { enterAs, ownerCtx } from "@/lib/tenant";
import { NextResponse } from "next/server";
import { appTimeZone, DEFAULT_FMT, zoned } from "@/lib/dates";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { parseQuickAdd } from "@/lib/quickadd";
import { describeRule } from "@/lib/recurrence";

export const dynamic = "force-dynamic";

/** Preview of what quick-add would create. Nothing is saved. Body: { text } */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const b = await readJson(req);
  if (!b || typeof b.text !== "string") return bad("Text is required.");
  const today = zoned(new Date(), appTimeZone()).iso;
  const p = parseQuickAdd(b.text.slice(0, 300), today, DEFAULT_FMT.order);
  return NextResponse.json({ ...p, repeat: p.recurrence ? describeRule(p.recurrence, p.due_date) : null });
}
