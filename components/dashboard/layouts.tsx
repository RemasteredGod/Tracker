import Link from "next/link";
import { IconFlame, IconGrowth } from "@/components/icons";
import { QuickAddButton, QuickAddInline } from "@/components/quick-add";
import { Avatar } from "@/components/shell/nav";
import type { DashboardData } from "@/lib/types";
import {
  AgendaHourGrid, AgendaList, AgendaTimeline, CalendarFootnote, Card, CardHeader, GoalList, GreetingSubline,
  HabitChecklist, HabitCircles, HabitGrid, Legend, MiniMonth, NextUpCard, PhoneTaskList, TaskGroups, taskMeta,
  WeekStats,
} from "./sections";

type D = { data: DashboardData };

/** ≥1440px landscape: 3-column grid + agenda panel on the right. */
export function WideDashboard({ data }: D) {
  return (
    <div className="flex min-h-dvh">
      <div className="flex min-w-0 flex-1 flex-col gap-[22px] px-8 py-7">
        <header className="flex items-end justify-between gap-6">
          <div className="flex min-w-0 flex-col gap-1.5">
            <h1 className="text-2xl font-semibold tracking-[-0.02em]">{data.greeting}, {data.name}</h1>
            <GreetingSubline data={data} className="text-xs" />
          </div>
          <QuickAddInline className="w-[440px] max-w-[45%] shrink-0 -mb-5" />
        </header>

        <div className="grid grid-cols-3 gap-[18px]">
          <Card label="Today's tasks" className="col-span-2 gap-2.5 px-5 py-[18px]">
            <CardHeader title="Today’s tasks" meta={taskMeta(data)} href="/tasks" linkLabel="All tasks →" />
            <TaskGroups data={data} variant="full" />
          </Card>

          <Card label="This week" className="min-h-[300px] gap-4 px-5 py-[18px]">
            <CardHeader title="This week" meta={data.week.label} href="/growth" linkLabel="Growth →" />
            <WeekStats data={data} />
          </Card>

          <Card label="Habits this week" className="col-span-2 gap-2.5 px-5 py-[18px]">
            <CardHeader title="Habits" meta={`today ${data.habitsDoneToday} / ${data.habitsScheduledToday}`} href="/tracker" linkLabel="Tracker →" />
            <HabitGrid data={data} />
          </Card>

          <Card label="Goal progress" className="gap-4 px-5 py-[18px]">
            <CardHeader title="Goals" meta={`${data.goals.length} active`} href="/goals" linkLabel="All goals →" />
            <GoalList data={data} />
          </Card>
        </div>
      </div>

      <aside aria-label="Today's agenda" className="sticky top-0 flex h-dvh w-[360px] shrink-0 flex-col gap-4 overflow-y-auto border-l border-edge bg-panel px-[22px] py-7">
        <div className="flex items-end justify-between">
          <div className="flex flex-col gap-0.5">
            <h2 className="text-base font-semibold">Today</h2>
            <span className="font-mono text-xs text-muted">{data.todayShort}</span>
          </div>
          <Legend />
        </div>
        {data.agenda.allDay.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {data.agenda.allDay.map((e) => (
              <span key={e.key} className="rounded-md bg-gcal/16 px-2 py-1 text-xs">{e.title}</span>
            ))}
          </div>
        )}
        <div className="pt-2">
          <AgendaHourGrid data={data} />
        </div>
        {data.agenda.anytime.length > 0 && (
          <div className="flex flex-col gap-1">
            <span className="text-[11px] font-semibold tracking-[0.06em] text-dim uppercase">Any time</span>
            {data.agenda.anytime.map((t) => (
              <span key={t.key} className={`truncate text-xs ${t.done ? "text-dim line-through" : "text-muted"}`}>{t.title}</span>
            ))}
          </div>
        )}
        <CalendarFootnote data={data} className="mt-auto pt-2" />
      </aside>
    </div>
  );
}

/** Rotated monitor: everything stacked, using the height. */
export function VerticalDashboard({ data }: D) {
  return (
    <div className="flex flex-col gap-6 p-8">
      <header className="flex flex-wrap items-end justify-between gap-6">
        <div className="flex min-w-0 flex-col gap-1.5">
          <h1 className="text-[26px] font-semibold tracking-[-0.02em]">{data.greeting}, {data.name}</h1>
          <GreetingSubline data={data} className="text-[13px]" />
        </div>
        <QuickAddInline className="w-[360px] max-w-full -mb-5" />
      </header>

      <Card label="Today's agenda" className="gap-4 px-[22px] py-5">
        <div className="flex items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h2 className="text-base font-semibold">Today’s agenda</h2>
            <span className="font-mono text-xs text-dim">
              {data.agenda.timed.filter((t) => t.kind === "event").length + data.agenda.allDay.length} events ·{" "}
              {data.agenda.timed.filter((t) => t.kind === "task").length} timed tasks
            </span>
          </div>
          <Legend google="Google (read-only)" />
        </div>
        <AgendaTimeline data={data} />
        <CalendarFootnote data={data} />
      </Card>

      <Card label="Tasks" className="gap-2 px-[22px] py-5 text-sm">
        <CardHeader size="lg" title="Tasks" meta={taskMeta(data, true)} href="/tasks" linkLabel="All tasks →" />
        <TaskGroups data={data} variant="full" withTomorrow />
      </Card>

      <Card label="Habit tracker" className="gap-2.5 px-[22px] py-5">
        <CardHeader size="lg" title="Habits" meta={`today ${data.habitsDoneToday} / ${data.habitsScheduledToday} · week ${data.week.habitsPct}%`} href="/tracker" linkLabel="Tracker →" />
        <HabitGrid data={data} large />
      </Card>

      <Card label="Goal progress" className="gap-4 px-[22px] py-5 text-sm">
        <CardHeader size="lg" title="Goals" meta={`${data.goals.length} active`} href="/goals" linkLabel="All goals →" />
        <GoalList data={data} columns={2} />
      </Card>

      <Card label="Mini calendar" className="flex-row flex-wrap gap-8 px-[22px] py-5">
        <MiniMonth data={data} />
        <div className="flex min-w-[260px] flex-1 flex-col gap-2.5 border-edge min-[900px]:border-l min-[900px]:pl-8">
          <div className="flex items-baseline justify-between">
            <h3 className="text-sm font-semibold">{data.tomorrowShort}</h3>
            <Link href="/calendar" className="text-[13px] text-muted hover:text-ink">Open calendar →</Link>
          </div>
          <AgendaList agenda={data.tomorrowAgenda} emptyText="Nothing planned for tomorrow." />
        </div>
      </Card>
    </div>
  );
}

