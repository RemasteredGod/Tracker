import Link from "next/link";
import { initFormat } from "@/lib/format";
import { IconChevronLeft, IconChevronRight, IconLock } from "@/components/icons";
import { Diamond } from "@/components/diamond";
import { CalendarAddSheet } from "./calendar-add";
import { SetupNotice } from "@/components/setup-notice";
import { btn, Page } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { eventOnDay, getCalendarEvents } from "@/lib/calendar";
import {
  addDays, addMonths, appTimeZone, dayOfMonth, formatClock, formatDayMonth, formatMonthYear,
  formatShortDate, MONTHS_SHORT, parseISO, parseTime, startOfMonth, startOfWeek, WEEKDAYS_SHORT, weekdayIndex, zoned,
  type ISODate,
} from "@/lib/dates";
import { occurrencesBetween } from "@/lib/recurrence";
import { SetupError, db, must } from "@/lib/supabase";
import type { TaskRow } from "@/lib/types";
import { cancelBooking } from "@/app/booking-actions";

export const metadata = { title: "Calendar - Yearlong" };

const VIEWS = ["month", "week", "day", "agenda"] as const;
type View = (typeof VIEWS)[number];

interface Item {
  key: string;
  kind: "task" | "event" | "booking";
  title: string;
  start: number; // minutes
  end: number;
  allDay: boolean;
  done: boolean;
  location: string | null;
  href?: string;
  /** A future repeat of a recurring task (not saved yet). */
  ghost?: boolean;
}

type CalTask = TaskRow & { ghost?: boolean };

/** A slot booked by a visitor on the public page. */
interface OwnerBooking {
  id: string;
  date: ISODate;
  start_min: number;
  end_min: number;
  name: string;
  email: string;
  note: string | null;
  ip: string;
  created_at: string;
}

function BookingList({ bookings }: { bookings: OwnerBooking[] }) {
  return (
    <section id="bookings" aria-label="Upcoming bookings" className="flex scroll-mt-4 flex-col rounded-2xl bg-card px-4 py-3">
      <h2 className="flex items-center gap-2 pb-1 text-[17px] font-bold">
        <span className="size-2 rounded-[2px] bg-accent" />
        Upcoming bookings
      </h2>
      {bookings.length ? (
        bookings.map((b, idx) => (
          <div key={b.id} className={`flex flex-wrap items-center gap-x-3 gap-y-1 py-2.5 ${idx < bookings.length - 1 ? "border-b border-rule" : ""}`}>
            <span className="w-[150px] shrink-0 font-mono text-xs text-muted">
              {formatShortDate(b.date)} · {formatClock(b.start_min)}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate">
                {b.name} · <a href={`mailto:${b.email}`} className="text-accent hover:text-accent-hover">{b.email}</a>
              </span>
              {b.note && <span className="break-words text-xs text-muted">{b.note}</span>}
              <span className="font-mono text-[10px] text-dim">IP {b.ip}</span>
            </div>
            <form action={cancelBooking}>
              <input type="hidden" name="id" value={b.id} />
              <button type="submit" className={`${btn.danger} h-8 px-2.5 text-xs`}>Cancel</button>
            </form>
          </div>
        ))
      ) : (
        <p className="py-2 text-[13px] text-dim">No upcoming bookings.</p>
      )}
    </section>
  );
}

const HOUR_PX = 48;

function itemsByDay(days: ISODate[], events: Awaited<ReturnType<typeof getCalendarEvents>>["events"], tasks: CalTask[], bookings: OwnerBooking[] = []) {
  const map = new Map<ISODate, Item[]>();
  for (const d of days) {
    const items: Item[] = [];
    for (const ev of events) {
      const span = eventOnDay(ev, d);
      if (!span) continue;
      const allDay = ev.allDay || (span.start === 0 && span.end === 1440);
      items.push({ key: `${ev.id}:${d}`, kind: "event", title: ev.title, start: span.start, end: span.end, allDay, done: false, location: ev.location });
    }
    for (const t of tasks) {
      if (t.due_date !== d) continue;
      const m = parseTime(t.due_time);
      items.push({
        key: t.ghost ? `${t.id}:${d}` : t.id, kind: "task", title: t.title, start: m ?? 0, end: (m ?? 0) + 30, allDay: m === null,
        done: t.status === "done", location: null, href: `/tasks?task=${t.id}`, ghost: t.ghost,
      });
    }
    for (const b of bookings) {
      if (b.date !== d) continue;
      items.push({ key: `booking:${b.id}`, kind: "booking", title: `Booked: ${b.name}`, start: b.start_min, end: b.end_min, allDay: false, done: false, location: b.email, href: "#bookings" });
    }
    items.sort((a, b) => Number(b.allDay) - Number(a.allDay) || a.start - b.start);
    map.set(d, items);
  }
  return map;
}

