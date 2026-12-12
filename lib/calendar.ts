import "server-only";
import type ICAL from "ical.js";
import { type ISODate } from "./dates";
import { clearConnectionCache, getConnectedEvents, type ConnectedStatus } from "./calendar-connections";
import { expandIcs, parseIcs } from "./ics-expand";
import { currentUser } from "./tenant";

/**
 * Read-only calendar events, from two sources:
 *  - the owner's single Google Calendar feed (GOOGLE_CALENDAR_ICS_URL, behind CALENDAR_ENABLED), fetched at most
 *    every 10 minutes per server instance;
 *  - the calendars the signed-in customer connected themselves (Google, Microsoft, iCal link), behind
 *    CALENDAR_CONNECT_ENABLED, cached 5 minutes per connection (calendar-connections.ts).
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
  /** The owner's single iCal feed (GOOGLE_CALENDAR_ICS_URL) is set up. */
  configured: boolean;
  syncedMinutesAgo: number | null;
  error: string | null;
  /** The signed-in user's own connected calendars; null when the feature is off or there are none. */
  connected?: ConnectedStatus | null;
}

const TTL_MS = 10 * 60 * 1000;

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
  cache = { url, fetchedAt: Date.now(), events: parseIcs(await res.text()) };
  return cache;
}

type LegacyResult = { events: CalEvent[]; status: CalendarStatus };

/** The owner's single iCal feed. */
async function legacyEvents(fromISO: ISODate, toISO: ISODate, tz: string, opts: { owner?: boolean }): Promise<LegacyResult> {
  // GOOGLE_CALENDAR_ICS_URL is the owner's private calendar: only the owner (or the owner's public
  // day page, which passes owner: true) ever reads it. Customers get no feed.
  const forOwner = opts.owner === true || currentUser()?.isOwner === true;
  // Off unless CALENDAR_ENABLED=true (off for the offline-first iteration; set it to bring the feed back).
  const url = forOwner && process.env.CALENDAR_ENABLED === "true" ? process.env.GOOGLE_CALENDAR_ICS_URL?.trim() : undefined;
  if (!url) return { events: [], status: { configured: false, syncedMinutesAgo: null, error: null } };

  try {
    const feed = await loadFeed(url);
    const key = `${fromISO}|${toISO}|${tz}`;
    const hit = expanded.get(key);
    const status = { configured: true, syncedMinutesAgo: Math.floor((Date.now() - feed.fetchedAt) / 60_000), error: null };
    if (hit && hit.fetchedAt === feed.fetchedAt) return { events: hit.events, status };
    const out = expandIcs(feed.events, fromISO, toISO, tz);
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

/**
 * Events overlapping [fromISO, toISO] (inclusive), in the app timezone.
 * `owner: true` is the public day page: it only ever gets the owner's feed, never anyone's connected calendars.
 * `connected: false` skips the connected calendars (the settings page only wants the feed's status).
 */
export async function getCalendarEvents(
  fromISO: ISODate,
  toISO: ISODate,
  tz: string,
  opts: { owner?: boolean; connected?: boolean } = {},
): Promise<{ events: CalEvent[]; status: CalendarStatus }> {
  const user = currentUser();
  const wantConnected = opts.owner !== true && opts.connected !== false && user !== null;
  const [legacy, connected] = await Promise.all([
    legacyEvents(fromISO, toISO, tz, opts),
    wantConnected ? getConnectedEvents(user.userId, fromISO, toISO, tz) : null,
  ]);
  if (!connected) return legacy;

  const events = [...legacy.events, ...connected.events].sort((a, b) =>
    a.startISO === b.startISO ? a.startMin - b.startMin : a.startISO < b.startISO ? -1 : 1,
  );
  return { events, status: { ...legacy.status, connected: connected.status } };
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
  clearConnectionCache();
}
