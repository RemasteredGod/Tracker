import Link from "next/link";
import { MoveOverdueButton } from "@/components/move-overdue";
import { IconFlame, IconLock } from "@/components/icons";
import { formatClock, formatDuration, WEEKDAYS_SHORT } from "@/lib/dates";
import type { AgendaItem, DashboardData, DayAgenda, HabitCell } from "@/lib/types";
import { HabitTodayToggle, TaskRow } from "./interactive";

type D = { data: DashboardData };

// ── Primitives ──────────────────────────────────────────────────────
export function Card({
  label, className = "", children,
}: { label: string; className?: string; children: React.ReactNode }) {
  return (
    <section aria-label={label} className={`flex min-w-0 flex-col overflow-hidden rounded-xl border border-edge bg-card ${className}`}>
      {children}
    </section>
  );
}

export function CardHeader({
  title, meta, href, linkLabel, size = "md",
}: { title: string; meta?: string; href?: string; linkLabel?: string; size?: "md" | "lg" }) {
  return (
    <div className="flex items-center justify-between gap-3">
      <div className="flex min-w-0 items-baseline gap-2.5">
        <h2 className={`shrink-0 font-semibold ${size === "lg" ? "text-base" : "text-sm"}`}>{title}</h2>
        {meta && <span className={`truncate font-mono text-dim ${size === "lg" ? "text-xs" : "text-[11px]"}`}>{meta}</span>}
      </div>
      {href && (
        <Link href={href} className={`shrink-0 text-muted hover:text-ink ${size === "lg" ? "text-[13px]" : "text-xs"}`}>
          {linkLabel}
        </Link>
      )}
    </div>
  );
}

function Dot() {
  return <span className="size-[3px] shrink-0 rounded-full bg-ghost-2" />;
}

function GroupLabel({ children, tone = "dim", first = false }: { children: React.ReactNode; tone?: "warn" | "dim"; first?: boolean }) {
  return (
    <div className={`text-[11px] font-semibold tracking-[0.06em] uppercase ${tone === "warn" ? "text-warn" : "text-dim"} ${first ? "pt-1 pb-0.5" : "pt-3.5 pb-0.5"}`}>
      {children}
    </div>
  );
}

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-[13px] text-dim">{children}</p>;
}

// ── Header ──────────────────────────────────────────────────────────
export function GreetingSubline({ data, className = "" }: D & { className?: string }) {
  return (
    <div className={`flex flex-wrap items-center gap-x-3 gap-y-1 text-muted ${className}`}>
      <span className="font-mono">{data.todayLong}</span>
      {data.topStreak && (
        <>
          <Dot />
          <span className="flex items-center gap-1.5">
            <IconFlame size={13} className="text-accent" />
            {data.topStreak.days}-day streak · {data.topStreak.name}
          </span>
        </>
      )}
      {data.habitsScheduledToday > 0 && (
        <>
          <Dot />
          <span>
            {data.habitsDoneToday} of {data.habitsScheduledToday} habits done
          </span>
        </>
      )}
    </div>
  );
}

// ── Tasks ───────────────────────────────────────────────────────────
export function taskMeta(data: DashboardData, withTomorrow = false) {
  const parts = [`${data.openTodayCount} due`];
  if (data.overdue.length) parts.push(`${data.overdue.length} overdue`);
  if (withTomorrow && data.tomorrowTasks.length) parts.push(`${data.tomorrowTasks.length} tomorrow`);
  return parts.join(" · ");
}

export function TaskGroups({
  data, variant, withTomorrow = false,
}: D & { variant: "full" | "compact"; withTomorrow?: boolean }) {
  const groups = [
    { label: "Overdue", tone: "warn" as const, tasks: data.overdue },
    { label: "Today", tone: "dim" as const, tasks: data.todayTasks },
    ...(withTomorrow ? [{ label: "Tomorrow", tone: "dim" as const, tasks: data.tomorrowTasks }] : []),
  ].filter((g) => g.tasks.length);

  if (!groups.length) return <Empty>Nothing due. Add a task with quick add.</Empty>;

  return (
    <div className="flex flex-col">
      {groups.map((g, gi) => (
        <div key={g.label}>
          <div className="flex items-center justify-between">
            <GroupLabel tone={g.tone} first={gi === 0}>{g.label}</GroupLabel>
            {g.label === "Overdue" && <MoveOverdueButton className={gi === 0 ? "" : "mt-3"} />}
          </div>
          {g.tasks.map((t, i) => (
            <TaskRow key={t.id} task={t} variant={variant} last={gi === groups.length - 1 && i === g.tasks.length - 1} />
          ))}
        </div>
      ))}
    </div>
  );
}

