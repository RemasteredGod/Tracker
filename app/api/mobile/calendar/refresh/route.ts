import { enterAs, ownerCtx } from "@/lib/tenant";
import { NextResponse } from "next/server";
import { clearCalendarCache, getCalendarEvents } from "@/lib/calendar";
import { appTimeZone, zoned } from "@/lib/dates";
import { mobileGuard } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

/** Drop the cached Google feed and fetch it again. Returns the new sync status. */
export async function POST(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  clearCalendarCache();
  const tz = appTimeZone();
  const today = zoned(new Date(), tz).iso;
  return NextResponse.json({ calendar: (await getCalendarEvents(today, today, tz)).status });
}
