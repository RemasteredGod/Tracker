import type { Metadata } from "next";
import { ownerCtx } from "@/lib/tenant";
import Link from "next/link";
import { Diamond } from "@/components/diamond";
import { IconChevronLeft, IconChevronRight, IconLock, IconRepeat } from "@/components/icons";
import { SiteFooter } from "@/components/legal";
import { btn } from "@/components/ui";
import { bookableDays, newCaptcha, nowInApp, SLOT_MIN, type CaptchaConfig, type Interval } from "@/lib/booking";
import { dayOfMonth, formatClock, formatShortDate, WEEKDAYS_SHORT, weekdayIndex, type ISODate } from "@/lib/dates";
import { initFormat } from "@/lib/format";
import { loadPublicDay, type PublicDay, type PublicTask } from "@/lib/public-today";
import { BookingForm } from "./booking-form";

/*
 * Public landing page: the owner's day calendar plus "book a slot".
 * Signed-out visitors to "/" are rewritten here by proxy.ts; it is also
 * reachable directly at /today and /public. ?date= picks a day from today
 * to two weeks ahead.
 */

// Public page: overrides the site-wide noindex. /day is the one address to index; /today and
// /public are aliases that point their canonical at it.
export const metadata: Metadata = {
  title: "Today - Yearlong",
  description: "See what is on the day and book a free slot with Yearlong.",
  alternates: { canonical: "/day" },
  robots: { index: true, follow: true },
};

const PRIORITY_DOT = { high: "bg-warn", med: "bg-med", low: "bg-ghost" } as const;
const HOUR_PX = 44;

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
    <section aria-label="Day calendar" className="overflow-hidden rounded-2xl bg-card">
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
              : b.kind === "booked" ? "bg-accent text-accent-ink"
              : b.task?.repeat ? "border border-dashed border-edge-2 bg-card/60 text-muted"
              : "border border-edge-2 bg-card text-ink";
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
    <section aria-label="Tasks" className="overflow-hidden rounded-2xl bg-card">
      {tasks.length === 0 ? (
        <p className="px-4 py-8 text-center text-[13px] text-dim">No tasks for this day.</p>
      ) : (
        <ul className="divide-y divide-rule">
          {tasks.map((t) => (
            <li key={t.id} className="flex min-h-12 items-center gap-3 px-4 py-2.5">
              <span aria-label={t.done ? "Done" : "Pending"} className="flex shrink-0"><Diamond size={18} done={t.done} dashed={!t.done && t.repeat} color={t.done ? undefined : t.priority === "high" ? "var(--color-accent)" : "var(--color-dim)"} /></span>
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
    <div className="grid grid-cols-1 gap-8 lg:grid-cols-[minmax(0,1fr)_380px]">
      <div className="flex min-w-0 flex-col gap-6">
      <div className="flex flex-col gap-2">
        <div className="flex flex-wrap items-center gap-3 text-[13px] text-muted">
          <span className="flex items-center gap-1.5"><Diamond size={12} />Tasks</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-gcal" />Busy</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-accent" />Booked</span>
          {data.busyAllDay && <span className="ml-auto text-dim">All-day event on this day</span>}
        </div>
        <Timeline data={data} />
      </div>

      <TaskList tasks={data.tasks} />
      </div>

      <section aria-labelledby="book-heading" className="flex flex-col gap-3 lg:sticky lg:top-6 lg:self-start">
        <h2 id="book-heading" className="text-[20px] font-bold">Book a slot</h2>
        {data.bookingOpen && captcha ? (
          <BookingForm
            key={data.date}
            date={data.date}
            dayLabel={dayLabel}
            slots={data.slots.map((s) => ({ start: s, label: formatClock(s) }))}
            captcha={captcha}
          />
        ) : (
          <p className="rounded-2xl bg-card px-4 py-6 text-center text-[13px] text-dim">Booking isn&apos;t available right now.</p>
        )}
      </section>
    </div>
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

  const total = data?.tasks.length ?? 0;
  const pct = data && total ? Math.round((data.done / total) * 100) : 0;
  return (
    <div className="flex min-h-dvh flex-col">
      <header className="bg-accent px-5 pt-8 pb-5 text-[#1a0905] sm:px-8">
        <div className="mx-auto flex w-full max-w-[1040px] flex-col gap-4">
          <div className="flex items-start justify-between gap-4">
            <div className="flex min-w-0 flex-col gap-1">
              <h1 className="text-[30px] leading-[1.05] font-bold sm:text-[40px]" style={{ fontStretch: "115%" }}>
                {data?.name ? `${data.name}'s day` : day === today ? "Today" : "Calendar"}
              </h1>
              {data && <p className="text-[15px] font-medium">{data.dateLabel}{total ? ` · ${data.done} of ${total} done` : " · nothing scheduled"}{data.overdue > 0 ? ` · ${data.overdue} overdue earlier` : ""}</p>}
            </div>
            <Link href="/login" className="inline-flex h-10 shrink-0 items-center gap-1.5 rounded-xl bg-[#1a0905] px-3.5 font-bold text-[#eee8dc]">
              <IconLock size={14} />
              Sign in
            </Link>
          </div>
          <div className="flex items-center gap-3 font-mono text-[13px]" role="progressbar" aria-valuenow={pct} aria-valuemin={0} aria-valuemax={100} aria-label="Done">
            <span>{pct}%</span>
            <span className="relative h-1 flex-1 rounded-full bg-[#1a0905]/25">
              <span className="absolute inset-y-0 left-0 rounded-full bg-[#1a0905]" style={{ width: `${pct}%` }} />
            </span>
          </div>
        </div>
      </header>

      <div className="mx-auto flex w-full max-w-[1040px] flex-1 flex-col gap-6 px-5 pt-6 pb-12 text-[14px] sm:px-8">
      <DayStrip selected={day} today={today} />

      {data ? (
        <Content data={data} captcha={captcha} />
      ) : (
        <p className="py-10 text-center text-dim">The calendar isn&apos;t available right now.</p>
      )}

      <p className="mt-auto pt-4 text-center text-xs text-faint">
        Read-only view · times are in {ownerCtx().timeZone}
      </p>
      <SiteFooter />
      </div>
    </div>
  );
}