export function PhoneTaskList({ data, limit = 6 }: D & { limit?: number }) {
  const all = [...data.overdue, ...data.todayTasks];
  const shown = all.slice(0, limit);
  const meta = `${data.openTodayCount}${data.overdue.length ? ` + ${data.overdue.length} overdue` : " due"}`;
  return (
    <section aria-label="Today's tasks" className="flex flex-col gap-1">
      <div className="flex items-center justify-between pb-1">
        <div className="flex items-baseline gap-2">
          <h2 className="text-base font-semibold">Today</h2>
          <span className="font-mono text-xs text-dim">{meta}</span>
        </div>
        <Link href="/tasks" className="text-[13px] text-muted">See all</Link>
      </div>
      {shown.length ? (
        shown.map((t, i) => <TaskRow key={t.id} task={t} variant="phone" last={i === shown.length - 1} />)
      ) : (
        <Empty>Nothing due today.</Empty>
      )}
      {all.length > limit && (
        <Link href="/tasks" className="pt-2 text-[13px] text-dim">+{all.length - limit} more</Link>
      )}
    </section>
  );
}

// ── This week ───────────────────────────────────────────────────────
export function WeekStats({ data, chartHeight = 150, big = true }: D & { chartHeight?: number; big?: boolean }) {
  const { week } = data;
  const max = Math.max(1, ...week.completedPerDay);
  const maxIndex = week.completedPerDay.indexOf(Math.max(...week.completedPerDay));
  const desc = week.completedPerDay
    .slice(0, week.todayIndex + 1)
    .map((n, i) => `${WEEKDAYS_SHORT[i]} ${n}`)
    .join(", ");

  return (
    <>
      <div className="flex gap-8">
        <div className="flex flex-col gap-0.5">
          <span className={`font-mono font-medium tracking-[-0.02em] ${big ? "text-[30px]" : "text-2xl"}`}>
            {week.done}
            <span className={`text-dim ${big ? "text-[15px]" : "text-sm"}`}>/{week.total}</span>
          </span>
          <span className="text-xs text-muted">tasks done</span>
        </div>
        <div className="flex flex-col gap-0.5">
          <span className={`font-mono font-medium tracking-[-0.02em] ${big ? "text-[30px]" : "text-2xl"}`}>{week.habitsPct}%</span>
          <span className="text-xs text-muted">habits kept</span>
        </div>
      </div>
      <figure role="img" aria-label={`Tasks completed per day this week: ${desc}`} className="m-0 flex flex-1 flex-col justify-end gap-1.5">
        <div className="grid grid-cols-7 items-end gap-2.5 border-b border-edge-2" style={{ height: chartHeight }}>
          {week.completedPerDay.map((n, i) => {
            const future = i > week.todayIndex;
            const h = future || n === 0 ? 4 : Math.max(6, Math.round((n / max) * (chartHeight - 12)));
            return (
              <div
                key={i}
                className={`relative rounded-t ${future || n === 0 ? "bg-edge" : "bg-accent"} ${i < week.todayIndex && n ? "opacity-85" : ""}`}
                style={{ height: h }}
              >
                {!future && n > 0 && i === maxIndex && (
                  <span className="absolute inset-x-0 -top-4 text-center font-mono text-[10px] text-muted">{n}</span>
                )}
              </div>
            );
          })}
        </div>
        <div className="grid grid-cols-7 gap-2.5 text-center font-mono text-[10px] text-dim">
          {WEEKDAYS_SHORT.map((d, i) => (
            <span key={d} className={i === week.todayIndex ? "text-ink" : undefined}>{d}</span>
          ))}
        </div>
      </figure>
    </>
  );
}

// ── Habits ──────────────────────────────────────────────────────────
function PastCell({ cell, size }: { cell: HabitCell; size: number }) {
  if (cell === "off") return <span className="text-[10px] text-faint">—</span>;
  if (cell === "future")
    return <span className="rounded-md border border-dashed border-ghost-3" style={{ width: size, height: size }} />;
  return <span className={`rounded-md ${cell === "done" ? "bg-accent" : "bg-edge"}`} style={{ width: size, height: size }} />;
}

