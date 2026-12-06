import type { Metadata } from "next";
import Link from "next/link";
import { IconCheck, IconChevronLeft, IconChevronRight, IconLock, IconRepeat } from "@/components/icons";
import { btn } from "@/components/ui";
import { bookableDays, newCaptcha, nowInApp, SLOT_MIN, type CaptchaConfig, type Interval } from "@/lib/booking";
import { appTimeZone, dayOfMonth, formatClock, formatShortDate, WEEKDAYS_SHORT, weekdayIndex, type ISODate } from "@/lib/dates";
import { initFormat } from "@/lib/format";
import { loadPublicDay, type PublicDay, type PublicTask } from "@/lib/public-today";
import { BookingForm } from "./booking-form";

/*
 * Public landing page: the owner's day calendar plus "book a slot".
 * Signed-out visitors to "/" are rewritten here by proxy.ts; it is also
 * reachable directly at /today and /public. ?date= picks a day from today
 * to two weeks ahead.
 */

export const metadata: Metadata = { title: "Today · Tracker" };

const PRIORITY_DOT = { high: "bg-warn", med: "bg-med", low: "bg-ghost" } as const;
const HOUR_PX = 44;

function Stat({ label, value, tone }: { label: string; value: number; tone: "ink" | "accent" | "warn" }) {
  const color = { ink: "text-ink", accent: "text-accent", warn: "text-warn-ink" }[tone];
  return (
    <div className="flex flex-col gap-1 rounded-xl border border-edge bg-card px-4 py-3.5">
      <span className="text-xs text-dim">{label}</span>
      <span className={`text-2xl font-semibold tabular-nums tracking-[-0.02em] ${color}`}>{value}</span>
    </div>
  );
}

function DayStrip({ selected, today }: { selected: ISODate; today: ISODate }) {
  const days = bookableDays(today);
  const idx = days.indexOf(selected);
  const href = (d: ISODate) => (d === today ? "?" : `?date=${d}`);
  return (
    <nav aria-label="Pick a day" className="flex items-center gap-1">
      {idx > 0 ? (
        <Link href={href(days[idx - 1])} aria-label="Previous day" className={btn.icon}><IconChevronLeft size={18} /></Link>
      ) : (
        <span className={`${btn.icon} opacity-30`} aria-hidden><IconChevronLeft size={18} /></span>
      )}
      <div className="flex flex-1 gap-1 overflow-x-auto py-0.5">
        {days.map((d) => (
          <Link
            key={d}
            href={href(d)}
            aria-label={formatShortDate(d)}
            aria-current={d === selected ? "date" : undefined}
            className={`flex min-w-11 flex-1 flex-col items-center gap-0.5 rounded-lg py-1.5 text-[11px] ${
              d === selected ? "bg-accent text-accent-ink" : d === today ? "text-accent hover:bg-raised" : "text-muted hover:bg-raised"
            }`}
          >
            {WEEKDAYS_SHORT[weekdayIndex(d)]}
            <span className="font-mono text-sm font-semibold">{dayOfMonth(d)}</span>
          </Link>
        ))}
      </div>
      {idx < days.length - 1 ? (
        <Link href={href(days[idx + 1])} aria-label="Next day" className={btn.icon}><IconChevronRight size={18} /></Link>
      ) : (
        <span className={`${btn.icon} opacity-30`} aria-hidden><IconChevronRight size={18} /></span>
      )}
    </nav>
  );
}

type Block = Interval & { key: string; kind: "task" | "busy" | "booked"; task?: PublicTask };

/** Side-by-side lanes for overlapping blocks. */
function lanes(blocks: Block[]): (Block & { lane: number; lanes: number })[] {
  const sorted = [...blocks].sort((a, b) => a.start - b.start || b.end - a.end);
  const out: (Block & { lane: number; lanes: number })[] = [];
  let cluster: typeof out = [];
  let clusterEnd = -1;
  const flush = () => {
    const n = Math.max(1, ...cluster.map((c) => c.lane + 1));
    for (const c of cluster) c.lanes = n;
    out.push(...cluster);
    cluster = [];
  };
  for (const b of sorted) {
    if (b.start >= clusterEnd && cluster.length) flush();
    const used = new Set(cluster.filter((c) => c.end > b.start).map((c) => c.lane));
    let lane = 0;
    while (used.has(lane)) lane++;
    cluster.push({ ...b, lane, lanes: 1 });
    clusterEnd = Math.max(clusterEnd, b.end);
  }
  if (cluster.length) flush();
  return out;
}

