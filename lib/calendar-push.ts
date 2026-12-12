import "server-only";
import { createHash } from "node:crypto";
import {
  accessToken, canWrite, connectFeatureOn, later, patch, safeRows, type ConnectionRow,
} from "./calendar-connections";
import { ProviderError } from "./calendar-providers";
import { addDays, zoned, type ISODate } from "./dates";
import { siteUrl } from "./email";
import { db, must } from "./supabase";
import { ctxForAccount, currentUser, DEFAULT_TIMEZONE, scopedDb } from "./tenant";

/**
 * Writes the customer's dated Yearlong items (tasks with a due date, bookings, goal target dates) into one
 * calendar Yearlong created in their Google account ("Yearlong"). Nothing else in their Google account is
 * ever changed: the scope calendar.app.created only reaches calendars this app created.
 *
 * It works as a reconcile, not a log of changes: each run compares what Yearlong has with what was last
 * written (calendar_event_links, one row per item, with a hash of the event) and creates, updates or deletes
 * the difference. So a failed run loses nothing; the next run (after the next change, a page view, or the
 * cron at /api/cron/calendar-push) simply does the rest. Saving in Yearlong never waits on Google: runs
 * happen after the response (next/server `after`).
 */

const API = "https://www.googleapis.com/calendar/v3";
const TIMEOUT_MS = 8000;
const MAX_OPS_PER_RUN = 150;
const CONCURRENCY = 4;
const WINDOW_BACK_DAYS = 30;
const WINDOW_AHEAD_DAYS = 400;
const SWEEP_EVERY_MS = 2 * 60 * 1000;

type Kind = "task" | "booking" | "goal";

interface Desired { key: string; kind: Kind; itemId: string; body: Record<string, unknown>; hash: string }
interface Link { item_key: string; google_event_id: string; content_hash: string }

// ── Building events ──────────────────────────────────────────────────────────

const pad = (n: number) => String(n).padStart(2, "0");

/** Local date-time `date` + `minutes` (may run past midnight) as Google wants it, with the zone alongside. */
function localDateTime(date: ISODate, minutes: number, tz: string): { dateTime: string; timeZone: string } {
  const day = addDays(date, Math.floor(minutes / 1440));
  const m = ((minutes % 1440) + 1440) % 1440;
  return { dateTime: `${day}T${pad(Math.floor(m / 60))}:${pad(m % 60)}:00`, timeZone: tz };
}

function eventBody(key: string, summary: string, description: string, when: Record<string, unknown>, busy: boolean): Record<string, unknown> {
  return {
    summary: summary.slice(0, 300),
    description: description.slice(0, 2000),
    ...when,
    status: "confirmed", // also brings back an event someone deleted in Google
    transparency: busy ? "opaque" : "transparent",
    reminders: { useDefault: false }, // Yearlong sends its own reminders
    source: { title: "Yearlong", url: siteUrl() },
    extendedProperties: { private: { yearlongId: key } },
  };
}

function hashOf(body: unknown): string {
  return createHash("sha256").update(JSON.stringify(body)).digest("hex").slice(0, 32);
}

/** Google event id: base32hex (0-9, a-v), deterministic per connection and item, so a retried create cannot duplicate. */
function eventIdFor(connectionId: string, key: string): string {
  return createHash("sha256").update(`${connectionId}|${key}`).digest("hex").slice(0, 40);
}

interface TaskItem { id: string; title: string; due_date: string; due_time: string | null; status: string }
interface BookingItem { id: string; date: string; start_min: number; end_min: number; name: string; email: string; note: string | null }
interface GoalItem { id: string; title: string; target_date: string }

function taskEvent(t: TaskItem, tz: string): Desired {
  const key = `task:${t.id}`;
  const time = t.due_time && /^(\d{2}):(\d{2})/.exec(t.due_time);
  const when = time
    ? { start: localDateTime(t.due_date, +time[1] * 60 + +time[2], tz), end: localDateTime(t.due_date, +time[1] * 60 + +time[2] + 30, tz) }
    : { start: { date: t.due_date }, end: { date: addDays(t.due_date, 1) } };
  const body = eventBody(key, `${t.status === "done" ? "✓ " : ""}${t.title}`, `Yearlong task\n${siteUrl()}/tasks?task=${t.id}`, when, false);
  return { key, kind: "task", itemId: t.id, body, hash: hashOf(body) };
}

function bookingEvent(b: BookingItem, tz: string): Desired {
  const key = `booking:${b.id}`;
  const when = { start: localDateTime(b.date, b.start_min, tz), end: localDateTime(b.date, b.end_min, tz) };
  const body = eventBody(key, `Booking: ${b.name}`, `${b.email}${b.note ? `\n${b.note}` : ""}\n\nBooked on your Yearlong page.`, when, true);
  return { key, kind: "booking", itemId: b.id, body, hash: hashOf(body) };
}