/** Assign side-by-side lanes to overlapping timed items. */
function layoutLanes(items: Item[]): (Item & { lane: number; lanes: number })[] {
  const timed = items.filter((i) => !i.allDay).sort((a, b) => a.start - b.start || b.end - a.end);
  const out: (Item & { lane: number; lanes: number })[] = [];
  let cluster: (Item & { lane: number; lanes: number })[] = [];
  let clusterEnd = -1;
  const flush = () => {
    const lanes = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) c.lanes = lanes;
    out.push(...cluster);
    cluster = [];
  };
  for (const it of timed) {
    const end = Math.max(it.end, it.start + 20);
    if (it.start >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((c) => Math.max(c.end, c.start + 20) > it.start).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ ...it, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, end);
  }
  if (cluster.length) flush();
  return out;
}

function Swatch({ item }: { item: Item }) {
  if (item.kind === "task") return <Diamond size={14} done={item.done} dashed={!!item.ghost} color={item.done ? undefined : item.ghost ? "var(--color-ghost)" : "var(--color-dim)"} />;
  return <span className={`size-[8px] shrink-0 rounded-[2px] ${item.kind === "event" ? "bg-gcal" : "bg-accent"}`} />;
}

function ItemTitle({ item, className = "" }: { item: Item; className?: string }) {
  const text = <span className={`truncate ${item.done ? "line-through opacity-60" : item.ghost ? "text-muted" : ""}`}>{item.title}</span>;
  return item.href ? (
    <Link href={item.href} className={`flex min-w-0 items-center gap-1.5 hover:text-accent-hover ${className}`}>
      <Swatch item={item} />
      {text}
    </Link>
  ) : (
    <span className={`flex min-w-0 items-center gap-1.5 ${className}`}>
      <Swatch item={item} />
      {text}
    </span>
  );
}

type AddHref = (date: ISODate, time?: string) => string;

