import "server-only";
import ICAL from "ical.js";
import { addDays, parseISO, zoned, type ISODate } from "./dates";
import { currentUser } from "./tenant";

/**
 * Read-only Google Calendar via the calendar's secret iCal address
 * (GOOGLE_CALENDAR_ICS_URL). The feed is fetched at most every 10 minutes
 * per server instance, and recurring events are expanded here.
 */

export interface CalEvent {
  id: string;
  title: string;
  location: string | null;
  allDay: boolean;
  /** First day (app timezone). */
  startISO: ISODate;
  /** Last day, inclusive (app timezone). */
  endISO: ISODate;
  /** Minutes since midnight on startISO (0 for all-day). */
  startMin: number;
  /** Minutes since midnight on endISO (1440 for all-day). */
  endMin: number;
}

export interface CalendarStatus {
  configured: boolean;
  syncedMinutesAgo: number | null;
  error: string | null;
}

const TTL_MS = 10 * 60 * 1000;
const MAX_OCCURRENCES_PER_EVENT = 20_000;

/** After a failed fetch, do not try again for this long: every request used to wait the full timeout. */
const FAIL_BACKOFF_MS = 60 * 1000;
const FETCH_TIMEOUT_MS = 5000;

let cache: { url: string; fetchedAt: number; events: ICAL.Event[] } | null = null;
let failure: { url: string; at: number; error: unknown } | null = null;
let inflight: { url: string; promise: Promise<{ events: ICAL.Event[]; fetchedAt: number }> } | null = null;
/** Expanded events per date range, valid for the feed copy they came from (recurring events are slow to expand). */
const expanded = new Map<string, { fetchedAt: number; events: CalEvent[] }>();

/**
 * Feed copy for `url`: fresh cache, else one shared download (parallel requests wait on the same fetch).
 * When the download fails the last good copy is served (stale) and the failure is remembered for a minute.
 */
async function loadFeed(url: string): Promise<{ events: ICAL.Event[]; fetchedAt: number }> {
  if (cache && cache.url === url && Date.now() - cache.fetchedAt < TTL_MS) return cache;
  const stale = cache && cache.url === url ? cache : null;
  if (failure && failure.url === url && Date.now() - failure.at < FAIL_BACKOFF_MS) {
    if (stale) return stale;
    throw failure.error;
  }
  if (!inflight || inflight.url !== url) {
    const promise = downloadFeed(url).finally(() => { inflight = null; });
    inflight = { url, promise };
  }
  try {
    const feed = await inflight.promise;
    failure = null;
    return feed;
  } catch (error) {
    failure = { url, at: Date.now(), error };
    if (stale) return stale;
    throw error;
  }
}

async function downloadFeed(url: string): Promise<{ events: ICAL.Event[]; fetchedAt: number }> {
  const res = await fetch(url, { cache: "no-store", signal: AbortSignal.timeout(FETCH_TIMEOUT_MS) });
  if (!res.ok) throw new Error(`Google Calendar feed returned ${res.status}`);
  const root = new ICAL.Component(ICAL.parse(await res.text()));

  for (const tz of root.getAllSubcomponents("vtimezone")) ICAL.TimezoneService.register(tz);

  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const vevent of root.getAllSubcomponents("vevent")) {
    const ev = new ICAL.Event(vevent);
    if (ev.isRecurrenceException()) exceptions.push(ev);
    else masters.set(ev.uid, ev);
  }
  for (const ex of exceptions) {
    const master = masters.get(ex.uid);
    if (master) master.relateException(ex);
    else masters.set(`${ex.uid}#${ex.recurrenceId.toString()}`, ex);
  }

  cache = { url, fetchedAt: Date.now(), events: [...masters.values()] };
  return cache;
}