function goalEvent(g: GoalItem): Desired {
  const key = `goal:${g.id}`;
  const when = { start: { date: g.target_date }, end: { date: addDays(g.target_date, 1) } };
  const body = eventBody(key, `Goal due: ${g.title}`, `Yearlong goal\n${siteUrl()}/goals`, when, false);
  return { key, kind: "goal", itemId: g.id, body, hash: hashOf(body) };
}

/** Everything that should be in the Yearlong calendar now, within the window. */
async function desiredItems(userId: string, tz: string, from: ISODate, to: ISODate): Promise<Map<string, Desired>> {
  const [tasks, bookings, goals] = await Promise.all([
    scopedDb(userId).from("tasks").select("id,title,due_date,due_time,status").is("parent_id", null)
      .not("due_date", "is", null).gte("due_date", from).lte("due_date", to).limit(3000).then((r) => must<TaskItem[]>(r)),
    Promise.resolve(scopedDb(userId).from("bookings").select("id,date,start_min,end_min,name,email,note").eq("status", "booked")
      .gte("date", from).lte("date", to).limit(1000).then((r) => must<BookingItem[]>(r))).catch(() => [] as BookingItem[]),
    Promise.resolve(scopedDb(userId).from("goals").select("id,title,target_date").eq("status", "active")
      .not("target_date", "is", null).gte("target_date", from).lte("target_date", to).limit(500).then((r) => must<GoalItem[]>(r))).catch(() => [] as GoalItem[]),
  ]);
  const out = new Map<string, Desired>();
  for (const t of tasks) out.set(`task:${t.id}`, taskEvent(t, tz));
  for (const b of bookings) out.set(`booking:${b.id}`, bookingEvent(b, tz));
  for (const g of goals) out.set(`goal:${g.id}`, goalEvent(g));
  return out;
}

/**
 * Of the linked items that are no longer wanted, the ones that are really gone (deleted, cancelled, no date,
 * goal no longer active). Items that only moved outside the window (old tasks) keep their event.
 */
async function goneKeys(userId: string, keys: string[], from: ISODate, to: ISODate): Promise<string[]> {
  const byKind = new Map<Kind, string[]>();
  for (const k of keys) {
    const [kind, id] = k.split(":") as [Kind, string];
    if (!byKind.has(kind)) byKind.set(kind, []);
    byKind.get(kind)!.push(id);
  }
  const outside = (d: string | null) => d !== null && (d < from || d > to);
  const keep = new Set<string>();
  for (const [kind, ids] of byKind) {
    for (let i = 0; i < ids.length; i += 200) {
      const chunk = ids.slice(i, i + 200);
      if (kind === "task") {
        const rows = must<{ id: string; due_date: string | null; parent_id: string | null }[]>(
          await scopedDb(userId).from("tasks").select("id,due_date,parent_id").in("id", chunk),
        );
        for (const r of rows) if (!r.parent_id && outside(r.due_date)) keep.add(`task:${r.id}`);
      } else if (kind === "booking") {
        const rows = must<{ id: string; date: string; status: string }[]>(
          await scopedDb(userId).from("bookings").select("id,date,status").in("id", chunk),
        );
        for (const r of rows) if (r.status === "booked" && outside(r.date)) keep.add(`booking:${r.id}`);
      } else {
        const rows = must<{ id: string; target_date: string | null; status: string }[]>(
          await scopedDb(userId).from("goals").select("id,target_date,status").in("id", chunk),
        );
        for (const r of rows) if (r.status === "active" && outside(r.target_date)) keep.add(`goal:${r.id}`);
      }
    }
  }
  return keys.filter((k) => !keep.has(k));
}

// ── Google calls ─────────────────────────────────────────────────────────────

class CalendarGone extends Error {}

async function google(row: ConnectionRow, method: string, path: string, body?: unknown): Promise<{ status: number; json: Record<string, unknown> | null }> {
  const call = async (token: string) => {
    let res: Response;
    try {
      res = await fetch(`${API}${path}`, {
        method,
        headers: { authorization: `Bearer ${token}`, accept: "application/json", ...(body ? { "content-type": "application/json" } : {}) },
        body: body ? JSON.stringify(body) : undefined,
        cache: "no-store",
        signal: AbortSignal.timeout(TIMEOUT_MS),
      });
    } catch {
      throw new ProviderError("Google Calendar did not answer.", "temporary");
    }
    const json = (await res.json().catch(() => null)) as Record<string, unknown> | null;
    return { status: res.status, json: json && typeof json === "object" && !Array.isArray(json) ? json : null };
  };
  let out = await call(await accessToken(row));
  if (out.status === 401) out = await call(await accessToken(row, true));
  if (out.status === 401) throw new ProviderError("Google Calendar access expired.", "reconnect");
  if (out.status === 429 || out.status >= 500) throw new ProviderError(`Google Calendar is busy (${out.status}).`, "temporary");
  if (out.status === 403) {
    const reason = JSON.stringify(out.json ?? {});
    if (/rateLimit|quotaExceeded/i.test(reason)) throw new ProviderError("Google Calendar is busy, try later.", "temporary");
    throw new ProviderError("Google no longer lets Yearlong write to its calendar.", "reconnect");
  }
  return out;
}

