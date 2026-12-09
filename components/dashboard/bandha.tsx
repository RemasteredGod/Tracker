import Link from "next/link";
import { Diamond } from "@/components/diamond";
import { IconChevronRight, IconLock } from "@/components/icons";
import { formatClock, formatDuration } from "@/lib/dates";
import type { AgendaItem, DashboardData, HabitCell, TaskView } from "@/lib/types";
import { HabitTodayToggle, TaskRow } from "./interactive";

type D = { data: DashboardData };

const DAY_START = 8 * 60;
const DAY_END = 22 * 60;

function Empty({ children }: { children: React.ReactNode }) {
  return <p className="py-3 text-[14px] text-dim">{children}</p>;
}

/** Section heading: sentence case, count or meta on the right. */
export function SectionHead({ title, meta, tone = "ink", href }: { title: string; meta?: string; tone?: "ink" | "warn"; href?: string }) {
  const h = <h2 className={`text-[17px] font-bold ${tone === "warn" ? "text-warn" : "text-ink"}`}>{title}</h2>;
  return (
    <div className="flex items-baseline justify-between gap-3 pt-1 pb-1">
      {href ? <Link href={href} className="hover:text-accent-hover">{h}</Link> : h}
      {meta && <span className={`font-mono text-[13px] ${tone === "warn" ? "text-warn" : "text-muted"}`}>{meta}</span>}
    </div>
  );
}

/** Madder day band: date, greeting line, Next block, day-progress line. Colours are fixed (dark ink on madder). */
export function DayBand({ data, compact = false }: D & { compact?: boolean }) {
  const events = data.agenda.timed.filter((t) => t.kind === "event").length + data.agenda.allDay.length;
  const counts = [
    `${data.openTodayCount} ${data.openTodayCount === 1 ? "task" : "tasks"}`,
    ...(data.overdue.length ? [`${data.overdue.length} overdue`] : []),
    ...(events ? [`${events} ${events === 1 ? "event" : "events"}`] : []),
  ].join(", ");
  const upcoming = data.agenda.timed.filter((t) => !t.done && Math.max(t.startMin, t.endMin ?? t.startMin) >= data.nowMin);
  const [next, after] = upcoming;
  const pct = Math.min(100, Math.max(0, ((data.nowMin - DAY_START) / (DAY_END - DAY_START)) * 100));

  return (
    <header className="bg-accent px-5 pt-6 pb-4 text-[#1a0905] sm:px-8 sm:pt-8">
      <div className="flex flex-col gap-4 min-[1100px]:flex-row min-[1100px]:items-start min-[1100px]:justify-between">
        <div className="min-w-0">
          <h1 className={`font-bold tracking-[-0.01em] ${compact ? "text-[30px]" : "text-[30px] sm:text-[40px]"}`} style={{ lineHeight: 1.05, fontStretch: "115%" }}>
            {data.todayLong}
          </h1>
          <p className="mt-1 text-[15px] font-medium">{data.greeting}, {data.name} · {counts}</p>
        </div>
        <Link
          href="/calendar"
          className="flex min-w-0 items-center gap-4 rounded-2xl bg-[#1a0905] px-4 py-3 text-[#eee8dc] min-[1100px]:w-[440px] min-[1100px]:shrink-0"
        >
          <div className="flex flex-col">
            <span className="text-[13px] font-semibold text-[#e5603f]">Next</span>
            <span className="font-mono text-[22px] leading-none">{next ? formatClock(next.startMin) : "--:--"}</span>
          </div>
          <div className="min-w-0 flex-1">
            <div className="truncate text-[16px] font-bold">{next ? next.title : "Nothing else scheduled today"}</div>
            {next && (
              <div className="truncate text-[13px] text-[#b0adc2]">
                {next.startMin <= data.nowMin ? "now" : `in ${formatDuration(next.startMin - data.nowMin)}`}
                {after ? ` · then ${after.title} at ${formatClock(after.startMin)}` : ""}
              </div>
            )}
          </div>
          <IconChevronRight size={18} className="shrink-0 text-[#b0adc2]" />
        </Link>
      </div>
      <div className="mt-4 flex items-center gap-3 font-mono text-[13px]" role="img" aria-label={`Day progress, now ${formatClock(data.nowMin)}`}>
        <span>{formatClock(DAY_START)}</span>
        <span className="relative h-1 flex-1 rounded-full bg-[#1a0905]/25">
          <span className="absolute inset-y-0 left-0 rounded-full bg-[#1a0905]" style={{ width: `${pct}%` }} />
        </span>
        <span>now {formatClock(data.nowMin)}</span>
        <span className="hidden sm:inline">{formatClock(DAY_END)}</span>
      </div>
    </header>
  );
}

