import ICAL from "ical.js";
import { addDays, parseISO, zoned, type ISODate } from "./dates";
import type { CalEvent } from "./calendar";

/**
 * Turns iCal text into events for a date range: parses the feed, joins edited occurrences to their series
 * and expands recurring events. Shared by the owner's single feed (calendar.ts) and customers' pasted links.
 */

const MAX_OCCURRENCES_PER_EVENT = 20_000;

/** An all-day event; `endExclusive` is the day after the last day, as in iCal and Google. */
export function allDayEvent(id: string, title: string, location: string | null, startISO: ISODate, endExclusive: ISODate | null): CalEvent {
  let end = endExclusive ?? startISO;
  if (end <= startISO) end = addDays(startISO, 1);
  return { id, title, location, allDay: true, startISO, endISO: addDays(end, -1), startMin: 0, endMin: 1440 };
}

/** A timed event, between two instants, shown in `tz`. */
export function timedEvent(id: string, title: string, location: string | null, start: Date, end: Date | null, tz: string): CalEvent {
  const s = zoned(start, tz);
  const e = zoned(end ?? start, tz);
  let endISO = e.iso;
  let endMin = e.minutes;
  if (endMin === 0 && endISO > s.iso) {
    endISO = addDays(endISO, -1);
    endMin = 1440;
  }
  return { id, title, location, allDay: false, startISO: s.iso, endISO, startMin: s.minutes, endMin };
}

function toCalEvent(id: string, item: ICAL.Event, start: ICAL.Time, end: ICAL.Time, tz: string): CalEvent | null {
  const status = item.component.getFirstPropertyValue("status");
  if (typeof status === "string" && status.toUpperCase() === "CANCELLED") return null;
  const title = item.summary || "(no title)";
  const location = item.location || null;

  if (start.isDate) {
    const pad = (n: number) => String(n).padStart(2, "0");
    const startISO = `${start.year}-${pad(start.month)}-${pad(start.day)}`;
    return allDayEvent(id, title, location, startISO, end ? `${end.year}-${pad(end.month)}-${pad(end.day)}` : null);
  }
  return timedEvent(id, title, location, start.toJSDate(), end ? end.toJSDate() : null, tz);
}

/** Events of an iCal file, with edited occurrences attached to their series. Throws when the text is not iCal. */
export function parseIcs(text: string): ICAL.Event[] {
  const root = new ICAL.Component(ICAL.parse(text));
  // shortcut: time zone definitions register globally, so two feeds that define the same TZID differently share one.
  for (const tz of root.getAllSubcomponents("vtimezone")) {
    try { ICAL.TimezoneService.register(tz); } catch { /* a bad time zone only affects events that use it */ }
  }

  const masters = new Map<string, ICAL.Event>();
  const exceptions: ICAL.Event[] = [];
  for (const vevent of root.getAllSubcomponents("vevent")) {
    try {
      const ev = new ICAL.Event(vevent);
      if (!ev.uid) continue;
      if (ev.isRecurrenceException()) exceptions.push(ev);
      else masters.set(ev.uid, ev);
    } catch {
      // skip one malformed event, keep the rest
    }
  }
  for (const ex of exceptions) {
    const master = masters.get(ex.uid);
    if (master) master.relateException(ex);
    else masters.set(`${ex.uid}#${ex.recurrenceId.toString()}`, ex);
  }
  return [...masters.values()];
}

/** Events overlapping [fromISO, toISO] (inclusive), in `tz`, sorted by start. One bad event never drops the others. */
export function expandIcs(events: ICAL.Event[], fromISO: ISODate, toISO: ISODate, tz: string): CalEvent[] {
  // Pad the window by 2 days on each side to absorb timezone offsets, then filter exactly.
  const from = ICAL.Time.fromJSDate(new Date(parseISO(addDays(fromISO, -2)).getTime()), true);
  const to = ICAL.Time.fromJSDate(new Date(parseISO(addDays(toISO, 2)).getTime()), true);

  const out: CalEvent[] = [];
  const push = (ev: CalEvent | null) => {
    if (ev && ev.endISO >= fromISO && ev.startISO <= toISO) out.push(ev);
  };

  for (const ev of events) {
    try {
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
    } catch {
      // skip one malformed event
    }
  }
  out.sort((a, b) => (a.startISO === b.startISO ? a.startMin - b.startMin : a.startISO < b.startISO ? -1 : 1));
  return out;
}

/** Calendar name from X-WR-CALNAME, when the feed has one. */
export function icsCalendarName(text: string): string | null {
  try {
    const root = new ICAL.Component(ICAL.parse(text));
    const name = root.getFirstPropertyValue("x-wr-calname");
    return typeof name === "string" && name.trim() ? name.trim().slice(0, 80) : null;
  } catch {
    return null;
  }
}