/** Finds the Yearlong calendar by its stored id, or creates it. Returns its id. */
export async function ensureYearlongCalendar(row: ConnectionRow, tz: string): Promise<string> {
  if (row.yearlong_calendar_id) {
    const got = await google(row, "GET", `/calendars/${encodeURIComponent(row.yearlong_calendar_id)}`);
    if (got.status === 200) return row.yearlong_calendar_id;
  }
  const made = await google(row, "POST", "/calendars", {
    summary: "Yearlong",
    description: "Your tasks, bookings and goal dates from Yearlong (useyearlong.com). Yearlong keeps this calendar up to date; changes made here are replaced.",
    timeZone: tz,
  });
  const id = typeof made.json?.id === "string" ? made.json.id : null;
  if (made.status !== 200 || !id) throw new ProviderError(`Google Calendar could not create the Yearlong calendar (${made.status}).`, "temporary");
  must(await db().from("calendar_connections").update({ yearlong_calendar_id: id, push_error: null }).eq("id", row.id).eq("user_id", row.user_id));
  // A new calendar holds none of the old events.
  must(await db().from("calendar_event_links").delete().eq("connection_id", row.id));
  row.yearlong_calendar_id = id;
  return id;
}

async function upsertEvent(row: ConnectionRow, calId: string, d: Desired, link: Link | undefined): Promise<void> {
  const cal = `/calendars/${encodeURIComponent(calId)}/events`;
  const eventId = link?.google_event_id ?? eventIdFor(row.id, d.key);
  const put = () => google(row, "PUT", `${cal}/${encodeURIComponent(eventId)}`, d.body);
  const post = () => google(row, "POST", cal, { ...d.body, id: eventId });
  let res = link ? await put() : await post();
  // Linked but gone from Google: create it again under the same id.
  if (link && (res.status === 404 || res.status === 410)) res = await post();
  // 409: the event already exists (a run whose link was not saved made it): update it instead.
  if (res.status === 409) res = await put();
  // Creating fails with 404 only when the calendar itself is gone.
  if (res.status === 404) throw new CalendarGone();
  if (res.status !== 200) throw new ProviderError(`Google Calendar refused an event (${res.status}).`, "temporary");
  must(await db().from("calendar_event_links").upsert(
    { connection_id: row.id, user_id: row.user_id, item_key: d.key, google_event_id: eventId, content_hash: d.hash, synced_at: new Date().toISOString() },
    { onConflict: "connection_id,item_key" },
  ));
}

async function deleteEvent(row: ConnectionRow, calId: string, link: Link): Promise<void> {
  const res = await google(row, "DELETE", `/calendars/${encodeURIComponent(calId)}/events/${encodeURIComponent(link.google_event_id)}`);
  // 404 / 410: already gone in Google. Fine.
  if (res.status >= 300 && res.status !== 404 && res.status !== 410) throw new ProviderError(`Google Calendar refused a delete (${res.status}).`, "temporary");
  must(await db().from("calendar_event_links").delete().eq("connection_id", row.id).eq("item_key", link.item_key));
}

// ── One run ──────────────────────────────────────────────────────────────────