export function HabitGrid({ data, large = false }: D & { large?: boolean }) {
  if (!data.habits.length) return <Empty>No habits yet. Add some on the Tracker page.</Empty>;
  const cell = large ? 24 : 22;
  const cols = large
    ? "minmax(130px,1fr) repeat(7, minmax(30px, 52px)) minmax(44px, 80px) minmax(44px, 80px)"
    : "minmax(110px,1fr) repeat(7, minmax(30px, 44px)) minmax(40px, 72px) minmax(40px, 72px)";

  return (
    <div className="grid items-center gap-x-1.5 gap-y-1" style={{ gridTemplateColumns: cols }}>
      <span />
      {WEEKDAYS_SHORT.map((d, i) => (
        <span key={d} className={`text-center font-mono text-[10px] ${i === data.week.todayIndex ? "text-ink" : "text-dim"}`}>{d}</span>
      ))}
      <span className="text-right text-[10px] text-dim">Streak</span>
      <span className="text-right text-[10px] text-dim">Best</span>

      {data.habits.map((h) => (
        <HabitGridRow key={h.id} habit={h} cell={cell} large={large} />
      ))}
    </div>
  );
}

function HabitGridRow({ habit: h, cell, large }: { habit: DashboardData["habits"][number]; cell: number; large: boolean }) {
  return (
    <>
      <span className={`flex h-11 min-w-0 items-center gap-2 ${large ? "text-sm" : ""}`}>
        <span className="truncate">{h.name}</span>
        {h.frequencyLabel && <span className="shrink-0 text-[11px] text-dim">{h.frequencyLabel}</span>}
      </span>
      {h.week.map((c, i) =>
        i === h.todayIndex ? (
          h.scheduledToday ? (
            <HabitTodayToggle key={i} habit={h} variant={large ? "square-lg" : "square"} />
          ) : (
            <span key={i} className="flex justify-center text-[10px] text-faint">—</span>
          )
        ) : (
          <span key={i} className="flex justify-center">
            <PastCell cell={c} size={cell} />
          </span>
        ),
      )}
      <span className={`text-right font-mono text-xs ${h.todayDone && h.currentStreakDays > 0 ? "text-accent" : "text-muted"}`}>{h.streakLabel}</span>
      <span className="text-right font-mono text-xs text-muted">{h.bestLabel}</span>
    </>
  );
}

/** Tablet: one row per habit with streak and today's toggle. */
export function HabitChecklist({ data }: D) {
  if (!data.habits.length) return <Empty>No habits yet.</Empty>;
  return (
    <div className="flex flex-col">
      {data.habits.map((h, i) => (
        <div key={h.id} className={`flex items-center gap-3 ${i < data.habits.length - 1 ? "border-b border-rule" : ""}`}>
          <span className="min-w-0 flex-1 truncate">{h.name}</span>
          <span className={`font-mono text-xs ${h.todayDone && h.currentStreakDays ? "text-accent" : "text-dim"}`}>{h.streakLabel}</span>
          <span className="w-11">
            {h.scheduledToday ? <HabitTodayToggle habit={h} variant="square" /> : <span className="flex h-11 items-center justify-center text-faint">—</span>}
          </span>
        </div>
      ))}
    </div>
  );
}

export function HabitCircles({ data }: D) {
  const habits = data.habits.filter((h) => h.scheduledToday);
  return (
    <section aria-label="Habit check-in" className="flex flex-col gap-2.5">
      <div className="flex items-center justify-between">
        <h2 className="text-base font-semibold">Habits</h2>
        <Link href="/tracker" className="text-[13px] text-muted">Tracker</Link>
      </div>
      {habits.length ? (
        <div className="grid grid-cols-5 gap-x-1.5 gap-y-3">
          {habits.map((h) => (
            <HabitTodayToggle key={h.id} habit={h} variant="circle" />
          ))}
        </div>
      ) : (
        <Empty>No habits scheduled today.</Empty>
      )}
    </section>
  );
}

// ── Goals ───────────────────────────────────────────────────────────
export function GoalList({ data, columns = 1, limit, showMeta = true }: D & { columns?: 1 | 2; limit?: number; showMeta?: boolean }) {
  const goals = limit ? data.goals.slice(0, limit) : data.goals;
  if (!goals.length) return <Empty>No active goals.</Empty>;
  return (
    <div className={columns === 2 ? "grid grid-cols-1 gap-x-8 gap-y-[18px] min-[760px]:grid-cols-2" : "flex flex-col gap-4"}>
      {goals.map((g) => (
        <Link key={g.id} href={`/goals/${g.id}`} className="group flex flex-col gap-1.5">
          <div className="flex justify-between gap-3">
            <span className="truncate group-hover:text-accent-hover">{g.title}</span>
            <span className="font-mono text-xs">{g.pct}%</span>
          </div>
          <div className="h-1 rounded-sm bg-edge">
            <div className="h-1 rounded-sm bg-accent" style={{ width: `${g.pct}%` }} />
          </div>
          {showMeta && <span className="text-[11px] text-dim">{g.meta}</span>}
        </Link>
      ))}
    </div>
  );
}