/** Overdue, Today (and Tomorrow) as plain rows with rules. */
export function TaskSections({ data, variant, withTomorrow = false, showOverdueOnly = false }: D & { variant: "full" | "phone"; withTomorrow?: boolean; showOverdueOnly?: boolean }) {
  const doneToday = data.todayTasks.filter((t) => t.done).length;
  const block = (title: string, tasks: TaskView[], meta: string, tone: "ink" | "warn" = "ink") =>
    tasks.length > 0 && (
      <section aria-label={title} key={title} className="flex flex-col">
        <SectionHead title={title} meta={meta} tone={tone} />
        {tasks.map((t, i) => <TaskRow key={t.id} task={t} variant={variant} last={i === tasks.length - 1} />)}
      </section>
    );
  const none = !data.overdue.length && !data.todayTasks.length;
  return (
    <div className="flex flex-col gap-5">
      {block("Overdue", data.overdue, String(data.overdue.length), "warn")}
      {!showOverdueOnly && block("Today", data.todayTasks, `${doneToday} of ${data.todayTasks.length} done`)}
      {withTomorrow && !showOverdueOnly && block("Tomorrow", data.tomorrowTasks, String(data.tomorrowTasks.length))}
      {none && !showOverdueOnly && <Empty>Nothing due. Capture a task above.</Empty>}
    </div>
  );
}

function PlanRow({ it, task, variant }: { it: AgendaItem; task: TaskView | undefined; variant: "full" | "phone" }) {
  const time = it.endMin !== null && it.kind === "event" ? `${formatClock(it.startMin)}-${formatClock(it.endMin)}` : formatClock(it.startMin);
  if (it.kind === "task" && task) return <TaskRow task={task} variant={variant} />;
  return (
    <div className="flex min-h-11 items-center gap-3 border-b border-rule">
      <span className="flex w-5 shrink-0 justify-center"><span className="size-2 rounded-[2px] bg-gcal" /></span>
      <span className="min-w-0 flex-1 truncate">
        {it.title}
        {it.location && <span className="text-[13px] text-dim"> · {it.location}</span>}
      </span>
      <span className="font-mono text-[13px] text-gcal-ink">{time}</span>
    </div>
  );
}

/** Tasks and Google events in one chronological plan, with a madder now line. */
export function PlanList({ data, variant }: D & { variant: "full" | "phone" }) {
  const byId = new Map([...data.todayTasks, ...data.overdue].map((t) => [t.id, t]));
  const rows = [...data.agenda.timed].sort((a, b) => a.startMin - b.startMin);
  const nowAt = rows.findIndex((r) => r.startMin > data.nowMin);
  const now = (
    <div key="now" className="flex items-center gap-2 py-1 font-mono text-[12px] text-accent" role="separator" aria-label={`Now ${formatClock(data.nowMin)}`}>
      {formatClock(data.nowMin)}
      <span className="h-[2px] flex-1 bg-accent" />
    </div>
  );
  const items = rows.map((it) => <PlanRow key={it.key} it={it} task={it.taskId ? byId.get(it.taskId) : undefined} variant={variant} />);
  if (nowAt === -1) items.push(now);
  else items.splice(nowAt, 0, now);
  return (
    <section aria-label="Plan" className="flex flex-col">
      <div className="flex items-baseline justify-between gap-3 pb-1">
        <h2 className="text-[17px] font-bold">Plan</h2>
        <span className="flex items-center gap-3 text-[13px] text-muted">
          <span className="flex items-center gap-1.5"><Diamond size={12} />Task</span>
          <span className="flex items-center gap-1.5"><span className="size-2 rounded-[2px] bg-gcal" />Google, read-only</span>
        </span>
      </div>
      {data.agenda.allDay.length > 0 && (
        <div className="flex flex-wrap gap-1.5 pb-2">
          {data.agenda.allDay.map((e) => <span key={e.key} className="rounded-md bg-gcal/16 px-2 py-1 text-[13px]">{e.title}</span>)}
        </div>
      )}
      {rows.length ? items : <Empty>Nothing timed today.</Empty>}
      {data.agenda.anytime.length > 0 && (
        <>
          <div className="pt-3 pb-1 text-[13px] text-dim">Any time</div>
          {data.agenda.anytime.map((it) => {
            const t = it.taskId ? byId.get(it.taskId) : undefined;
            return t ? <TaskRow key={it.key} task={t} variant={variant} /> : null;
          })}
        </>
      )}
    </section>
  );
}

