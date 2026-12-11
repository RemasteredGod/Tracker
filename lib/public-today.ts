import "server-only";
import { bookingHours, freeSlots, nowInApp, SLOT_MIN, type Interval } from "./booking";
import { eventOnDay, getCalendarEvents } from "./calendar";
import { formatLongDate, formatTimeOfDay, parseTime, type ISODate } from "./dates";
import { occurrencesBetween } from "./recurrence";
import { must } from "./supabase";
import { ownerCtx, ownerDb } from "./tenant";
import type { Priority } from "./types";

/*
 * Data for the public landing page that signed-out visitors see at "/".
 * It deliberately reads only what is shown: title, time, priority and
 * done/not done for the day's top-level tasks, plus a count of overdue ones.
 * Google Calendar events and bookings are reduced to anonymous time ranges
 * ("Busy" / "Booked"). Notes, tags, goals, subtasks, habits, event titles and
 * visitor details are never sent.
 */

export interface PublicTask {
  id: string;
  title: string;
  time: string | null;
  /** Minutes since midnight, or null for "any time". */
  start: number | null;
  priority: Priority;
  done: boolean;
  /** A future repeat of a recurring task. */
  repeat: boolean;
}

export interface PublicDay {
  date: ISODate;
  today: ISODate;
  nowMin: number;
  dateLabel: string;
  name: string | null;
  tasks: PublicTask[];
  done: number;
  pending: number;
  overdue: number;
  /** Timed Google Calendar events, without titles. */
  busy: Interval[];
  /** True when the day has an all-day Google event. */
  busyAllDay: boolean;
  booked: Interval[];
  /** Free slot start minutes (empty when booking is off or the day is full). */
  slots: number[];
  /** False when booking is switched off or the bookings table is missing. */
  bookingOpen: boolean;
}

const RANK = { high: 0, med: 1, low: 2 } as const;

type Row = { id: string; title: string; due_date: string; due_time: string | null; priority: Priority; status: string; recurrence: string | null };

/** What blocks a slot: timed tasks (counted as 30 min), timed events and bookings. */
function blockers(tasks: PublicTask[], busy: Interval[], booked: Interval[] | null): Interval[] {
  return [
    ...tasks.flatMap((t) => (t.start === null ? [] : [{ start: t.start, end: t.start + SLOT_MIN }])),
    ...busy,
    ...(booked ?? []),
  ];
}

/** Everything that blocks a slot on `day`; bookingsOk is false when the bookings table is missing. */
export async function busyIntervals(day: ISODate): Promise<{ intervals: Interval[]; bookingsOk: boolean }> {
  const [tasks, events, bookings] = await Promise.all([dayTasks(day), dayEvents(day), dayBookings(day)]);
  return { intervals: blockers(tasks, events.busy, bookings), bookingsOk: bookings !== null };
}

async function dayTasks(day: ISODate): Promise<PublicTask[]> {
  const sb = ownerDb();
  const cols = "id,title,due_date,due_time,priority,status,recurrence";
  const [rows, series] = await Promise.all([
    sb.from("tasks").select(cols).is("parent_id", null).eq("due_date", day).then(must<Row[]>),
    // Future repeats of open recurring tasks (same rule as the owner's calendar).
    sb.from("tasks").select(cols).is("parent_id", null).not("recurrence", "is", null).neq("status", "done").lt("due_date", day)
      .then((r) => (r.error ? [] : (r.data as Row[]))),
  ]);
  const ghosts = series
    .filter((t) => t.recurrence && occurrencesBetween(t.recurrence, t.due_date, day, day).length > 0)
    .map((t) => ({ ...t, repeat: true }));

  return [...rows.map((t) => ({ ...t, repeat: false })), ...ghosts]
    .map((t) => ({ t, min: parseTime(t.due_time) }))
    .sort((a, b) => {
      const ad = a.t.status === "done", bd = b.t.status === "done";
      if (ad !== bd) return ad ? 1 : -1;
      if (a.min !== b.min) return a.min === null ? 1 : b.min === null ? -1 : a.min - b.min;
      return RANK[a.t.priority] - RANK[b.t.priority];
    })
    .map(({ t, min }) => ({
      id: t.repeat ? `${t.id}:${day}` : t.id,
      title: t.title,
      time: min !== null ? formatTimeOfDay(t.due_time!) : null,
      start: min,
      priority: t.priority,
      done: !t.repeat && t.status === "done",
      repeat: t.repeat,
    }));
}

async function dayEvents(day: ISODate): Promise<{ busy: Interval[]; allDay: boolean }> {
  const { events } = await getCalendarEvents(day, day, ownerCtx().timeZone, { owner: true });
  const busy: Interval[] = [];
  let allDay = false;
  for (const ev of events) {
    const span = eventOnDay(ev, day);
    if (!span) continue;
    // All-day events (holidays, birthdays, OOO markers) don't block slots.
    if (ev.allDay || (span.start === 0 && span.end === 1440)) allDay = true;
    else busy.push(span);
  }
  return { busy, allDay };
}

/** Booked intervals, or null when the bookings table isn't there. */
async function dayBookings(day: ISODate): Promise<Interval[] | null> {
  try {
    const rows = must<{ start_min: number; end_min: number }[]>(
      await ownerDb().from("bookings").select("start_min,end_min").eq("date", day).eq("status", "booked"),
    );
    return rows.map((r) => ({ start: r.start_min, end: r.end_min }));
  } catch {
    return null;
  }
}

export async function loadPublicDay(day: ISODate): Promise<PublicDay> {
  const { today, nowMin } = nowInApp();
  const sb = ownerDb();

  const [tasks, events, bookings, overdue] = await Promise.all([
    dayTasks(day),
    dayEvents(day),
    dayBookings(day),
    day === today
      ? sb.from("tasks").select("id", { count: "exact", head: true }).is("parent_id", null).neq("status", "done").lt("due_date", today)
      : Promise.resolve({ count: 0 }),
  ]);

  const bookingOpen = bookings !== null && bookingHours() !== null;
  const done = tasks.filter((t) => t.done).length;

  return {
    date: day,
    today,
    nowMin,
    dateLabel: formatLongDate(day),
    // Only the display name; never fall back to APP_USER_ID (the login ID).
    name: process.env.APP_DISPLAY_NAME?.trim() || null,
    tasks,
    done,
    pending: tasks.length - done,
    overdue: overdue.count ?? 0,
    busy: events.busy,
    busyAllDay: events.allDay,
    booked: bookings ?? [],
    slots: bookingOpen ? freeSlots(day, today, nowMin, blockers(tasks, events.busy, bookings)) : [],
    bookingOpen,
  };
}