function toCalEvent(id: string, item: ICAL.Event, start: ICAL.Time, end: ICAL.Time, tz: string): CalEvent | null {
  const status = item.component.getFirstPropertyValue("status");
  if (typeof status === "string" && status.toUpperCase() === "CANCELLED") return null;

  const base = { id, title: item.summary || "(no title)", location: item.location || null };

  if (start.isDate) {
    const pad = (n: number) => String(n).padStart(2, "0");
    const startISO = `${start.year}-${pad(start.month)}-${pad(start.day)}`;
    let endExclusive = end ? `${end.year}-${pad(end.month)}-${pad(end.day)}` : startISO;
    if (endExclusive <= startISO) endExclusive = addDays(startISO, 1);
    return { ...base, allDay: true, startISO, endISO: addDays(endExclusive, -1), startMin: 0, endMin: 1440 };
  }

  const s = zoned(start.toJSDate(), tz);
  const e = zoned((end ?? start).toJSDate(), tz);
  let endISO = e.iso;
  let endMin = e.minutes;
  if (endMin === 0 && endISO > s.iso) {
    endISO = addDays(endISO, -1);
    endMin = 1440;
  }
  return { ...base, allDay: false, startISO: s.iso, endISO, startMin: s.minutes, endMin };
}

/** Events overlapping [fromISO, toISO] (inclusive), in the app timezone. */
export async function getCalendarEvents(
  fromISO: ISODate,
  toISO: ISODate,
  tz: string,
  opts: { owner?: boolean } = {},
): Promise<{ events: CalEvent[]; status: CalendarStatus }> {
  // GOOGLE_CALENDAR_ICS_URL is the owner's private calendar: only the owner (or the owner's public
  // day page, which passes owner: true) ever reads it. Customers get no feed.
  const forOwner = opts.owner === true || currentUser()?.isOwner === true;
  // Google Calendar is off unless CALENDAR_ENABLED=true (off for the offline-first iteration; set it to bring the feed back).
  const url = forOwner && process.env.CALENDAR_ENABLED === "true" ? process.env.GOOGLE_CALENDAR_ICS_URL?.trim() : undefined;
  if (!url) return { events: [], status: { configured: false, syncedMinutesAgo: null, error: null } };

  try {
    const feed = await loadFeed(url);
    const key = `${fromISO}|${toISO}|${tz}`;
    const hit = expanded.get(key);
    const status = { configured: true, syncedMinutesAgo: Math.floor((Date.now() - feed.fetchedAt) / 60_000), error: null };
    if (hit && hit.fetchedAt === feed.fetchedAt) return { events: hit.events, status };
    // Pad the window by 2 days on each side to absorb timezone offsets, then filter exactly.
    const from = ICAL.Time.fromJSDate(new Date(parseISO(addDays(fromISO, -2)).getTime()), true);
    const to = ICAL.Time.fromJSDate(new Date(parseISO(addDays(toISO, 2)).getTime()), true);

    const out: CalEvent[] = [];
    const push = (ev: CalEvent | null) => {
      if (ev && ev.endISO >= fromISO && ev.startISO <= toISO) out.push(ev);
    };

    for (const ev of feed.events) {
      if (ev.isRecurring()) {
        const it = ev.iterator();
        let next: ICAL.Time | null;
        let n = 0;
        while ((next = it.next()) && n++ < MAX_OCCURRENCES_PER_EVENT) {
          if (next.compare(to) > 0) break;
          const det = ev.getOccurrenceDetails(next);
          if (det.endDate && det.endDate.compare(from) < 0) continue;
          push(toCalEvent(`${ev.uid}@${next.toString()}`, det.item, det.startDate, det.endDate, tz));
        }
      } else {
        if (ev.startDate.compare(to) > 0) continue;
        if (ev.endDate && ev.endDate.compare(from) < 0) continue;
        push(toCalEvent(ev.uid, ev, ev.startDate, ev.endDate, tz));
      }
    }

    out.sort((a, b) => (a.startISO === b.startISO ? a.startMin - b.startMin : a.startISO < b.startISO ? -1 : 1));
    if (expanded.size >= 20) expanded.clear();
    expanded.set(key, { fetchedAt: feed.fetchedAt, events: out });
    return { events: out, status };
  } catch (err) {
    console.error("[calendar]", err);
    return {
      events: [],
      status: { configured: true, syncedMinutesAgo: null, error: "Couldn't load Google Calendar" },
    };
  }
}

/** Does the event touch `day`? Returns the visible [start, end) minutes on that day. */
export function eventOnDay(ev: CalEvent, day: ISODate): { start: number; end: number } | null {
  if (day < ev.startISO || day > ev.endISO) return null;
  return {
    start: day === ev.startISO ? ev.startMin : 0,
    end: day === ev.endISO ? ev.endMin : 1440,
  };
}


export function clearCalendarCache(): void {
  cache = null;
  failure = null;
  expanded.clear();
}
