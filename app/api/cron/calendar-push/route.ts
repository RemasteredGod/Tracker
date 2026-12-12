import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { connectFeatureOn } from "@/lib/calendar-connections";
import { pushForUser, usersWithPush } from "@/lib/calendar-push";

export const dynamic = "force-dynamic";

/** Stop starting new users after this long, to finish inside the function's time limit. */
const BUDGET_MS = 22_000;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

/**
 * Retries writes to customers' Google "Yearlong" calendars that failed earlier (Google down, token refresh).
 * Call every 10-15 minutes with `Authorization: Bearer $CRON_SECRET`, like /api/cron/reminders.
 */
export async function GET(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  if (!connectFeatureOn()) return NextResponse.json({ ok: true, users: 0, skipped: "off" });
  const started = Date.now();
  let users: string[];
  try {
    users = await usersWithPush();
  } catch {
    return NextResponse.json({ ok: false, error: "Calendar tables are not set up." }, { status: 503 });
  }
  let done = 0;
  for (const id of users) {
    if (Date.now() - started > BUDGET_MS) break;
    await pushForUser(id).catch(() => {});
    done++;
  }
  return NextResponse.json({ ok: true, users: done, remaining: users.length - done });
}

export const POST = GET;