function CellDiamond({ cell, size }: { cell: HabitCell; size: number }) {
  if (cell === "off") return <Diamond size={size} dashed color="var(--color-ghost-2)" />;
  if (cell === "future") return <Diamond size={size} dashed color="var(--color-ghost)" />;
  if (cell === "done") return <Diamond size={size} done />;
  return <Diamond size={size} color="var(--color-ghost)" />;
}

/** One row per habit: name, a week of diamonds touching tip to tip, streak. */
export function HabitRows({ data }: D) {
  if (!data.habits.length) return <Empty>No habits yet. Add some on the Habits page.</Empty>;
  return (
    <div className="flex flex-col">
      {data.habits.map((h, i) => (
        <div key={h.id} className={`flex min-h-11 items-center gap-3 ${i < data.habits.length - 1 ? "border-b border-rule" : ""}`}>
          <span className="min-w-0 flex-1 truncate">
            {h.name}
            {h.frequencyLabel && <span className="ml-1.5 text-[12px] text-dim">{h.frequencyLabel}</span>}
          </span>
          <span className="flex shrink-0 items-center" role="group" aria-label={`${h.name}, this week`}>
            {h.week.map((c, di) =>
              di === h.todayIndex && h.scheduledToday ? (
                <span key={di} className="w-[26px]"><HabitTodayToggle habit={h} variant="square-lg" /></span>
              ) : (
                <span key={di} className="flex w-[22px] justify-center"><CellDiamond cell={c} size={22} /></span>
              ),
            )}
          </span>
          <span className={`w-9 shrink-0 text-right font-mono text-[13px] ${h.currentStreakDays > 0 ? "text-done" : "text-muted"}`}>{h.streakLabel}</span>
        </div>
      ))}
    </div>
  );
}

/** Phone habits row: today's diamonds to tick. */
export function HabitToday({ data }: D) {
  const habits = data.habits.filter((h) => h.scheduledToday);
  return (
    <section aria-label="Habit check-in" data-spotlight="habits" className="flex flex-col gap-1">
      <SectionHead title="Habits" meta={`${data.habitsDoneToday} of ${data.habitsScheduledToday} today`} href="/tracker" />
      {habits.length ? (
        <div className="grid grid-cols-5 gap-x-1.5 gap-y-2">
          {habits.map((h) => <HabitTodayToggle key={h.id} habit={h} variant="circle" />)}
        </div>
      ) : (
        <Empty>No habits scheduled today.</Empty>
      )}
    </section>
  );
}

export function GoalRows({ data, limit }: D & { limit?: number }) {
  const goals = limit ? data.goals.slice(0, limit) : data.goals;
  if (!goals.length) return <Empty>No active goals.</Empty>;
  return (
    <div className="flex flex-col">
      {goals.map((g, i) => (
        <Link key={g.id} href={`/goals/${g.id}`} className={`flex min-h-11 items-center gap-3 hover:text-accent-hover ${i < goals.length - 1 ? "border-b border-rule" : ""}`}>
          <span className="min-w-0 flex-1 truncate">{g.title}</span>
          <span className="h-1.5 w-28 shrink-0 rounded-full bg-heat-0" role="img" aria-label={`${g.pct}%`}>
            <span className="block h-1.5 rounded-full bg-done" style={{ width: `${Math.max(0, Math.min(100, g.pct))}%` }} />
          </span>
          <span className="w-10 shrink-0 text-right font-mono text-[13px]">{g.pct}%</span>
        </Link>
      ))}
    </div>
  );
}

export function WeekLink({ data }: D) {
  const w = data.week;
  return (
    <Link href="/growth" className="flex items-center justify-between rounded-2xl bg-card px-5 py-4 hover:bg-raised">
      <span>
        <span className="block text-[16px] font-bold">This week</span>
        <span className="block text-[14px] text-muted">{w.done} of {w.total} done · habits {w.habitsPct}%</span>
      </span>
      <IconChevronRight size={18} className="text-dim" />
    </Link>
  );
}

export function CalendarNote({ data, className = "" }: D & { className?: string }) {
  const c = data.calendar;
  if (!c.configured && !c.error) return null; // Google Calendar is off: say nothing.
  const text = c.error ? c.error : `Google events are read-only · synced ${c.syncedMinutesAgo ? `${c.syncedMinutesAgo} min ago` : "just now"}`;
  return (
    <div className={`flex items-center gap-1.5 text-[12px] ${c.error ? "text-warn-ink" : "text-dim"} ${className}`}>
      <IconLock size={12} /> <span>{text}</span>
    </div>
  );
}
