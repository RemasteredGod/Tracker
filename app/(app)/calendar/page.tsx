import Link from "next/link";
import { initFormat } from "@/lib/format";
import { IconChevronLeft, IconChevronRight, IconLock } from "@/components/icons";
import { Diamond } from "@/components/diamond";
import { CalendarAddSheet } from "./calendar-add";
import { SetupNotice } from "@/components/setup-notice";
import { btn, Page, TabLinks } from "@/components/ui";
import { requireSession } from "@/lib/auth";
import { eventOnDay, getCalendarEvents } from "@/lib/calendar";
import {
  addDays, addMonths, appTimeZone, dayOfMonth, formatClock, formatMonthYear,
  formatShortDate, parseISO, parseTime, startOfMonth, startOfWeek, WEEKDAYS_SHORT, weekdayIndex, zoned,
  type ISODate,
} from "@/lib/dates";
import { occurrencesBetween } from "@/lib/recurrence";
import { SetupError, must } from "@/lib/supabase";
import { udb } from "@/lib/tenant";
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
  /** Open task that is overdue or high priority: drawn in track red. */
  urgent?: boolean;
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

/** Uppercase card heading, as on the Tasks page. */
const groupHead = "flex items-center gap-2 px-4 py-2.5 text-[12.5px] font-extrabold tracking-[.08em] uppercase";

function BookingList({ bookings }: { bookings: OwnerBooking[] }) {
  return (
    <section id="bookings" aria-labelledby="bookings-title" className="flex scroll-mt-4 flex-col overflow-hidden rounded-xl border border-edge bg-card">
      <h2 id="bookings-title" className={`${groupHead} text-muted`}>
        <span className="size-2.5 rounded-[3px] bg-solid" />
        Upcoming bookings
        <span className="ml-auto tracking-normal">{bookings.length}</span>
      </h2>
      {bookings.length ? (
        bookings.map((b) => (
          <div key={b.id} className="flex flex-wrap items-center gap-x-3 gap-y-1 border-t border-rule px-4 py-2.5">
            <span className="w-[150px] shrink-0 text-[13px] font-bold text-muted">
              {formatShortDate(b.date)} · {formatClock(b.start_min)}
            </span>
            <div className="flex min-w-0 flex-1 flex-col">
              <span className="truncate font-semibold">
                {b.name} · <a href={`mailto:${b.email}`} className="font-normal text-blue hover:underline">{b.email}</a>
              </span>
              {b.note && <span className="break-words text-[13px] text-dim">{b.note}</span>}
              <span className="text-[11px] text-dim">IP {b.ip}</span>
            </div>
            <form action={cancelBooking}>
              <input type="hidden" name="id" value={b.id} />
              <button type="submit" className={`${btn.danger} h-8 px-2.5 text-xs`}>Cancel</button>
            </form>
          </div>
        ))
      ) : (
        <p className="border-t border-rule px-4 py-3 text-[13px] text-dim">No upcoming bookings.</p>
      )}
    </section>
  );
}

const HOUR_PX = 48;