function Timeline({ data }: { data: PublicDay }) {
  const blocks: Block[] = [
    ...data.tasks.flatMap((t) => (t.start === null ? [] : [{ key: t.id, kind: "task" as const, start: t.start, end: t.start + SLOT_MIN, task: t }])),
    ...data.busy.map((b, i) => ({ key: `busy${i}`, kind: "busy" as const, ...b })),
    ...data.booked.map((b, i) => ({ key: `booked${i}`, kind: "booked" as const, ...b })),
  ];
  const first = Math.max(0, Math.min(7, ...blocks.map((b) => Math.floor(b.start / 60))));
  const last = Math.min(24, Math.max(22, ...blocks.map((b) => Math.ceil(b.end / 60))));
  const hours = Array.from({ length: last - first }, (_, i) => first + i);
  const y = (m: number) => ((m - first * 60) / 60) * HOUR_PX;
  const isToday = data.date === data.today;

  return (
    <section aria-label="Day calendar" className="overflow-hidden rounded-xl border border-edge bg-card">
      <div className="relative grid grid-cols-[52px_1fr]" style={{ height: hours.length * HOUR_PX }}>
        <div className="relative">
          {hours.map((h) => (
            <span key={h} className="absolute right-2 -translate-y-1/2 font-mono text-[10px] text-dim" style={{ top: (h - first) * HOUR_PX }}>
              {h === first ? "" : formatClock(h * 60)}
            </span>
          ))}
        </div>
        <div className="relative border-l border-rule">
          {hours.map((h) => (
            <div key={h} className="absolute inset-x-0 border-t border-rule" style={{ top: (h - first) * HOUR_PX }} />
          ))}
          {lanes(blocks).map((b) => {
            const top = y(b.start);
            const height = Math.max(20, y(b.end) - top - 2);
            const past = data.date < data.today || (isToday && b.end <= data.nowMin);
            const style = { top: top + 1, height, left: `calc(${(b.lane / b.lanes) * 100}% + 3px)`, width: `calc(${100 / b.lanes}% - 6px)` };
            const cls =
              b.kind === "busy" ? "bg-gcal/18 text-gcal-ink"
              : b.kind === "booked" ? "bg-med/15 text-med"
              : b.task?.repeat ? "border border-dashed border-accent/40 bg-card/60 text-muted"
              : "border border-accent/45 bg-card text-ink";
            const label = b.kind === "busy" ? "Busy" : b.kind === "booked" ? "Booked" : b.task!.title;
            return (
              <div
                key={b.key}
                title={label}
                className={`absolute flex items-baseline gap-1.5 overflow-hidden rounded-md px-2 py-0.5 text-xs ${cls} ${past || b.task?.done ? "opacity-60" : ""}`}
                style={style}
              >
                <span className={`truncate font-medium ${b.task?.done ? "line-through" : ""}`}>{label}</span>
                <span className="shrink-0 font-mono text-[10px] opacity-75">{formatClock(b.start)}</span>
              </div>
            );
          })}
          {isToday && data.nowMin >= first * 60 && data.nowMin <= last * 60 && (
            <div className="absolute inset-x-0 z-[1] flex items-center" style={{ top: y(data.nowMin) }}>
              <span className="-ml-1 size-2 rounded-full bg-accent" />
              <span className="h-[1.5px] flex-1 bg-accent" />
            </div>
          )}
        </div>
      </div>
    </section>
  );
}

function TaskList({ tasks }: { tasks: PublicTask[] }) {
  return (
    <section aria-label="Tasks" className="overflow-hidden rounded-xl border border-edge bg-card">
      {tasks.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-dim">No tasks for this day.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {tasks.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center gap-3 px-4 py-2.5">
              <span
                aria-label={t.done ? "Done" : "Pending"}
                className={`flex size-[18px] shrink-0 items-center justify-center rounded-full border ${t.done ? "border-accent bg-accent text-accent-ink" : t.repeat ? "border-dashed border-ghost-2" : "border-ghost-2"}`}
              >
                {t.done && <IconCheck size={12} />}
              </span>
              <span className={`min-w-0 flex-1 break-words ${t.done ? "text-dim line-through" : "text-ink"}`}>{t.title}</span>
              {t.repeat && <IconRepeat size={12} aria-label="Repeats" className="shrink-0 text-dim" />}
              <span className="shrink-0 font-mono text-xs text-dim tabular-nums">{t.time ?? "Any time"}</span>
              {!t.done && <span aria-label={`${t.priority} priority`} className={`size-1.5 shrink-0 rounded-full ${PRIORITY_DOT[t.priority]}`} />}
            </li>
          ))}
        </ul>
      )}
    </section>
  );
}

