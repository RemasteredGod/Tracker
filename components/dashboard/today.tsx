import Link from "next/link";
import { IconChevronRight, IconLock } from "@/components/icons";
import { MONTHS_LONG, activeFmt, formatClock, formatDuration, parseISO, weekdayIndex } from "@/lib/dates";

const WEEKDAYS_LONG = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];
import type { AgendaItem, DashboardData, TaskView } from "@/lib/types";
import { HabitTodayToggle, TaskCheck } from "./interactive";

type D = { data: DashboardData };

const card = "overflow-hidden rounded-xl border border-edge bg-card";
const row = "border-t border-rule";

function Empty({ children }: { children: React.ReactNode }) {
  return <p className={`${row} px-4 py-4 text-[14px] text-dim`}>{children}</p>;
}

function CardHead({ id, title, meta, href, hrefLabel = "See all" }: { id: string; title: string; meta?: string; href?: string; hrefLabel?: string }) {
  return (
    <div className="flex items-center justify-between gap-3 px-4 py-3">
      <h2 id={id} className="font-semicond text-[15px]">{title}</h2>
      {href ? (
        <Link href={href} className="text-[13px] font-semibold text-blue hover:underline">{hrefLabel}</Link>
      ) : (
        meta && <span className="text-[13px] text-dim">{meta}</span>
      )}
    </div>
  );
}

/** Upcoming timed items: what's next and what follows. */
function upcoming(data: DashboardData) {
  return data.agenda.timed.filter((t) => !t.done && Math.max(t.startMin, t.endMin ?? t.startMin) >= data.nowMin);
}

/** Weekday kicker, big condensed date, greeting; progress segments and pills on the right. */
export function TodayHeader({ data, compact = false }: D & { compact?: boolean }) {
  const total = data.todayTasks.length;
  const done = data.todayTasks.filter((t) => t.done).length;
  const left = data.openTodayCount + data.overdue.length;
  const pct = total ? Math.round((done / total) * 100) : 0;
  const weekday = WEEKDAYS_LONG[weekdayIndex(data.today)];
  const d = parseISO(data.today);
  const month = MONTHS_LONG[d.getUTCMonth()];
  const date = activeFmt().order === "mdy" ? `${month} ${d.getUTCDate()}` : `${d.getUTCDate()} ${month}`;
  const segments = Math.min(total, 24);

  return (
    <header className="flex flex-wrap items-end justify-between gap-x-10 gap-y-5">
      <div className="min-w-0">
        <div className="text-[15px] font-semibold text-muted">{weekday}</div>
        <h1 className={`font-cond leading-[.9] ${compact ? "text-[46px]" : "text-[60px]"}`}>{date}</h1>
        <p className="mt-2 text-muted">
          {data.greeting}, {data.name}. {left ? `${left} ${left === 1 ? "thing" : "things"} left today.` : "Nothing left today."}
        </p>
      </div>
      <div className={`flex flex-col gap-2.5 ${compact ? "w-full" : "w-full min-[1100px]:w-[340px]"}`}>
        <div className="flex items-baseline justify-between">
          <b className="text-[17px] font-extrabold" style={{ fontStretch: "80%" }}>{done} of {total} done</b>
          <span className="text-[13px] text-dim">{pct}%</span>
        </div>
        {segments > 0 ? (
          <div aria-hidden="true" className="grid gap-1" style={{ gridTemplateColumns: `repeat(${segments}, minmax(0, 1fr))` }}>
            {Array.from({ length: segments }, (_, i) => (
              <span key={i} className={`h-2 rounded-[2px] ${i < Math.round((done / total) * segments) ? "bg-solid" : "bg-edge"}`} />
            ))}
          </div>
        ) : (
          <div aria-hidden="true" className="h-2 rounded-[2px] bg-edge" />
        )}
        <div className="flex flex-wrap gap-2 text-[13.5px]">
          {data.topStreak && data.topStreak.days > 1 && (
            <span className="rounded-full bg-accent-soft px-2.5 py-1 font-bold text-accent-hover">{data.topStreak.days}-day streak</span>
          )}
          {data.habitsScheduledToday > 0 && (
            <Link href="/tracker" className="rounded-full border border-edge bg-card px-2.5 py-1 font-semibold hover:bg-raised">
              Habits {data.habitsDoneToday} of {data.habitsScheduledToday}
            </Link>
          )}
          <Link href="/growth" className="rounded-full border border-edge bg-card px-2.5 py-1 font-semibold hover:bg-raised">
            This week {data.week.done} of {data.week.total}
          </Link>
        </div>
      </div>
    </header>
  );
}