// ── Agenda ──────────────────────────────────────────────────────────
function itemTime(it: AgendaItem) {
  return it.endMin !== null && it.kind === "event" ? `${formatClock(it.startMin)} – ${formatClock(it.endMin)}` : formatClock(it.startMin);
}

export function CalendarFootnote({ data, className = "" }: D & { className?: string }) {
  const c = data.calendar;
  let text: string;
  if (!c.configured) text = "Google Calendar not connected · set GOOGLE_CALENDAR_ICS_URL";
  else if (c.error) text = c.error;
  else text = `Google events are read-only · synced ${c.syncedMinutesAgo ? `${c.syncedMinutesAgo} min ago` : "just now"}`;
  return (
    <div className={`flex items-center gap-1.5 text-[11px] ${c.error ? "text-warn-ink" : "text-dim"} ${className}`}>
      <IconLock size={12} />
      <span>{text}</span>
    </div>
  );
}

export function Legend({ google = "Google" }: { google?: string }) {
  return (
    <div className="flex gap-3 text-[11px] text-muted">
      <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-accent" />Tasks</span>
      <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-gcal" />{google}</span>
    </div>
  );
}

function AllDayChips({ agenda }: { agenda: DayAgenda }) {
  if (!agenda.allDay.length) return null;
  return (
    <div className="flex flex-wrap gap-1.5">
      {agenda.allDay.map((e) => (
        <span key={e.key} className="rounded-md bg-gcal/16 px-2 py-1 text-xs text-ink">{e.title}</span>
      ))}
    </div>
  );
}

/** Wide desktop: vertical hour grid in the right-hand panel. */
export function AgendaHourGrid({ data }: D) {
  const { timed } = data.agenda;
  const HOUR = 60;
  const firstHour = Math.min(8, ...timed.map((t) => Math.floor(t.startMin / 60)));
  const lastHour = Math.max(21, ...timed.map((t) => Math.ceil((t.endMin ?? t.startMin + 30) / 60) - 1));
  const hours = Array.from({ length: lastHour - firstHour + 1 }, (_, i) => firstHour + i);
  const y = (min: number) => ((min - firstHour * 60) / 60) * HOUR;
  const showNow = data.nowMin >= firstHour * 60 && data.nowMin <= (lastHour + 1) * 60;

  return (
    <div className="relative shrink-0" style={{ height: hours.length * HOUR }}>
      {hours.map((h) => (
        <div key={h} className="absolute inset-x-0 flex items-start gap-2.5" style={{ top: (h - firstHour) * HOUR }}>
          <span className="-mt-[7px] w-10 font-mono text-[10px] text-dim">{String(h).padStart(2, "0")}:00</span>
          <span className="h-px flex-1 bg-rule" />
        </div>
      ))}
      {timed.map((it) => {
        const past = (it.endMin ?? it.startMin + 30) <= data.nowMin;
        if (it.kind === "event") {
          const h = Math.max(26, y(it.endMin ?? it.startMin + 30) - y(it.startMin) - 2);
          const tall = h >= 44;
          return (
            <div
              key={it.key}
              className={`absolute right-0 left-[50px] flex overflow-hidden rounded-md bg-gcal/16 px-2.5 text-xs ${tall ? "flex-col justify-start gap-0.5 py-1.5" : "items-center justify-between"} ${past ? "opacity-55" : ""}`}
              style={{ top: y(it.startMin) + 1, height: h }}
            >
              <span className="truncate font-medium">{it.title}</span>
              <span className="shrink-0 font-mono text-[11px] text-gcal-ink">
                {tall ? itemTime(it) : formatClock(it.startMin)}
                {tall && it.location ? ` · ${it.location}` : ""}
              </span>
            </div>
          );
        }
        return (
          <div
            key={it.key}
            className={`absolute right-0 left-[50px] flex h-[26px] items-center justify-between gap-2 rounded-md border border-accent/45 px-2.5 text-xs ${it.done || past ? "opacity-55" : ""}`}
            style={{ top: y(it.startMin) + 1 }}
          >
            <span className={`truncate ${it.done ? "line-through" : ""}`}>{it.title}</span>
            <span className="font-mono text-[11px] text-muted">{formatClock(it.startMin)}</span>
          </div>
        );
      })}
      {showNow && (
        <div className="absolute right-0 left-11 flex items-center" style={{ top: y(data.nowMin) }}>
          <span className="size-2 rounded-full bg-accent" />
          <span className="h-[1.5px] flex-1 bg-accent" />
          <span className="absolute right-0 -top-4 font-mono text-[10px] text-accent">now {formatClock(data.nowMin)}</span>
        </div>
      )}
    </div>
  );
}

