import { NextResponse } from "next/server";
import { loadDashboard } from "@/lib/dashboard";
import { mobileGuard } from "@/lib/mobile-api";
import { enterAs, ownerCtx, udb } from "@/lib/tenant";

/** True when the table has at least one row. */
async function hasRows(table: "tasks" | "goals" | "habits"): Promise<boolean> {
  const { count } = await udb().from(table).select("id", { count: "exact", head: true });
  return (count ?? 0) > 0;
}

export const dynamic = "force-dynamic";

/** Everything the Today and Habits screens need, in one call. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  enterAs(ownerCtx());
  const [d, hasTask, hasGoal, hasHabit] = await Promise.all([loadDashboard(), hasRows("tasks"), hasRows("goals"), hasRows("habits")]);
  return NextResponse.json({
    name: d.name, greeting: d.greeting, today: d.today, todayLong: d.todayLong, nowMin: d.nowMin,
    overdue: d.overdue, todayTasks: d.todayTasks, tomorrowTasks: d.tomorrowTasks,
    week: d.week, habits: d.habits, habitsDoneToday: d.habitsDoneToday,
    habitsScheduledToday: d.habitsScheduledToday, topStreak: d.topStreak,
    goals: d.goals, agenda: d.agenda, tomorrowAgenda: d.tomorrowAgenda, calendar: d.calendar,
    setup: { calendarLinked: Boolean(process.env.GOOGLE_CALENDAR_ICS_URL?.trim()), hasTask, hasGoal, hasHabit },
  });
}