/** The next timed task or event, big time on the left. */
export function NextCard({ data }: D) {
  const [next, after, ...more] = upcoming(data);
  if (!next) {
    return (
      <section aria-label="Next" className={`${card} flex items-center gap-5 px-5 py-[18px]`}>
        <div className="font-cond text-[40px] leading-none text-dim">--:--</div>
        <div className="text-muted">Nothing else scheduled today.</div>
      </section>
    );
  }
  const soon = next.startMin <= data.nowMin ? "now" : `in ${formatDuration(next.startMin - data.nowMin)}`;
  const href = next.taskId ? `/tasks?task=${next.taskId}` : "/calendar";
  return (
    <section aria-label="Next" className={`${card} flex items-center gap-5 px-5 py-[18px]`}>
      <div className="font-cond text-[40px] leading-none">{formatClock(next.startMin)}</div>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-2.5">
          <b className="truncate text-[18px] font-bold">{next.title}</b>
          <span className="rounded-full bg-accent px-2 py-0.5 text-[12.5px] font-bold text-white">{soon}</span>
        </div>
        {after && (
          <div className="mt-0.5 truncate text-[13.5px] text-dim">
            Then {formatClock(after.startMin)} {after.title}{more.length ? ` · +${more.length} more` : ""}
          </div>
        )}
      </div>
      <Link href={href} className="shrink-0 rounded-lg border border-edge-2 px-3.5 py-2 text-[14px] font-semibold hover:bg-raised">Open</Link>
    </section>
  );
}

function taskMeta(t: TaskView): string {
  return [
    t.priority === "high" ? "High priority" : null,
    t.subtasks ? `subtasks ${t.subtasks.done}/${t.subtasks.total}` : null,
    t.goalTitle,
    ...t.tags.slice(0, 2).map((tag) => `#${tag}`),
    t.recurrence ? "repeats" : null,
  ].filter(Boolean).join(" · ");
}

function TaskLine({ task, time, tone = "ink" }: { task: TaskView; time?: string; tone?: "ink" | "warn" }) {
  const meta = taskMeta(task);
  return (
    <div className={`${row} flex items-start gap-3 px-4 py-[11px]`}>
      {time !== undefined && <span className="w-11 shrink-0 pt-px text-[14px] font-bold text-muted">{time}</span>}
      <span className="pt-0.5"><TaskCheck task={task} /></span>
      <div className="min-w-0 flex-1">
        <Link href={`/tasks?task=${task.id}`} className={`block truncate font-semibold hover:underline ${task.done ? "text-dim line-through" : ""}`}>{task.title}</Link>
        {meta && <div className="truncate text-[13px] text-dim">{meta}</div>}
      </div>
      {tone === "warn" && task.dueShort && <span className="shrink-0 text-[13px] font-semibold text-warn-ink">{task.dueShort}</span>}
    </div>
  );
}

function EventLine({ it }: { it: AgendaItem }) {
  const end = it.endMin !== null ? `–${formatClock(it.endMin)}` : "";
  return (
    <div className={`${row} flex items-start gap-3 px-4 py-[11px]`}>
      <span className="w-11 shrink-0 pt-px text-[14px] font-bold text-muted">{formatClock(it.startMin)}</span>
      <span aria-hidden="true" className="mt-1 size-[13px] shrink-0 rounded-[3px] bg-blue" />
      <div className="min-w-0 flex-1">
        <div className="truncate font-semibold">{it.title}</div>
        <div className="truncate text-[13px] text-dim">
          {formatClock(it.startMin)}{end}{it.location ? ` · ${it.location}` : ""} · Google, read-only
        </div>
      </div>
    </div>
  );
}

