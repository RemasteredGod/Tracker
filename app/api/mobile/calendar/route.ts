import { NextResponse } from "next/server";
import { eventOnDay, getCalendarEvents } from "@/lib/calendar";
import { addDays, appTimeZone, diffDays, parseTime, zoned } from "@/lib/dates";
import { bad, mobileGuard } from "@/lib/mobile-api";
import { must } from "@/lib/supabase";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";
import { isDate } from "@/lib/task-ops";

export const dynamic = "force-dynamic";

const MAX_DAYS = 62;

interface Row { id: string; title: string; due_date: string; due_time: string | null; status: string }

/**
 * Tasks plus Google Calendar events, one item per day, for ?from=YYYY-MM-DD&to=YYYY-MM-DD (max 62 days).
 * Google events are read-only. `startMin` is minutes since midnight, null for all-day items and tasks without a time.
 */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const p = new URL(req.url).searchParams;
  const from = p.get("from"), to = p.get("to");
  if (!isDate(from) || !isDate(to) || to < from) return bad("from and to must be dates, from <= to.");
  if (diffDays(from, to) >= MAX_DAYS) return bad(`Range is at most ${MAX_DAYS} days.`);

  const tz = appTimeZone();
  const now = zoned(new Date(), tz);
  const [cal, tasks] = await Promise.all([
    getCalendarEvents(from, to, tz),
    udb().from("tasks").select("id,title,due_date,due_time,status").is("parent_id", null).gte("due_date", from).lte("due_date", to).limit(1000).then(must<Row[]>),
  ]);

  const items: {
    key: string; kind: "event" | "task"; date: string; title: string; allDay: boolean;
    startMin: number | null; endMin: number | null; location: string | null; done: boolean; taskId?: string;
  }[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) {
    for (const ev of cal.events) {
      const span = eventOnDay(ev, d);
      if (!span) continue;
      const allDay = ev.allDay || (span.start === 0 && span.end === 1440);
      items.push({ key: `${ev.id}:${d}`, kind: "event", date: d, title: ev.title, allDay, startMin: allDay ? null : span.start, endMin: allDay ? null : span.end, location: ev.location, done: false });
    }
  }
  for (const t of tasks) {
    items.push({ key: t.id, kind: "task", date: t.due_date, title: t.title, allDay: false, startMin: parseTime(t.due_time), endMin: null, location: null, done: t.status === "done", taskId: t.id });
  }
  items.sort((a, b) => (a.date === b.date ? (a.startMin ?? -1) - (b.startMin ?? -1) : a.date < b.date ? -1 : 1));

  return NextResponse.json({ from, to, today: now.iso, nowMin: now.minutes, items, calendar: cal.status });
}