async function pushConnection(row: ConnectionRow, tz: string): Promise<void> {
  const calId = row.yearlong_calendar_id;
  if (!calId) return; // set up on connect; a missing one waits for a reconnect

  const today = zoned(new Date(), tz).iso;
  const from = addDays(today, -WINDOW_BACK_DAYS), to = addDays(today, WINDOW_AHEAD_DAYS);
  const [desired, links] = await Promise.all([
    desiredItems(row.user_id, tz, from, to),
    db().from("calendar_event_links").select("item_key,google_event_id,content_hash").eq("connection_id", row.id).limit(10_000)
      .then((r) => must<Link[]>(r)),
  ]);
  const linked = new Map(links.map((l) => [l.item_key, l]));

  const ops: (() => Promise<void>)[] = [];
  for (const d of desired.values()) {
    const l = linked.get(d.key);
    if (!l || l.content_hash !== d.hash) ops.push(() => upsertEvent(row, calId, d, l));
  }
  const unwanted = links.filter((l) => !desired.has(l.item_key)).map((l) => l.item_key);
  if (unwanted.length) {
    for (const k of await goneKeys(row.user_id, unwanted, from, to)) ops.push(() => deleteEvent(row, calId, linked.get(k)!));
  }

  const queue = ops.slice(0, MAX_OPS_PER_RUN);
  let failed: unknown = null;
  await Promise.all(Array.from({ length: CONCURRENCY }, async () => {
    while (queue.length && !failed) {
      const op = queue.shift()!;
      try {
        await op();
      } catch (e) {
        // Google is down or the grant is gone: stop this run; the rest is retried next time.
        if (e instanceof CalendarGone || e instanceof ProviderError) failed = e;
        else throw e;
      }
    }
  }));

  if (failed instanceof CalendarGone) {
    // The customer deleted the Yearlong calendar in Google: respect that and stop writing until they reconnect.
    must(await db().from("calendar_event_links").delete().eq("connection_id", row.id));
    await patch(row, { yearlong_calendar_id: null, push_error: "The Yearlong calendar was removed in Google. Reconnect to create it again." });
    return;
  }
  if (failed instanceof ProviderError) {
    await patch(row, { push_error: failed.message, ...(failed.kind === "reconnect" ? { status: "needs_reconnect" } : {}) });
    return;
  }
  if (row.push_error) await patch(row, { push_error: null });
}

/** Brings the Yearlong calendar of every writable Google connection of `userId` up to date. */
export async function pushForUser(userId: string): Promise<void> {
  if (!connectFeatureOn()) return;
  const rows = (await safeRows(userId)).filter((r) => canWrite(r) && r.status === "active" && r.yearlong_calendar_id);
  if (!rows.length) return;
  // No access any more (registration canceled or paused): stop writing.
  const ctx = await ctxForAccount(userId).catch(() => null);
  if (!ctx) return;
  const tz = ctx.timeZone;
  for (const row of rows) {
    try {
      await pushConnection(row, tz);
    } catch (e) {
      console.error(`[calendar-push] connection ${row.id}: ${e instanceof Error ? e.message : "unknown"}`);
    }
  }
}

// ── Scheduling ───────────────────────────────────────────────────────────────

const running = new Map<string, Promise<void>>();
const again = new Set<string>();
const lastRun = new Map<string, number>();

function run(userId: string): Promise<void> {
  const busy = running.get(userId);
  if (busy) {
    again.add(userId); // one more run after this one picks up the newest change
    return busy;
  }
  const p = (async () => {
    do {
      again.delete(userId);
      lastRun.set(userId, Date.now());
      await pushForUser(userId).catch((e) => console.error(`[calendar-push] ${e instanceof Error ? e.message : "unknown"}`));
    } while (again.has(userId));
  })().finally(() => running.delete(userId));
  running.set(userId, p);
  return p;
}

/** Call after a change to tasks, bookings or goals. Runs after the response; never throws, never delays the save. */
export function queueCalendarPush(userId?: string): void {
  const id = userId ?? currentUser()?.userId;
  if (!id || !connectFeatureOn()) return;
  later(() => run(id));
}

/** On a page view: catch up on changes made elsewhere (AI apps, the phone), at most every 2 minutes per user. */
export function sweepCalendarPush(userId: string): void {
  if (!connectFeatureOn()) return;
  if (Date.now() - (lastRun.get(userId) ?? 0) < SWEEP_EVERY_MS) return;
  lastRun.set(userId, Date.now());
  if (lastRun.size > 5000) lastRun.clear();
  later(() => run(userId));
}

/** Sets up the Yearlong calendar right after a Google connection with write access, then fills it. */
export async function setUpYearlongCalendar(userId: string, connectionId: string): Promise<void> {
  const row = (await safeRows(userId)).find((r) => r.id === connectionId);
  if (!row || !canWrite(row)) return;
  const tz = (await ctxForAccount(userId).catch(() => null))?.timeZone ?? DEFAULT_TIMEZONE;
  try {
    await ensureYearlongCalendar(row, tz);
    await patch(row, { push_error: null });
  } catch (e) {
    await patch(row, { push_error: e instanceof ProviderError ? e.message : "Could not create the Yearlong calendar." });
    return;
  }
  queueCalendarPush(userId);
}

/** For the cron: every user with a Google connection that writes. */
export async function usersWithPush(): Promise<string[]> {
  const rows = must<{ user_id: string }[]>(
    await db().from("calendar_connections").select("user_id").eq("provider", "google").eq("status", "active")
      .not("yearlong_calendar_id", "is", null).limit(5000),
  );
  return [...new Set(rows.map((r) => r.user_id))];
}
