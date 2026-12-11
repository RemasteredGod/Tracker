import { timingSafeEqual } from "node:crypto";
import { NextResponse, type NextRequest } from "next/server";
import { addDays, appTimeZone, zoned, zonedMidnight } from "@/lib/dates";
import { isScheduled } from "@/lib/habits";
import { listSubscriptions, pushConfigured, sendToAll } from "@/lib/push";
import { db, must } from "@/lib/supabase";
import { ctxForAccount, runAs, udb } from "@/lib/tenant";
import type { HabitRow } from "@/lib/types";

export const dynamic = "force-dynamic";

/** Reminders older than this are dropped rather than sent late (e.g. after downtime). */
const LATE_LIMIT_MS = 3 * 60 * 60 * 1000;

function authorized(req: NextRequest): boolean {
  const secret = process.env.CRON_SECRET?.trim();
  if (!secret) return false;
  const given = (req.headers.get("authorization") ?? "").replace(/^Bearer\s+/i, "");
  const a = Buffer.from(given);
  const b = Buffer.from(secret);
  return a.length === b.length && timingSafeEqual(a, b);
}

function digestHour(): number | null {
  const raw = process.env.REMINDER_DIGEST_HOUR?.trim();
  if (raw === "off") return null;
  const n = Number(raw || 8);
  return Number.isInteger(n) && n >= 0 && n <= 23 ? n : 8;
}

/**
 * Called every minute by a scheduler (Supabase pg_cron, Vercel Cron, or any
 * cron service) with `Authorization: Bearer $CRON_SECRET`.
 * Sends due task reminders and, once a day, the morning summary.
 */
async function run(req: NextRequest) {
  if (!authorized(req)) return NextResponse.json({ error: "unauthorized" }, { status: 401 });
  if (!pushConfigured()) return NextResponse.json({ ok: true, skipped: "VAPID keys not set" });

  // Everyone with at least one device, each run as themselves: their tasks, their
  // time zone, their devices. An account that lost access (canceled) is skipped.
  const owners = must<{ user_id: string }[]>(await db().from("push_subscriptions").select("user_id"));
  const userIds = [...new Set(owners.map((r) => r.user_id))];
  let reminders = 0, digests = 0, failed = 0;
  // 10 users at a time keeps a run well inside the 30 s function limit as the user count grows.
  for (let i = 0; i < userIds.length; i += 10) {
    await Promise.all(userIds.slice(i, i + 10).map(async (id) => {
      try {
        const user = await ctxForAccount(id);
        if (!user) return;
        const r = await runAs(user, forUser);
        reminders += r.reminders;
        digests += r.digests;
      } catch (err) {
        failed++;
        console.error("reminders failed for a user", err);
      }
    }));
  }
  return NextResponse.json({ ok: true, users: userIds.length, reminders, digests, failed });
}

async function forUser(): Promise<{ reminders: number; digests: number }> {
  const tz = appTimeZone();
  const nowDate = new Date();
  const now = nowDate.getTime();
  const local = zoned(nowDate, tz);
  const today = local.iso;
  const subs = await listSubscriptions();
  if (!subs.length) return { reminders: 0, digests: 0 };

  // 1. Task reminders. Offsets are at most a day, so look from yesterday to tomorrow+1.
  const tasks = must<{ id: string; title: string; due_date: string; due_time: string; reminder_offset: number }[]>(
    await udb().from("tasks")
      .select("id,title,due_date,due_time,reminder_offset")
      .neq("status", "done").is("reminded_at", null)
      .not("reminder_offset", "is", null).not("due_time", "is", null)
      .gte("due_date", addDays(today, -1)).lte("due_date", addDays(today, 2)),
  );
  let reminders = 0;
  for (const t of tasks) {
    const [h, m] = t.due_time.split(":").map(Number);
    const dueAt = zonedMidnight(t.due_date, tz).getTime() + (h * 60 + m) * 60_000;
    const fireAt = dueAt - t.reminder_offset * 60_000;
    if (fireAt > now) continue;
    // Claim it first so two overlapping runs can't both send.
    const claimed = must<{ id: string }[]>(
      await udb().from("tasks").update({ reminded_at: new Date().toISOString() }).eq("id", t.id).is("reminded_at", null).select("id"),
    );
    if (!claimed.length || now - fireAt > LATE_LIMIT_MS) continue;
    const time = t.due_time.slice(0, 5);
    const when =
      t.reminder_offset === 0 ? `Now · ${time}`
      : t.reminder_offset >= 1440 ? `Tomorrow at ${time}`
      : t.reminder_offset >= 60 ? `In ${t.reminder_offset / 60} h · ${time}`
      : `In ${t.reminder_offset} min · ${time}`;
    await sendToAll({ title: t.title, body: when, url: `/tasks?task=${t.id}`, tag: `task-${t.id}` }, subs);
    reminders++;
  }

  // 2. Morning summary, once per device per day.
  let digests = 0;
  const hour = digestHour();
  const pending = subs.filter((s) => s.last_digest !== today);
  if (hour !== null && local.minutes >= hour * 60 && pending.length) {
    const [open, habits] = await Promise.all([
      udb().from("tasks").select("id,due_date").is("parent_id", null).neq("status", "done").lte("due_date", today).then(must<{ due_date: string }[]>),
      udb().from("habits").select("id,name,short_name,days,target_per_week,created_at").eq("archived", false).then(must<HabitRow[]>),
    ]);
    const dueToday = open.filter((t) => t.due_date === today).length;
    const overdue = open.length - dueToday;
    const habitsToday = habits.filter((h) => isScheduled(h, today)).length;
    const parts = [
      `${dueToday} ${dueToday === 1 ? "task" : "tasks"} today`,
      overdue ? `${overdue} overdue` : null,
      habitsToday ? `${habitsToday} ${habitsToday === 1 ? "habit" : "habits"}` : null,
    ].filter(Boolean);
    must(await udb().from("push_subscriptions").update({ last_digest: today }).in("id", pending.map((s) => s.id)));
    digests = await sendToAll({ title: "Good morning", body: parts.join(" · "), url: "/", tag: "digest" }, pending);
  }

  return { reminders, digests };
}

export const GET = run;
export const POST = run;