function TimeGrid({ days, items, today, nowMin, addHref }: { days: ISODate[]; items: Map<ISODate, Item[]>; today: ISODate; nowMin: number; addHref: AddHref }) {
  const all = days.flatMap((d) => items.get(d) ?? []).filter((i) => !i.allDay);
  const first = Math.min(7, ...all.map((i) => Math.floor(i.start / 60)));
  const last = Math.max(22, ...all.map((i) => Math.ceil(i.end / 60)));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const y = (m: number) => ((m - first * 60) / 60) * HOUR_PX;
  const cols = `52px repeat(${days.length}, minmax(${days.length > 1 ? 110 : 200}px, 1fr))`;

  return (
    <div className="overflow-x-auto">
      <div className="min-w-fit">
        {/* Day headers */}
        <div className="sticky top-0 z-10 grid border-b border-edge bg-bg" style={{ gridTemplateColumns: cols }}>
          <span />
          {days.map((d) => (
            <Link key={d} href={`/calendar?view=day&date=${d}`} className={`flex items-center justify-center gap-1.5 px-2 py-2.5 text-[15px] ${d === today ? "font-bold text-accent" : "text-muted hover:text-ink"}`}>
              <span>{WEEKDAYS_SHORT[weekdayIndex(d)]}</span>
              <span className={`font-mono ${d === today ? "rounded-lg bg-accent px-2 py-0.5 font-bold text-accent-ink" : "font-semibold text-ink"}`}>{dayOfMonth(d)}</span>
            </Link>
          ))}
        </div>
        {/* All-day row */}
        <div className="grid border-b border-edge" style={{ gridTemplateColumns: cols }}>
          <span className="px-2 py-2 text-[12px] text-dim">all day</span>
          {days.map((d) => (
            <div key={d} className="flex min-w-0 flex-col gap-1 border-l border-rule p-1.5 text-xs">
              {(items.get(d) ?? []).filter((i) => i.allDay).map((i) => (
                <div key={i.key} className={`rounded-lg px-1.5 py-1 ${i.kind === "event" ? "bg-gcal/16" : "border border-edge-2"} ${i.kind === "task" && !i.done && d < today ? "border-accent/40 bg-accent-soft" : ""}`}>
                  <ItemTitle item={i} />
                </div>
              ))}
            </div>
          ))}
        </div>
        {/* Hours */}
        <div className="grid" style={{ gridTemplateColumns: cols }}>
          <div className="relative" style={{ height: hours.length * HOUR_PX }}>
            {hours.map((h) => (
              <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-[12px] text-dim" style={{ top: (h - first) * HOUR_PX }}>
                {h === first ? "" : `${String(h).padStart(2, "0")}:00`}
              </span>
            ))}
          </div>
          {days.map((d) => (
            <div key={d} aria-label={`${formatShortDate(d)}${d === today ? ", today" : ""}`} className={`relative border-l border-rule ${d === today ? "bg-accent/[0.06]" : ""}`} style={{ height: hours.length * HOUR_PX }}>
              {hours.map((h) => (
                <div key={h} className="absolute inset-x-0 border-t border-rule" style={{ top: (h - first) * HOUR_PX }} />
              ))}
              {/* Click an empty half hour to add a task there. */}
              {hours.flatMap((h) =>
                [0, 30].map((m) => {
                  const t = `${String(h).padStart(2, "0")}:${m ? "30" : "00"}`;
                  return (
                    <Link
                      key={t}
                      href={addHref(d, t)}
                      scroll={false}
                      aria-label={`Add task ${formatShortDate(d)} at ${t}`}
                      className="group/slot absolute inset-x-0 flex items-start px-2 pt-0.5 hover:bg-accent/[0.06]"
                      style={{ top: (h - first) * HOUR_PX + (m ? HOUR_PX / 2 : 0), height: HOUR_PX / 2 }}
                    >
                      <span className="hidden font-mono text-[10px] text-accent group-hover/slot:inline">+ {t}</span>
                    </Link>
                  );
                }),
              )}
              {layoutLanes(items.get(d) ?? []).map((i) => {
                const top = y(i.start);
                const height = Math.max(22, y(i.end) - top - 2);
                const style = { top: top + 1, height, left: `calc(${(i.lane / i.lanes) * 100}% + 3px)`, width: `calc(${100 / i.lanes}% - 6px)` };
                const cls = `absolute overflow-hidden rounded-lg px-2 py-1 text-[13px] ${
                  i.kind === "event" ? "bg-gcal/14 text-ink" : i.kind === "booking" ? "bg-accent text-accent-ink" : i.ghost ? "border border-dashed border-edge-2 bg-bg/60 text-muted" : "border border-edge-2 bg-bg"
                } ${i.done || (d < today || (d === today && i.end <= nowMin)) ? "opacity-60" : ""}`;
                const body = (
                  <>
                    <span className={`block truncate font-medium ${i.done ? "line-through" : ""}`}>{i.title}</span>
                    {height >= 38 && (
                      <span className={`block truncate font-mono text-[11px] ${i.kind === "event" ? "text-gcal" : "text-muted"}`}>
                        {formatClock(i.start)}{i.kind !== "task" ? ` – ${formatClock(i.end)}` : ""}{i.location ? ` · ${i.location}` : ""}
                      </span>
                    )}
                  </>
                );
                return i.href ? (
                  <Link key={i.key} href={i.href} className={`${cls} hover:border-accent`} style={style}>{body}</Link>
                ) : (
                  <div key={i.key} className={cls} style={style} title={i.title}>{body}</div>
                );
              })}
              {d === today && nowMin >= first * 60 && nowMin <= last * 60 && (
                <div className="absolute inset-x-0 z-[1] flex items-center" style={{ top: y(nowMin) }}>
                  <span className="-ml-1 size-2 rounded-full bg-accent" />
                  <span className="h-[1.5px] flex-1 bg-accent" />
                </div>
              )}
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}

function MonthGrid({ anchor, items, today, addHref }: { anchor: ISODate; items: Map<ISODate, Item[]>; today: ISODate; addHref: AddHref }) {
  const start = startOfWeek(startOfMonth(anchor));
  const days = Array.from({ length: 42 }, (_, i) => addDays(start, i));
  const month = anchor.slice(0, 7);
  return (
    <div className="overflow-hidden">
      <div className="grid grid-cols-7 border-b border-edge">
        {WEEKDAYS_SHORT.map((d) => (
          <span key={d} className="px-2 py-2 text-[13px] font-semibold text-dim">{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, idx) => {
          const list = items.get(d) ?? [];
          const shown = list.slice(0, 3);
          return (
            <div key={d} className={`group/day relative flex min-h-16 min-w-0 flex-col gap-0.5 p-1 sm:min-h-28 sm:p-1.5 ${idx % 7 ? "border-l border-rule" : ""} ${idx >= 7 ? "border-t border-rule" : ""} ${d.slice(0, 7) === month ? "" : "opacity-40"}`}>
              {/* Empty space in the cell adds a task on that day (phones: opens the day). */}
              <Link href={addHref(d)} scroll={false} aria-label={`Add task on ${formatShortDate(d)}`} className="absolute inset-0 hidden hover:bg-accent/[0.04] sm:block" />
              <Link href={`/calendar?view=day&date=${d}`} aria-hidden className="absolute inset-0 sm:hidden" tabIndex={-1} />
              <div className="pointer-events-none relative flex items-center justify-between">
                <Link
                  href={`/calendar?view=day&date=${d}`}
                  className={`pointer-events-auto flex size-6 items-center justify-center rounded-lg font-mono text-[13px] ${d === today ? "bg-accent font-bold text-accent-ink" : "text-muted hover:bg-raised"}`}
                >
                  {dayOfMonth(d)}
                </Link>
                <span aria-hidden className="hidden pr-1 text-sm leading-none text-accent sm:group-hover/day:inline">+</span>
              </div>
              {/* Phone: dots only */}
              <div className="pointer-events-none relative flex flex-wrap gap-0.5 px-1 sm:hidden">
                {list.slice(0, 4).map((i) => (
                  <span key={i.key} className={`size-1.5 rounded-full ${i.kind === "event" ? "bg-gcal" : i.kind === "booking" ? "bg-accent" : "bg-accent"}`} />
                ))}
              </div>
              <div className="pointer-events-none relative hidden flex-col gap-0.5 text-[11px] sm:flex">
                {shown.map((i) => (
                  <ItemTitle key={i.key} item={i} className="pointer-events-auto rounded px-1 py-0.5 hover:bg-raised" />
                ))}
                {list.length > 3 && (
                  <Link href={`/calendar?view=day&date=${d}`} className="pointer-events-auto self-start px-1 text-dim hover:text-ink">+{list.length - 3} more</Link>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}

function AgendaList({ days, items, today, nowMin }: { days: ISODate[]; items: Map<ISODate, Item[]>; today: ISODate; nowMin: number }) {
  const withItems = days.filter((d) => (items.get(d) ?? []).length || d === today);
  return (
    <div className="flex flex-col gap-4">
      {withItems.map((d) => {
        const list = items.get(d) ?? [];
        return (
          <section key={d} aria-label={formatShortDate(d)} className="flex flex-col">
            <h2 className={`pb-1 text-[17px] font-bold ${d === today ? "text-accent" : ""}`}>
              {d === today ? "Today · " : d === addDays(today, 1) ? "Tomorrow · " : ""}{formatShortDate(d)}
            </h2>
            {list.length ? (
              list.map((i, idx) => {
                const past = d < today || (d === today && !i.allDay && i.end <= nowMin);
                return (
                  <div key={i.key} className={`flex min-h-11 items-center gap-3 ${idx < list.length - 1 ? "border-b border-rule" : ""} ${past || i.done ? "opacity-55" : ""}`}>
                    <span className={`w-[104px] shrink-0 font-mono text-[13px] sm:w-[150px] ${i.kind === "event" ? "text-gcal" : "text-muted"}`}>
                      {i.allDay ? (i.kind === "task" ? "Any time" : "All day") : i.kind !== "task" ? `${formatClock(i.start)} – ${formatClock(i.end)}` : formatClock(i.start)}
                    </span>
                    <ItemTitle item={i} className="flex-1" />
                    {i.location && <span className="hidden truncate text-xs text-dim sm:inline">{i.location}</span>}
                  </div>
                );
              })
            ) : (
              <p className="py-2 text-[13px] text-dim">Nothing scheduled.</p>
            )}
          </section>
        );
      })}
    </div>
  );
}

export default async function CalendarPage({ searchParams }: { searchParams: Promise<{ view?: string; date?: string; add?: string; at?: string }> }) {
  await initFormat();
  await requireSession();
  const params = await searchParams;
  const tz = appTimeZone();
  const now = zoned(new Date(), tz);
  const today = now.iso;
  const explicitView = VIEWS.includes(params.view as View) ? (params.view as View) : null;
  const view: View = explicitView ?? "week";
  const date = params.date && /^\d{4}-\d{2}-\d{2}$/.test(params.date) && !Number.isNaN(parseISO(params.date).getTime()) ? params.date : today;

  // Range to load: covers the view, plus the phone agenda (14 days from date).
  const weekStart = startOfWeek(date);
  let from: ISODate, to: ISODate, title: string, prev: ISODate, next: ISODate;
  if (view === "month") {
    from = startOfWeek(startOfMonth(date));
    to = addDays(from, 41);
    title = formatMonthYear(date);
    prev = addMonths(startOfMonth(date), -1);
    next = addMonths(startOfMonth(date), 1);
  } else if (view === "day") {
    from = date;
    to = date;
    title = formatShortDate(date) + ` ${date.slice(0, 4)}`;
    prev = addDays(date, -1);
    next = addDays(date, 1);
  } else if (view === "agenda") {
    from = date;
    to = addDays(date, 13);
    title = `${formatDayMonth(from)} – ${formatDayMonth(to)} ${to.slice(0, 4)}`;
    prev = addDays(date, -14);
    next = addDays(date, 14);
  } else {
    from = weekStart;
    to = addDays(weekStart, 6);
    const sameMonth = from.slice(5, 7) === to.slice(5, 7);
    title = sameMonth
      ? `${dayOfMonth(from)} – ${dayOfMonth(to)} ${MONTHS_SHORT[Number(to.slice(5, 7)) - 1]} ${to.slice(0, 4)}`
      : `${formatDayMonth(from)} – ${formatDayMonth(to)} ${to.slice(0, 4)}`;
    prev = addDays(date, -7);
    next = addDays(date, 7);
  }
  const loadFrom = from < date ? from : date;
  const loadTo = to > addDays(date, 13) ? to : addDays(date, 13);

  let tasks: CalTask[];
  try {
    tasks = must<TaskRow[]>(
      await db().from("tasks").select("id,title,due_date,due_time,priority,status,tags,goal_id,recurrence,completed_at")
        .is("parent_id", null).gte("due_date", loadFrom).lte("due_date", loadTo),
    );
  } catch (err) {
    if (err instanceof SetupError) return <SetupNotice message={err.message} />;
    throw err;
  }
  // Upcoming repeats: open recurring tasks dated before the end of the range.
  let series: TaskRow[] = [];
  try {
    series = must<TaskRow[]>(
      await db().from("tasks").select("id,title,due_date,due_time,priority,status,tags,goal_id,recurrence,completed_at")
        .is("parent_id", null).not("recurrence", "is", null).neq("status", "done").lte("due_date", loadTo),
    );
  } catch {}
  const ghosts: CalTask[] = series.flatMap((t) =>
    t.recurrence && t.due_date
      ? occurrencesBetween(t.recurrence, t.due_date, loadFrom, loadTo).map((d) => ({ ...t, due_date: d, ghost: true }))
      : [],
  );
  tasks = [...tasks, ...ghosts];
  const { events, status } = await getCalendarEvents(loadFrom, loadTo, tz);

  // Visitor bookings: those in range for the grid, plus every upcoming one for the list.
  let bookings: OwnerBooking[] = [];
  try {
    const start = loadFrom < today ? loadFrom : today;
    bookings = must<OwnerBooking[]>(
      await db().from("bookings").select("id,date,start_min,end_min,name,email,note,ip,created_at")
        .eq("status", "booked").gte("date", start).order("date").order("start_min"),
    );
  } catch {} // Table not created yet: no bookings.
  const upcoming = bookings.filter((b) => b.date > today || (b.date === today && b.end_min > now.minutes));

  const allDays: ISODate[] = [];
  for (let d = loadFrom; d <= loadTo; d = addDays(d, 1)) allDays.push(d);
  const items = itemsByDay(allDays, events, tasks, bookings);

  const viewDays: ISODate[] = [];
  for (let d = from; d <= to; d = addDays(d, 1)) viewDays.push(d);
  const phoneDays = Array.from({ length: 14 }, (_, i) => addDays(date, i));
  const strip = Array.from({ length: 7 }, (_, i) => addDays(weekStart, i));
  const href = (o: { view?: View; date?: string }) => {
    const p = new URLSearchParams();
    const v = o.view ?? explicitView;
    if (v) p.set("view", v);
    const d = o.date ?? params.date;
    if (d && d !== today) p.set("date", d);
    return `/calendar${p.size ? `?${p}` : ""}`;
  };
  const addHref = (d: ISODate, t?: string) => {
    const base = href({});
    const q = new URLSearchParams({ add: d, ...(t ? { at: t } : {}) });
    return `${base}${base.includes("?") ? "&" : "?"}${q}`;
  };
  const addDate = params.add && /^\d{4}-\d{2}-\d{2}$/.test(params.add) ? params.add : null;
  const addTime = addDate && params.at && /^([01]\d|2[0-3]):[0-5]\d$/.test(params.at) ? params.at : null;

  const footnote = !status.configured && !status.error ? null : (
    <p className={`flex items-center gap-1.5 text-[12px] ${status.error ? "text-warn-ink" : "text-dim"}`}>
      <IconLock size={12} />
      {!status.configured
        ? "Google Calendar isn’t connected · set GOOGLE_CALENDAR_ICS_URL"
        : status.error ?? `Google events come from your iCal link and can’t be edited here · synced ${status.syncedMinutesAgo ? `${status.syncedMinutesAgo} min ago` : "just now"}`}
    </p>
  );

  const content = (v: View) =>
    v === "month" ? (
      <MonthGrid anchor={date} items={items} today={today} addHref={addHref} />
    ) : v === "agenda" ? (
      <AgendaList days={viewDays} items={items} today={today} nowMin={now.minutes} />
    ) : (
      <TimeGrid days={viewDays} items={items} today={today} nowMin={now.minutes} addHref={addHref} />
    );

  return (
    <Page>
      <header className="flex flex-wrap items-center gap-x-4 gap-y-3">
        <h1 className="mr-auto text-[30px] leading-[1.05] font-bold sm:text-[36px]" style={{ fontStretch: "112%" }}>
          {title.replace(/ (\d{4})$/, "")}{" "}
          <span className="text-dim">{title.match(/(\d{4})$/)?.[1] ?? ""}</span>
        </h1>
        <div className="hidden items-center gap-4 text-[14px] text-muted lg:flex">
          <span className="flex items-center gap-1.5"><Diamond size={14} />Tasks</span>
          {status.configured && <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-gcal" />Google, read-only</span>}
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-accent" />Bookings</span>
        </div>
        <div className="flex items-center gap-1.5">
          <Link href={href({ date: today })} className="flex h-11 items-center rounded-xl border border-edge-2 px-4 font-bold hover:bg-raised">Today</Link>
          <Link href={href({ date: prev })} aria-label="Previous" className="flex size-11 items-center justify-center rounded-xl border border-edge-2 hover:bg-raised"><IconChevronLeft size={18} /></Link>
          <Link href={href({ date: next })} aria-label="Next" className="flex size-11 items-center justify-center rounded-xl border border-edge-2 hover:bg-raised"><IconChevronRight size={18} /></Link>
        </div>
        <div role="tablist" aria-label="Calendar views" className="flex rounded-[10px] bg-card p-1">
          {(["agenda", "day", "week", "month"] as const).map((v) => {
            const active = (explicitView ?? "week") === v;
            return (
              <Link key={v} role="tab" aria-selected={active} href={href({ view: v })} className={`flex h-9 items-center rounded-lg px-3.5 text-[14px] font-semibold ${active ? "bg-active text-ink" : "text-muted hover:text-ink"}`}>
                {v[0].toUpperCase() + v.slice(1)}
              </Link>
            );
          })}
        </div>
      </header>

      {explicitView ? (
        content(view)
      ) : (
        <>
          {/* Phones default to a day strip + agenda; larger screens to the week grid. */}
          <div className="flex flex-col gap-4 sm:hidden">
            <div className="grid grid-cols-7 gap-1">
              {strip.map((d) => (
                <Link
                  key={d}
                  href={href({ date: d })}
                  aria-label={formatShortDate(d)}
                  aria-current={d === date ? "date" : undefined}
                  className={`flex flex-col items-center gap-0.5 rounded-xl py-2 text-[12px] font-semibold ${d === date ? "bg-accent text-accent-ink" : d === today ? "text-accent" : "text-muted"}`}
                >
                  {WEEKDAYS_SHORT[weekdayIndex(d)]}
                  <span className="font-mono text-sm font-semibold">{dayOfMonth(d)}</span>
                </Link>
              ))}
            </div>
            <AgendaList days={phoneDays} items={items} today={today} nowMin={now.minutes} />
          </div>
          <div className="hidden sm:block">{content("week")}</div>
        </>
      )}

      {footnote}
      <BookingList bookings={upcoming} />
      {addDate && <CalendarAddSheet key={`${addDate}${addTime}`} date={addDate} time={addTime} closeHref={href({})} />}
    </Page>
  );
}

