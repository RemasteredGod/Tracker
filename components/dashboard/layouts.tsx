import Link from "next/link";
import { QuickAddInline } from "@/components/quick-add";
import type { DashboardData } from "@/lib/types";
import {
  CalendarNote, DayBand, GoalRows, HabitRows, HabitToday, PlanList, SectionHead, TaskSections, WeekLink,
} from "./bandha";
import { AgendaHourGrid, AgendaTimeline, Legend, MiniMonth } from "./sections";

type D = { data: DashboardData };

function SideColumn({ data }: D) {
  return (
    <div className="flex flex-col gap-6">
      <section aria-label="Habits" data-spotlight="habits" className="flex flex-col">
        <SectionHead title="Habits" meta={`${data.habitsDoneToday} of ${data.habitsScheduledToday} today`} href="/tracker" />
        <HabitRows data={data} />
      </section>
      <section aria-label="Goals" className="flex flex-col">
        <SectionHead title="Goals" meta={`${data.goals.length} active`} href="/goals" />
        <GoalRows data={data} />
      </section>
      <WeekLink data={data} />
      <CalendarNote data={data} />
    </div>
  );
}

/** 1440px+ landscape: tasks and habits side by side, agenda panel on the right. */
export function WideDashboard({ data }: D) {
  return (
    <div className="flex min-h-dvh">
      <div className="flex min-w-0 flex-1 flex-col">
        <DayBand data={data} />
        <div className="grid grid-cols-[minmax(0,1fr)_minmax(0,0.8fr)] gap-10 px-8 py-6">
          <div className="flex flex-col gap-4">
            <QuickAddInline />
            <TaskSections data={data} variant="full" withTomorrow />
          </div>
          <SideColumn data={data} />
        </div>
      </div>
      <aside aria-label="Today's agenda" className="sticky top-0 flex h-dvh w-[360px] shrink-0 flex-col gap-3 overflow-y-auto border-l border-rule bg-panel px-6 py-7">
        <div className="flex items-baseline justify-between">
          <h2 className="text-[20px] font-bold">Agenda</h2>
          <Link href="/calendar" className="text-[14px] text-muted hover:text-ink">Open calendar</Link>
        </div>
        <div className="flex items-center justify-between text-[13px] text-muted">
          <span>{data.agenda.timed.length} timed · {data.agenda.allDay.length} all day</span>
          <Legend google="Google, read-only" />
        </div>
        {data.agenda.allDay.length > 0 && (
          <div className="flex flex-wrap gap-1.5">
            {data.agenda.allDay.map((e) => <span key={e.key} className="rounded-md bg-gcal/16 px-2 py-1 text-[13px]">{e.title}</span>)}
          </div>
        )}
        <div className="pt-2"><AgendaHourGrid data={data} /></div>
        <CalendarNote data={data} className="mt-auto pt-2" />
      </aside>
    </div>
  );
}

/** Rotated monitor: band, agenda timeline, then everything stacked using the height. */
export function VerticalDashboard({ data }: D) {
  return (
    <div className="flex flex-col">
      <DayBand data={data} />
      <div className="flex flex-col gap-8 px-8 py-6">
        <QuickAddInline />
        <section aria-label="Today's agenda" className="flex flex-col gap-3">
          <div className="flex items-center justify-between">
            <h2 className="text-[17px] font-bold">Agenda</h2>
            <Legend google="Google, read-only" />
          </div>
          <AgendaTimeline data={data} />
          <CalendarNote data={data} />
        </section>
        <TaskSections data={data} variant="full" withTomorrow />
        <div className="grid grid-cols-2 gap-10">
          <section aria-label="Habits" data-spotlight="habits" className="flex flex-col">
            <SectionHead title="Habits" meta={`${data.habitsDoneToday} of ${data.habitsScheduledToday} today`} href="/tracker" />
            <HabitRows data={data} />
          </section>
          <section aria-label="Goals" className="flex flex-col">
            <SectionHead title="Goals" meta={`${data.goals.length} active`} href="/goals" />
            <GoalRows data={data} />
          </section>
        </div>
        <div className="flex flex-wrap gap-10">
          <MiniMonth data={data} />
          <div className="min-w-[260px] flex-1"><WeekLink data={data} /></div>
        </div>
      </div>
    </div>
  );
}

/** Tablets and 1024-1439px desktops: Overdue + Plan on the left, habits and goals on the right. */
export function TabletDashboard({ data }: D) {
  return (
    <div className="flex flex-col">
      <DayBand data={data} />
      <div className="grid grid-cols-1 gap-8 px-6 py-6 min-[1000px]:grid-cols-[minmax(0,1fr)_340px] min-[1000px]:gap-10 min-[1000px]:px-8">
        <div className="flex flex-col gap-5">
          <QuickAddInline />
          <TaskSections data={data} variant="full" showOverdueOnly />
          <PlanList data={data} variant="full" />
        </div>
        <SideColumn data={data} />
      </div>
    </div>
  );
}

/** Phones: band, habits row, Overdue, Plan. Capture lives in the tab bar. */
export function PhoneDashboard({ data }: D) {
  return (
    <div className="flex flex-col pb-[calc(100px+env(safe-area-inset-bottom))]">
      <DayBand data={data} compact />
      <div className="flex flex-col gap-5 px-5 py-5">
        <HabitToday data={data} />
        <TaskSections data={data} variant="phone" showOverdueOnly />
        <PlanList data={data} variant="phone" />
        <section aria-label="Goals" className="flex flex-col">
          <SectionHead title="Goals" meta={`${data.goals.length} active`} href="/goals" />
          <GoalRows data={data} limit={3} />
        </section>
        <WeekLink data={data} />
      </div>
    </div>
  );
}