/** Vertical monitor: horizontal day timeline + item cards. */
export function AgendaTimeline({ data }: D) {
  const { timed } = data.agenda;
  const start = Math.min(8 * 60, ...timed.map((t) => Math.floor(t.startMin / 60) * 60));
  const end = Math.max(22 * 60, ...timed.map((t) => Math.ceil((t.endMin ?? t.startMin) / 60) * 60));
  const pct = (m: number) => `${((Math.min(Math.max(m, start), end) - start) / (end - start)) * 100}%`;
  const ticks: number[] = [];
  for (let h = start / 60; h <= end / 60; h += 2) ticks.push(h);
  const next = timed.find((t) => t.startMin >= data.nowMin && !t.done);
  const nowVisible = data.nowMin >= start && data.nowMin <= end;

  return (
    <>
      <div role="img" aria-label={`Day timeline from ${formatClock(start)} to ${formatClock(end)}, now ${formatClock(data.nowMin)}`} className="relative mx-1 mt-3 h-11">
        <div className="absolute inset-x-0 top-3.5 h-2 rounded bg-raised" />
        {nowVisible && <div className="absolute top-3.5 left-0 h-2 rounded-l bg-accent/18" style={{ width: pct(data.nowMin) }} />}
        {timed.map((it) =>
          it.kind === "event" ? (
            <div
              key={it.key}
              className={`absolute top-3.5 h-2 bg-gcal ${(it.endMin ?? 0) <= data.nowMin ? "opacity-50" : ""}`}
              style={{ left: pct(it.startMin), width: `calc(${pct(it.endMin ?? it.startMin + 30)} - ${pct(it.startMin)})` }}
            />
          ) : (
            <div key={it.key} className="absolute top-2.5 h-4 w-[3px] rounded-sm bg-accent" style={{ left: pct(it.startMin) }} />
          ),
        )}
        {nowVisible && (
          <>
            <div className="absolute top-1 h-7 w-0.5 bg-ink" style={{ left: pct(data.nowMin) }} />
            <span className="absolute -top-3 -translate-x-1/2 font-mono text-[10px]" style={{ left: pct(data.nowMin) }}>{formatClock(data.nowMin)}</span>
          </>
        )}
        {ticks.map((h) => (
          <span key={h} className="absolute top-[30px] -translate-x-1/2 font-mono text-[10px] text-dim" style={{ left: pct(h * 60) }}>
            {String(h).padStart(2, "0")}
          </span>
        ))}
      </div>
      <AllDayChips agenda={data.agenda} />
      {timed.length ? (
        <div className="grid grid-cols-2 gap-2.5 min-[900px]:grid-cols-4">
          {timed.map((it) => {
            const past = (it.endMin ?? it.startMin + 30) <= data.nowMin;
            const isNext = it === next;
            return (
              <div
                key={it.key}
                className={`flex flex-col gap-1.5 rounded-lg border bg-panel px-3.5 py-3 ${isNext ? "border-accent" : "border-rule"} ${past || it.done ? "opacity-55" : ""}`}
              >
                <div className="flex items-center gap-1.5 font-mono text-[11px] text-muted">
                  <span className={`size-[7px] rounded-[2px] ${it.kind === "event" ? "bg-gcal" : "bg-accent"}`} />
                  {itemTime(it)}
                  {isNext && <span className="ml-auto font-sans text-[11px] font-semibold text-accent">Next</span>}
                </div>
                <span className={`text-[13px] ${it.done ? "line-through" : ""}`}>{it.title}</span>
              </div>
            );
          })}
        </div>
      ) : (
        <Empty>No timed events or tasks today.</Empty>
      )}
    </>
  );
}