function Content({ data, captcha }: { data: PublicDay; captcha: CaptchaConfig | null }) {
  const total = data.tasks.length;
  const pct = total ? Math.round((data.done / total) * 100) : 0;
  const isToday = data.date === data.today;
  const dayLabel = isToday ? "today" : formatShortDate(data.date);

  return (
    <>
      <div className="grid grid-cols-3 gap-2.5">
        <Stat label={isToday ? "Today" : "Tasks"} value={total} tone="ink" />
        <Stat label="Done" value={data.done} tone="accent" />
        <Stat label="Pending" value={data.pending} tone="warn" />
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between text-xs text-dim">
          <span>{total ? `${data.done} of ${total} done` : "Nothing scheduled"}</span>
          <span className="font-mono tabular-nums">{pct}%</span>
        </div>
        <div className="h-1.5 overflow-hidden rounded-full bg-edge" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Done">
          <div className="h-full rounded-full bg-accent transition-[width]" style={{ width: `${pct}%` }} />
        </div>
        {data.overdue > 0 && (
          <p className="text-xs text-warn-ink">
            Plus {data.overdue} overdue from earlier {data.overdue === 1 ? "day" : "days"}
          </p>
        )}
      </div>

      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[11px] text-muted">
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] border border-accent/70" />Tasks</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-gcal" />Busy</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-med" />Booked</span>
          {data.busyAllDay && <span className="ml-auto text-dim">All-day event on this day</span>}
        </div>
        <Timeline data={data} />
      </div>

      <TaskList tasks={data.tasks} />

      <section aria-labelledby="book-heading" className="flex flex-col gap-3">
        <h2 id="book-heading" className="text-base font-semibold tracking-[-0.01em]">Book a slot</h2>
        {data.bookingOpen && captcha ? (
          <BookingForm
            key={data.date}
            date={data.date}
            dayLabel={dayLabel}
            slots={data.slots.map((s) => ({ start: s, label: formatClock(s) }))}
            captcha={captcha}
          />
        ) : (
          <p className="rounded-xl border border-edge bg-card px-4 py-6 text-center text-[13px] text-dim">Booking isn&apos;t available right now.</p>
        )}
      </section>
    </>
  );
}

export default async function PublicTodayPage({ searchParams }: { searchParams: Promise<{ date?: string | string[] }> }) {
  await initFormat();
  const { date: raw } = await searchParams;
  const { today } = nowInApp();
  const day = typeof raw === "string" && bookableDays(today).includes(raw) ? raw : today;

  let data: PublicDay | null = null;
  try {
    data = await loadPublicDay(day);
  } catch {
    // Don't show setup or database details to visitors.
  }
  let captcha: CaptchaConfig | null = null;
  try {
    captcha = newCaptcha();
  } catch {}

  return (
    <div className="mx-auto flex min-h-dvh w-full max-w-[640px] flex-col gap-6 px-5 pt-10 pb-12 text-sm sm:pt-16">
      <header className="flex items-start justify-between gap-4">
        <div className="flex items-center gap-3">
          <div className="flex size-9 shrink-0 items-center justify-center rounded-[10px] bg-accent text-accent-ink">
            <IconCheck size={20} />
          </div>
          <div className="flex min-w-0 flex-col">
            <h1 className="text-xl font-semibold tracking-[-0.02em]">
              {data?.name ? `${data.name}'s day` : day === today ? "Today" : "Calendar"}
            </h1>
            {data && <p className="text-[13px] text-muted">{data.dateLabel}</p>}
          </div>
        </div>
        <Link href="/login" className={btn.secondary}>
          <IconLock size={14} />
          Sign in
        </Link>
      </header>

      <DayStrip selected={day} today={today} />

      {data ? (
        <Content data={data} captcha={captcha} />
      ) : (
        <p className="py-10 text-center text-dim">The calendar isn&apos;t available right now.</p>
      )}

      <p className="mt-auto pt-4 text-center text-xs text-faint">
        Read-only view · times are in {appTimeZone()}
      </p>
    </div>
  );
}