/** Overdue tasks in their own red-headed card. */
export function OverdueCard({ data }: D) {
  if (!data.overdue.length) return null;
  return (
    <section aria-labelledby="today-overdue" className={card}>
      <h2 id="today-overdue" className="font-semicond flex items-center gap-2 px-4 py-3 text-[15px] text-warn-ink">
        Overdue <span className="rounded-full bg-accent-soft px-[7px] text-[12.5px]">{data.overdue.length}</span>
      </h2>
      {data.overdue.map((t) => <TaskLine key={t.id} task={t} tone="warn" />)}
    </section>
  );
}

/** Tasks and Google events in one timeline with a track-red now line; done tasks fold away. */
export function PlanCard({ data }: D) {
  const byId = new Map([...data.todayTasks, ...data.overdue].map((t) => [t.id, t]));
  const timed = [...data.agenda.timed].sort((a, b) => a.startMin - b.startMin);
  const anytime = data.agenda.anytime.map((it) => (it.taskId ? byId.get(it.taskId) : undefined)).filter((t): t is TaskView => !!t);
  const isDone = (it: AgendaItem) => it.kind === "task" && (it.taskId ? byId.get(it.taskId)?.done : it.done);
  const open = timed.filter((it) => !isDone(it));
  const doneTimed = timed.filter(isDone);
  const openAny = anytime.filter((t) => !t.done);
  const doneAny = anytime.filter((t) => t.done);
  const doneCount = doneTimed.length + doneAny.length;

  const nowAt = open.findIndex((r) => r.startMin > data.nowMin);
  const now = (
    <div key="now" role="separator" aria-label={`Now, ${formatClock(data.nowMin)}`} className="flex items-center gap-2 px-4 py-1">
      <span className="text-[12px] font-extrabold text-accent">{formatClock(data.nowMin)}</span>
      <span className="h-[2px] flex-1 bg-accent" />
      <span className="size-2 rounded-full bg-accent" />
    </div>
  );
  const line = (it: AgendaItem) => {
    const t = it.taskId ? byId.get(it.taskId) : undefined;
    return it.kind === "task" && t ? <TaskLine key={it.key} task={t} time={formatClock(it.startMin)} /> : <EventLine key={it.key} it={it} />;
  };
  const items = open.map(line);
  if (open.length) items.splice(nowAt === -1 ? items.length : nowAt, 0, now);

  return (
    <section aria-labelledby="today-plan" className={card}>
      <div className="flex items-center justify-between px-4 py-3">
        <h2 id="today-plan" className="font-semicond text-[15px]">Plan</h2>
        <span className="flex items-center gap-3 text-[12.5px] text-dim">
          <span className="flex items-center gap-1.5"><span className="box-border size-2.5 rounded-[3px] border-2 border-ink" />Task</span>
          {data.calendar.configured && <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-[3px] bg-blue" />Google, read-only</span>}
        </span>
      </div>
      {data.agenda.allDay.length > 0 && (
        <div className="flex flex-wrap gap-1.5 px-4 pb-3">
          {data.agenda.allDay.map((e) => <span key={e.key} className="rounded-md bg-blue-soft px-2 py-1 text-[13px] font-semibold text-blue">{e.title}</span>)}
        </div>
      )}
      {items}
      {openAny.length > 0 && (
        <>
          <div className={`${row} bg-raised px-4 py-1.5 text-[12.5px] font-bold tracking-[.06em] text-dim uppercase`}>Any time</div>
          {openAny.map((t) => <TaskLine key={t.id} task={t} />)}
        </>
      )}
      {!open.length && !openAny.length && <Empty>{doneCount ? "All done for today." : "Nothing planned today. Press N to capture a task."}</Empty>}
      {doneCount > 0 && (
        <details className="group">
          <summary className={`${row} flex cursor-pointer list-none items-center gap-2.5 bg-raised px-4 py-3 font-semibold text-muted hover:text-ink`}>
            <IconChevronRight size={16} strokeWidth={2.2} className="transition-transform group-open:rotate-90" />
            {doneCount} done
          </summary>
          {doneTimed.map(line)}
          {doneAny.map((t) => <TaskLine key={t.id} task={t} />)}
        </details>
      )}
    </section>
  );
}

/** Habits: round check, name and schedule, streak and best. */
export function HabitsCard({ data }: D) {
  return (
    <section aria-labelledby="today-habits" data-spotlight="habits" className={card}>
      <CardHead id="today-habits" title="Habits" meta={`${data.habitsDoneToday} of ${data.habitsScheduledToday}`} />
      {data.habits.length ? (
        data.habits.map((h) => (
          <div key={h.id} className={`${row} flex items-center gap-3 px-4 py-[9px]`}>
            {h.scheduledToday ? (
              <HabitTodayToggle habit={h} variant="ring" />
            ) : (
              <span className="flex size-8 shrink-0 items-center justify-center" title="Not scheduled today">
                <span className="size-[26px] rounded-full border-2 border-dashed border-edge-2" />
              </span>
            )}
            <div className="min-w-0 flex-1">
              <div className="truncate font-semibold">{h.name}</div>
              <div className="text-[12.5px] text-dim">{h.frequencyLabel ?? "Every day"}</div>
            </div>
            <div className="text-right leading-tight">
              <div className={`text-[14px] font-bold ${h.todayDone ? "text-accent-hover" : "text-ink"}`}>{h.streakLabel}</div>
              {h.bestLabel && <div className="text-[12px] text-dim">{h.bestLabel}</div>}
            </div>
          </div>
        ))
      ) : (
        <Empty>No habits yet. Add some on the Habits page.</Empty>
      )}
    </section>
  );
}

/** Goals: title, percent, corral-blue bar, kind and progress line. */
export function GoalsCard({ data, limit }: D & { limit?: number }) {
  const goals = limit ? data.goals.slice(0, limit) : data.goals;
  return (
    <section aria-labelledby="today-goals" className={card}>
      <CardHead id="today-goals" title="Goals" href="/goals" />
      {goals.length ? (
        goals.map((g) => (
          <Link key={g.id} href={`/goals/${g.id}`} className={`${row} block px-4 pt-[11px] pb-[13px] hover:bg-raised`}>
            <div className="flex justify-between gap-3">
              <span className="truncate font-semibold">{g.title}</span>
              <b className="text-[14px]">{g.pct}%</b>
            </div>
            <div className="mt-[7px] mb-[5px] h-1.5 overflow-hidden rounded-[3px] bg-active" role="img" aria-label={`${g.pct}%`}>
              <i className="block h-full rounded-[3px] bg-blue" style={{ width: `${Math.max(0, Math.min(100, g.pct))}%` }} />
            </div>
            <div className="truncate text-[12.5px] text-dim">{g.meta}</div>
          </Link>
        ))
      ) : (
        <Empty>No active goals.</Empty>
      )}
    </section>
  );
}

/** Google Calendar status line; silent when the calendar is off. */
export function CalendarNote({ data, className = "" }: D & { className?: string }) {
  const c = data.calendar;
  if (!c.configured && !c.error) return null;
  const text = c.error ? c.error : `Google events are read-only · synced ${c.syncedMinutesAgo ? `${c.syncedMinutesAgo} min ago` : "just now"}`;
  return (
    <div className={`flex items-center gap-1.5 text-[12.5px] ${c.error ? "text-warn-ink" : "text-dim"} ${className}`}>
      <IconLock size={12} /> <span>{text}</span>
    </div>
  );
}
