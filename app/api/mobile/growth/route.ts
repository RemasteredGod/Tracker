import { NextResponse } from "next/server";
import { appTimeZone, startOfWeek, zoned } from "@/lib/dates";
import { loadGrowth, RANGES, type RangeKey } from "@/lib/growth";
import { bad, mobileGuard, readJson } from "@/lib/mobile-api";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";

export const dynamic = "force-dynamic";

/** Growth screen data: ?range=7d|30d|90d|1y (default 30d). Same numbers as the web Growth page. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const range = new URL(req.url).searchParams.get("range") ?? "30d";
  if (!Object.hasOwn(RANGES, range)) return bad("range must be 7d, 30d, 90d or 1y.");
  return NextResponse.json(await loadGrowth(range as RangeKey));
}

/** Save this week's reflection. Body: { reflection } (empty text clears it). */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const b = await readJson(req);
  if (!b || typeof b.reflection !== "string") return bad("reflection is required.");
  const week_start = startOfWeek(zoned(new Date(), appTimeZone()).iso);
  const summary = (await loadGrowth("7d")).review.summary;
  must(await udb().from("weekly_reviews").upsert(
    { week_start, reflection: b.reflection.trim().slice(0, 10_000) || null, summary_json: summary },
    { onConflict: "user_id,week_start" },
  ));
  return NextResponse.json({ ok: true });
}