function itemsByDay(days: ISODate[], today: ISODate, events: Awaited<ReturnType<typeof getCalendarEvents>>["events"], tasks: CalTask[], bookings: OwnerBooking[] = []) {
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
        urgent: !t.ghost && t.status !== "done" && (t.priority === "high" || d < today),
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

/** Block look: tasks outlined in ink (track red when overdue or high), Google events corral blue, bookings solid ink. */
function blockClass(i: Item) {
  if (i.kind === "event") return "bg-blue-soft text-ink shadow-[inset_3px_0_0_var(--color-blue)]";
  if (i.kind === "booking") return "bg-solid text-solid-ink";
  if (i.ghost) return "border-[1.5px] border-dashed border-edge-2 bg-card text-muted";
  if (i.done) return "bg-raised text-dim shadow-[inset_0_0_0_1.5px_var(--color-edge)]";
  if (i.urgent) return "bg-accent-soft text-ink shadow-[inset_0_0_0_1.5px_var(--color-accent)]";
  return "bg-card text-ink shadow-[inset_0_0_0_1.5px_var(--color-ink)]";
}

function Swatch({ item }: { item: Item }) {
  if (item.kind === "task")
    return <Diamond size={14} done={item.done} dashed={!!item.ghost} color={item.done ? undefined : item.ghost ? "var(--color-ghost)" : item.urgent ? "var(--color-accent)" : "var(--color-ink)"} />;
  return <span className={`size-2.5 shrink-0 rounded-[3px] ${item.kind === "event" ? "bg-blue" : "bg-solid"}`} />;
}

function ItemTitle({ item, className = "" }: { item: Item; className?: string }) {
  const text = <span className={`truncate ${item.done ? "text-dim line-through" : item.ghost ? "text-muted" : ""}`}>{item.title}</span>;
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

  const showNow = days.includes(today) && nowMin >= first * 60 && nowMin <= last * 60;

  return (
    <div className="overflow-x-auto rounded-xl border border-edge bg-card">
      <div className="min-w-fit">
        {/* Day headers */}
        <div className="sticky top-0 z-10 grid border-b border-rule bg-card" style={{ gridTemplateColumns: cols }}>
          <span />
          {days.map((d) => (
            <Link
              key={d}
              href={`/calendar?view=day&date=${d}`}
              aria-current={d === today ? "date" : undefined}
              className="flex items-baseline justify-between gap-1.5 border-l border-rule px-3 py-2.5 hover:bg-raised"
            >
              <span className={`text-[13px] font-bold tracking-[.06em] uppercase ${d === today ? "text-accent" : "text-dim"}`}>{WEEKDAYS_SHORT[weekdayIndex(d)]}</span>
              <span className={`font-cond text-[28px] leading-none ${d === today ? "text-accent" : "text-ink"}`}>{dayOfMonth(d)}</span>
            </Link>
          ))}
        </div>
        {/* All-day row */}
        <div className="grid border-b border-rule bg-raised" style={{ gridTemplateColumns: cols }}>
          <span className="px-2 py-2 text-right text-[11px] font-bold tracking-[.06em] text-dim uppercase">No time</span>
          {days.map((d) => (
            <div key={d} className="flex min-w-0 flex-col gap-1 border-l border-rule p-1.5 text-[13px]">
              {(items.get(d) ?? []).filter((i) => i.allDay).map((i) => (
                <div key={i.key} className={`rounded-lg px-2 py-1 font-semibold ${blockClass(i)}`}>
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
              <span key={h} className="absolute right-2 -translate-y-1/2 text-[12px] text-dim" style={{ top: (h - first) * HOUR_PX }}>
                {h === first ? "" : `${String(h).padStart(2, "0")}:00`}
              </span>
            ))}
            {showNow && (
              <span className="absolute right-2 z-[2] -translate-y-1/2 bg-card pl-1 text-[12px] font-extrabold text-accent" style={{ top: y(nowMin) }}>
                {formatClock(nowMin)}
              </span>
            )}
          </div>
          {days.map((d) => (
            <div key={d} aria-label={`${formatShortDate(d)}${d === today ? ", today" : ""}`} className="relative border-l border-rule" style={{ height: hours.length * HOUR_PX }}>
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
                      className="group/slot absolute inset-x-0 flex items-start px-2 pt-0.5 hover:bg-raised"
                      style={{ top: (h - first) * HOUR_PX + (m ? HOUR_PX / 2 : 0), height: HOUR_PX / 2 }}
                    >
                      <span className="hidden text-[11px] font-bold text-accent group-hover/slot:inline">+ {t}</span>
                    </Link>
                  );
                }),
              )}
              {layoutLanes(items.get(d) ?? []).map((i) => {
                const top = y(i.start);
                const height = Math.max(22, y(i.end) - top - 2);
                const style = { top: top + 1, height, left: `calc(${(i.lane / i.lanes) * 100}% + 3px)`, width: `calc(${100 / i.lanes}% - 6px)` };
                const past = d < today || (d === today && i.end <= nowMin);
                const cls = `absolute overflow-hidden rounded-lg px-2 py-1 text-[13px] ${blockClass(i)} ${past && !i.done ? "opacity-60" : ""}`;
                const body = (
                  <>
                    <span className={`block truncate font-semibold ${i.done ? "line-through" : ""}`}>{i.title}</span>
                    {height >= 38 && (
                      <span className={`block truncate text-[12px] font-semibold ${i.kind === "event" ? "text-blue" : i.kind === "booking" ? "opacity-80" : i.urgent ? "text-warn-ink" : "text-muted"}`}>
                        {formatClock(i.start)}{i.kind !== "task" ? ` – ${formatClock(i.end)}` : ""}{i.location ? ` · ${i.location}` : ""}
                      </span>
                    )}
                  </>
                );
                return i.href ? (
                  <Link key={i.key} href={i.href} className={`${cls} hover:brightness-[.97]`} style={style}>{body}</Link>
                ) : (
                  <div key={i.key} className={cls} style={style} title={i.title}>{body}</div>
                );
              })}
              {d === today && showNow && (
                <div role="img" aria-label={`Now, ${formatClock(nowMin)}`} className="pointer-events-none absolute inset-x-0 z-[1] flex -translate-y-1/2 items-center" style={{ top: y(nowMin) }}>
                  <span className="-ml-[5px] size-2.5 rounded-full bg-accent" />
                  <span className="h-0.5 flex-1 bg-accent" />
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
    <div className="overflow-hidden rounded-xl border border-edge bg-card">
      <div className="grid grid-cols-7 border-b border-rule">
        {WEEKDAYS_SHORT.map((d) => (
          <span key={d} className="px-2 py-2 text-[12px] font-bold tracking-[.06em] text-dim uppercase">{d}</span>
        ))}
      </div>
      <div className="grid grid-cols-7">
        {days.map((d, idx) => {
          const list = items.get(d) ?? [];
          const shown = list.slice(0, 3);
          return (
            <div key={d} className={`group/day relative flex min-h-16 min-w-0 flex-col gap-0.5 p-1 sm:min-h-28 sm:p-1.5 ${idx % 7 ? "border-l border-rule" : ""} ${idx >= 7 ? "border-t border-rule" : ""} ${d.slice(0, 7) === month ? "" : "bg-raised opacity-50"}`}>
              {/* Empty space in the cell adds a task on that day (phones: opens the day). */}
              <Link href={addHref(d)} scroll={false} aria-label={`Add task on ${formatShortDate(d)}`} className="absolute inset-0 hidden hover:bg-raised sm:block" />
              <Link href={`/calendar?view=day&date=${d}`} aria-hidden className="absolute inset-0 sm:hidden" tabIndex={-1} />
              <div className="pointer-events-none relative flex items-center justify-between">
                <Link
                  href={`/calendar?view=day&date=${d}`}
                  aria-current={d === today ? "date" : undefined}
                  className={`pointer-events-auto flex h-7 min-w-7 items-center justify-center rounded-md px-1 font-cond text-[20px] leading-none ${d === today ? "bg-accent text-accent-ink" : "text-ink hover:bg-raised"}`}
                >
                  {dayOfMonth(d)}
                </Link>
                <span aria-hidden className="hidden pr-1 text-sm leading-none font-bold text-accent sm:group-hover/day:inline">+</span>
              </div>
              {/* Phone: dots only */}
              <div className="pointer-events-none relative flex flex-wrap gap-0.5 px-1 sm:hidden">
                {list.slice(0, 4).map((i) => (
                  <span key={i.key} className={`size-1.5 rounded-full ${i.kind === "event" ? "bg-blue" : i.urgent ? "bg-accent" : i.done ? "bg-edge-2" : "bg-solid"}`} />
                ))}
              </div>
              <div className="pointer-events-none relative hidden flex-col gap-0.5 text-[12px] font-semibold sm:flex">
                {shown.map((i) => (
                  <ItemTitle key={i.key} item={i} className="pointer-events-auto rounded px-1 py-0.5 hover:bg-raised" />
                ))}
                {list.length > 3 && (
                  <Link href={`/calendar?view=day&date=${d}`} className="pointer-events-auto self-start px-1 font-bold text-dim hover:text-ink">+{list.length - 3} more</Link>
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
          <section key={d} aria-label={formatShortDate(d)} className="flex flex-col overflow-hidden rounded-xl border border-edge bg-card">
            <h2 className={`${groupHead} ${d === today ? "text-accent" : "text-muted"}`}>
              <span className="min-w-0 truncate">{d === today ? "Today · " : d === addDays(today, 1) ? "Tomorrow · " : ""}{formatShortDate(d)}</span>
              <span className="ml-auto tracking-normal">{list.length}</span>
            </h2>
            {list.length ? (
              list.map((i) => {
                const past = d < today || (d === today && !i.allDay && i.end <= nowMin);
                return (
                  <div key={i.key} className={`flex min-h-11 items-center gap-3 border-t border-rule px-4 py-1.5 font-semibold ${past && !i.done ? "opacity-60" : ""}`}>
                    <span className={`w-[104px] shrink-0 text-[13px] font-bold sm:w-[150px] ${i.kind === "event" ? "text-blue" : i.urgent ? "text-warn-ink" : "text-muted"}`}>
                      {i.allDay ? (i.kind === "task" ? "Any time" : "All day") : i.kind !== "task" ? `${formatClock(i.start)} – ${formatClock(i.end)}` : formatClock(i.start)}
                    </span>
                    <ItemTitle item={i} className="flex-1" />
                    {i.location && <span className="hidden truncate text-[13px] font-normal text-dim sm:inline">{i.location}</span>}
                  </div>
                );
              })
            ) : (
              <p className="border-t border-rule px-4 py-3 text-[13px] text-dim">Nothing scheduled.</p>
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
  let from: ISODate, to: ISODate, range: string | null, prev: ISODate, next: ISODate;
  if (view === "month") {
    from = startOfWeek(startOfMonth(date));
    to = addDays(from, 41);
    range = null;
    prev = addMonths(startOfMonth(date), -1);
    next = addMonths(startOfMonth(date), 1);
  } else if (view === "day") {
    from = date;
    to = date;
    range = formatShortDate(date);
    prev = addDays(date, -1);
    next = addDays(date, 1);
  } else if (view === "agenda") {
    from = date;
    to = addDays(date, 13);
    range = `${formatShortDate(from)} – ${formatShortDate(to)}`;
    prev = addDays(date, -14);
    next = addDays(date, 14);
  } else {
    from = weekStart;
    to = addDays(weekStart, 6);
    range = `${formatShortDate(from)} – ${formatShortDate(to)}`;
    prev = addDays(date, -7);
    next = addDays(date, 7);
  }
  const [monthName, year] = formatMonthYear(date).split(" ");
  const loadFrom = from < date ? from : date;
  const loadTo = to > addDays(date, 13) ? to : addDays(date, 13);

  // The four reads are independent, so they run together instead of one after another.
  const bookingsStart = loadFrom < today ? loadFrom : today;
  const [tasksRes, seriesRes, calendarRes, bookingsRes] = await Promise.allSettled([
    Promise.resolve(
      udb().from("tasks").select("id,title,due_date,due_time,priority,status,tags,goal_id,recurrence,completed_at")
        .is("parent_id", null).gte("due_date", loadFrom).lte("due_date", loadTo),
    ).then((r) => must<TaskRow[]>(r)),
    // Upcoming repeats: open recurring tasks dated before the end of the range.
    Promise.resolve(
      udb().from("tasks").select("id,title,due_date,due_time,priority,status,tags,goal_id,recurrence,completed_at")
        .is("parent_id", null).not("recurrence", "is", null).neq("status", "done").lte("due_date", loadTo),
    ).then((r) => must<TaskRow[]>(r)),
    getCalendarEvents(loadFrom, loadTo, tz),
    Promise.resolve(
      udb().from("bookings").select("id,date,start_min,end_min,name,email,note,ip,created_at")
        .eq("status", "booked").gte("date", bookingsStart).order("date").order("start_min"),
    ).then((r) => must<OwnerBooking[]>(r)),
  ]);
  let tasks: CalTask[];
  if (tasksRes.status === "rejected") {
    if (tasksRes.reason instanceof SetupError) return <SetupNotice message={tasksRes.reason.message} />;
    throw tasksRes.reason;
  }
  tasks = tasksRes.value;
  const series: TaskRow[] = seriesRes.status === "fulfilled" ? seriesRes.value : [];
  const ghosts: CalTask[] = series.flatMap((t) =>
    t.recurrence && t.due_date
      ? occurrencesBetween(t.recurrence, t.due_date, loadFrom, loadTo).map((d) => ({ ...t, due_date: d, ghost: true }))
      : [],
  );
  tasks = [...tasks, ...ghosts];
  if (calendarRes.status === "rejected") throw calendarRes.reason;
  const { events, status } = calendarRes.value;

  // Visitor bookings: those in range for the grid, plus every upcoming one for the list.
  // A rejected read means the table isn't created yet: no bookings.
  const bookings: OwnerBooking[] = bookingsRes.status === "fulfilled" ? bookingsRes.value : [];
  const upcoming = bookings.filter((b) => b.date > today || (b.date === today && b.end_min > now.minutes));

  const allDays: ISODate[] = [];
  for (let d = loadFrom; d <= loadTo; d = addDays(d, 1)) allDays.push(d);
  const items = itemsByDay(allDays, today, events, tasks, bookings);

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

  const conn = status.connected;
  const notes: { text: React.ReactNode; warn: boolean }[] = [];
  if (status.error) notes.push({ text: status.error, warn: true });
  else if (status.configured) {
    notes.push({
      text: `Google events come from your iCal link and can’t be edited here · synced ${status.syncedMinutesAgo ? `${status.syncedMinutesAgo} min ago` : "just now"}`,
      warn: false,
    });
  }
  if (conn && conn.needsReconnect > 0) {
    notes.push({
      text: <>{conn.needsReconnect === 1 ? "A calendar needs" : `${conn.needsReconnect} calendars need`} to be reconnected. <Link href="/settings#set-calendars" className="underline">Open settings</Link></>,
      warn: true,
    });
  }
  if (conn && conn.failing > 0) notes.push({ text: `${conn.failing === 1 ? "One calendar" : `${conn.failing} calendars`} couldn’t be loaded just now; the rest are shown.`, warn: true });
  if (conn && !notes.length) notes.push({ text: "Connected calendars are read-only and can’t be edited here.", warn: false });
  const footnote = notes.length ? (
    <div className="flex flex-col gap-1">
      {notes.map((n, i) => (
        <p key={i} className={`flex items-center gap-1.5 text-[12px] ${n.warn ? "text-warn-ink" : "text-dim"}`}>
          <IconLock size={12} />
          {n.text}
        </p>
      ))}
    </div>
  ) : null;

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
        <h1 className="font-cond mr-auto text-[40px] leading-none sm:mr-0 sm:text-[44px]">
          {monthName} <span className="text-dim">{year}</span>
        </h1>
        <div className="flex items-center gap-1.5">
          <Link href={href({ date: today })} className="flex h-11 items-center rounded-[9px] border border-edge-2 bg-card px-3.5 font-bold hover:bg-raised sm:h-9">Today</Link>
          <Link href={href({ date: prev })} aria-label="Previous" className="flex size-11 items-center justify-center rounded-[9px] border border-edge bg-card hover:bg-raised sm:size-9"><IconChevronLeft size={16} /></Link>
          <Link href={href({ date: next })} aria-label="Next" className="flex size-11 items-center justify-center rounded-[9px] border border-edge bg-card hover:bg-raised sm:size-9"><IconChevronRight size={16} /></Link>
        </div>
        {range && <span className="hidden text-[14px] text-muted sm:inline">{range}</span>}
        <div className="w-full sm:ml-auto sm:w-auto">
          <TabLinks
            label="Calendar views"
            items={(["agenda", "day", "week", "month"] as const).map((v) => ({
              label: v[0].toUpperCase() + v.slice(1),
              href: href({ view: v }),
              active: (explicitView ?? "week") === v,
            }))}
          />
        </div>
      </header>

      <div className="hidden flex-wrap gap-x-4 gap-y-1 text-[13px] text-muted sm:flex">
        <span className="flex items-center gap-1.5"><Diamond size={12} color="var(--color-ink)" />Task</span>
        <span className="flex items-center gap-1.5"><Diamond size={12} color="var(--color-accent)" />Overdue or high priority</span>
        <span className="flex items-center gap-1.5"><Diamond size={12} done />Done</span>
        {(status.configured || (conn?.total ?? 0) > 0) && <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-blue" />{conn?.total ? "Calendars, read-only" : "Google, read-only"}</span>}
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-solid" />Bookings</span>
      </div>

      {explicitView ? (
        content(view)
      ) : (
        <>
          {/* Phones default to a day strip + agenda; larger screens to the week grid. */}
          <div className="flex flex-col gap-4 sm:hidden">
            <div className="grid grid-cols-7 gap-1.5">
              {strip.map((d) => {
                const list = items.get(d) ?? [];
                const dot = list.some((i) => i.urgent) ? "bg-accent" : list.length ? (d === date ? "bg-solid-ink" : "bg-solid") : "bg-transparent";
                return (
                  <Link
                    key={d}
                    href={href({ date: d })}
                    aria-label={`${formatShortDate(d)}${list.length ? `, ${list.length} scheduled` : ""}`}
                    aria-current={d === date ? "date" : undefined}
                    className={`flex flex-col items-center gap-1 rounded-xl pt-2 pb-2.5 ${d === date ? "bg-solid text-solid-ink" : "bg-card text-ink"}`}
                  >
                    <span className="text-[11px] font-bold tracking-[.06em] uppercase opacity-80">{WEEKDAYS_SHORT[weekdayIndex(d)]}</span>
                    <span className={`font-cond text-[26px] leading-none ${d === today && d !== date ? "text-accent" : ""}`}>{dayOfMonth(d)}</span>
                    <span className={`size-[7px] rounded-full ${dot}`} />
                  </Link>
                );
              })}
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