/** Simple list: time · colour · title. Used on tablet and for "tomorrow". */
export function AgendaList({ agenda, nowMin, emptyText }: { agenda: DayAgenda; nowMin?: number; emptyText: string }) {
  const rows = [
    ...agenda.allDay.map((e) => ({ key: e.key, time: "All day", kind: "event" as const, title: e.title, dim: false })),
    ...agenda.timed.map((it) => ({
      key: it.key,
      time: itemTime(it),
      kind: it.kind,
      title: it.title,
      dim: it.done || (nowMin !== undefined && (it.endMin ?? it.startMin + 30) <= nowMin),
    })),
    ...agenda.anytime.map((it) => ({ key: it.key, time: "Any time", kind: "task" as const, title: it.title, dim: it.done })),
  ];
  if (!rows.length) return <Empty>{emptyText}</Empty>;
  return (
    <div className="flex flex-col">
      {rows.map((r, i) => (
        <div key={r.key} className={`flex min-h-11 items-center gap-3 ${i < rows.length - 1 ? "border-b border-rule" : ""} ${r.dim ? "opacity-55" : ""}`}>
          <span className="w-[92px] shrink-0 font-mono text-xs text-muted">{r.time}</span>
          <span className={`size-[7px] shrink-0 rounded-[2px] ${r.kind === "event" ? "bg-gcal" : "bg-accent"}`} />
          <span className="min-w-0 truncate">{r.title}</span>
        </div>
      ))}
    </div>
  );
}

/** Phone: the next upcoming item plus what follows. */
export function NextUpCard({ data }: D) {
  // Include events already in progress.
  const upcoming = data.agenda.timed.filter((t) => !t.done && Math.max(t.startMin, t.endMin ?? t.startMin) >= data.nowMin);
  const [next, after, ...rest] = upcoming;
  return (
    <Link href="/calendar" className="flex flex-col gap-2.5 rounded-xl border border-edge bg-card px-4 py-3.5">
      <div className="flex items-center justify-between">
        <span className="text-[11px] font-semibold tracking-[0.06em] text-dim uppercase">Next up</span>
        {next && <span className={`font-mono text-[11px] ${next.kind === "event" ? "text-gcal" : "text-accent"}`}>{next.startMin <= data.nowMin ? "now" : `in ${formatDuration(next.startMin - data.nowMin)}`}</span>}
      </div>
      {next ? (
        <div className="flex items-center gap-3">
          <span className={`h-[34px] w-[3px] rounded-sm ${next.kind === "event" ? "bg-gcal" : "bg-accent"}`} />
          <div className="flex min-w-0 flex-1 flex-col gap-0.5">
            <span className="truncate font-medium">{next.title}</span>
            <span className="font-mono text-xs text-muted">
              {itemTime(next)}
              {next.location ? ` · ${next.location}` : ""}
            </span>
          </div>
        </div>
      ) : (
        <span className="text-[13px] text-muted">Nothing else scheduled today.</span>
      )}
      {after && (
        <div className="flex items-center gap-2 border-t border-rule pt-2.5 text-xs text-muted">
          <span className="font-mono">{formatClock(after.startMin)}</span>
          <span className="truncate">{after.title}</span>
          {rest.length > 0 && <span className="ml-auto shrink-0 font-mono">+{rest.length} more</span>}
        </div>
      )}
    </Link>
  );
}

// ── Mini calendar ───────────────────────────────────────────────────
export function MiniMonth({ data }: D) {
  return (
    <div className="flex w-full max-w-[340px] shrink-0 flex-col gap-3">
      <h2 className="text-base font-semibold">{data.month.label}</h2>
      <div className="grid grid-cols-7 gap-y-0.5 text-center font-mono text-xs">
        {["M", "T", "W", "T", "F", "S", "S"].map((d, i) => (
          <span key={i} className="pb-1.5 text-[10px] text-dim">{d}</span>
        ))}
        {data.month.days.map((d) => (
          <span key={d.iso} className={`flex h-9 items-center justify-center ${d.inMonth ? "" : "text-faint"}`}>
            <span
              className={`flex size-[30px] flex-col items-center justify-center gap-px rounded-lg ${d.isToday ? "bg-accent font-semibold text-accent-ink" : ""}`}
            >
              {d.day}
              {!d.isToday && d.inMonth && (d.hasEvent || d.hasTask) && (
                <span className="flex gap-0.5">
                  {d.hasEvent && <span className="size-1 rounded-full bg-gcal" />}
                  {d.hasTask && <span className="size-1 rounded-full bg-accent" />}
                </span>
              )}
            </span>
          </span>
        ))}
      </div>
    </div>
  );
}
