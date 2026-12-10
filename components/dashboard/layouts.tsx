import type { DashboardData } from "@/lib/types";
import { CalendarNote, GoalsCard, HabitsCard, NextCard, OverdueCard, PlanCard, TodayHeader } from "./today";

type D = { data: DashboardData };

/** Landscape (tablet, laptop, wide): Next, Overdue and Plan on the left; Habits and Goals in a 380px column. */
function Horizontal({ data }: D) {
  return (
    <div className="flex flex-col gap-6 px-6 pt-7 pb-8 min-[1000px]:px-10">
      <TodayHeader data={data} />
      <div className="flex flex-col gap-6 min-[1000px]:flex-row min-[1000px]:items-start">
        <div className="flex min-w-0 flex-1 flex-col gap-4">
          <NextCard data={data} />
          <OverdueCard data={data} />
          <PlanCard data={data} />
          <CalendarNote data={data} />
        </div>
        <div className="flex flex-col gap-4 min-[1000px]:w-[380px] min-[1000px]:shrink-0">
          <HabitsCard data={data} />
          <GoalsCard data={data} />
        </div>
      </div>
    </div>
  );
}

export function WideDashboard({ data }: D) {
  return <Horizontal data={data} />;
}

export function TabletDashboard({ data }: D) {
  return <Horizontal data={data} />;
}

/** Rotated monitor: everything stacked, Habits and Goals side by side at the bottom. */
export function VerticalDashboard({ data }: D) {
  return (
    <div className="flex flex-col gap-5 px-9 pt-8 pb-10">
      <TodayHeader data={data} compact />
      <NextCard data={data} />
      <OverdueCard data={data} />
      <PlanCard data={data} />
      <CalendarNote data={data} />
      <div className="grid grid-cols-2 gap-4">
        <HabitsCard data={data} />
        <GoalsCard data={data} />
      </div>
    </div>
  );
}

/** Phones: same cards stacked. Capture lives in the tab bar. */
export function PhoneDashboard({ data }: D) {
  return (
    <div className="flex flex-col gap-4 px-4 pt-5 pb-[calc(100px+env(safe-area-inset-bottom))]">
      <TodayHeader data={data} compact />
      <NextCard data={data} />
      <HabitsCard data={data} />
      <OverdueCard data={data} />
      <PlanCard data={data} />
      <GoalsCard data={data} limit={3} />
    </div>
  );
}