/** Tablets and small laptops: 2-column cards under a top bar. */
export function TabletDashboard({ data }: D) {
  return (
    <div className="flex flex-col gap-5 p-6 text-sm">
      <div className="flex flex-col gap-1.5">
        <h1 className="text-2xl font-semibold tracking-[-0.02em]">{data.greeting}, {data.name}</h1>
        <GreetingSubline data={data} className="text-[13px]" />
      </div>

      <div className="grid grid-cols-2 gap-4">
        <Card label="Today's tasks" className="col-span-2 gap-2 px-[18px] py-4">
          <CardHeader title="Today’s tasks" meta={taskMeta(data)} href="/tasks" linkLabel="All tasks →" />
          <TaskGroups data={data} variant="compact" />
        </Card>

        <Card label="Today's calendar" className="gap-2.5 px-[18px] py-4">
          <CardHeader title="Calendar" meta={data.todayShort} href="/calendar" linkLabel="Open →" />
          <AgendaList agenda={data.agenda} nowMin={data.nowMin} emptyText="Nothing on the calendar today." />
          <CalendarFootnote data={data} className="mt-auto pt-1" />
        </Card>

        <Card label="Habit check-in" className="gap-1.5 px-[18px] py-4">
          <CardHeader title="Habits" meta={`${data.habitsDoneToday} / ${data.habitsScheduledToday} today`} href="/tracker" linkLabel="Tracker →" />
          <HabitChecklist data={data} />
        </Card>

        <Card label="Goal progress" className="gap-3.5 px-[18px] py-4">
          <CardHeader title="Goals" meta={`${data.goals.length} active`} href="/goals" linkLabel="All →" />
          <GoalList data={data} />
        </Card>

        <Card label="This week" className="gap-3.5 px-[18px] py-4">
          <CardHeader title="This week" meta={data.week.label} href="/growth" linkLabel="Growth →" />
          <WeekStats data={data} chartHeight={110} big={false} />
        </Card>
      </div>
    </div>
  );
}

/** Phones: single column, bottom tabs, floating quick-add. */
export function PhoneDashboard({ data }: D) {
  return (
    <div className="flex flex-col gap-5 px-5 pt-6 pb-[calc(100px+env(safe-area-inset-bottom))] text-sm">
      <header className="flex flex-col gap-3">
        <div className="flex items-start justify-between">
          <div className="flex min-w-0 flex-col gap-1">
            <span className="font-mono text-xs text-muted">{data.todayShort}</span>
            <h1 className="text-[22px] font-semibold tracking-[-0.02em]">{data.greeting}, {data.name}</h1>
          </div>
          <div className="-mr-2 flex gap-1">
            <Link href="/growth" aria-label="Growth" className="flex size-11 items-center justify-center rounded-[10px] text-muted">
              <IconGrowth size={20} />
            </Link>
            <Link href="/settings" aria-label="Settings" className="flex size-11 items-center justify-center">
              <Avatar name={data.name} size={30} />
            </Link>
          </div>
        </div>
        <div className="flex flex-wrap gap-2">
          {data.topStreak && (
            <span className="flex h-7 items-center gap-1.5 rounded-full border border-edge bg-card px-2.5 text-xs">
              <IconFlame size={13} className="text-accent" />
              {data.topStreak.days}-day streak
            </span>
          )}
          <span className="flex h-7 items-center rounded-full border border-edge bg-card px-2.5 text-xs text-muted">
            Habits <span className="ml-1.5 font-mono text-ink">{data.habitsDoneToday}/{data.habitsScheduledToday}</span>
          </span>
          <span className="flex h-7 items-center rounded-full border border-edge bg-card px-2.5 text-xs text-muted">
            This week <span className="ml-1.5 font-mono text-ink">{data.week.done}/{data.week.total}</span>
          </span>
        </div>
      </header>

      <NextUpCard data={data} />
      <PhoneTaskList data={data} />
      <HabitCircles data={data} />

      <section aria-label="Goal progress" className="flex flex-col gap-3 text-[13px]">
        <div className="flex items-center justify-between">
          <h2 className="text-base font-semibold">Goals</h2>
          <Link href="/goals" className="text-[13px] text-muted">All</Link>
        </div>
        <GoalList data={data} limit={3} showMeta={false} />
      </section>

      <QuickAddButton variant="fab" />
    </div>
  );
}
