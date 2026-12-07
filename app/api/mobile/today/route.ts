import { NextResponse } from "next/server";
import { loadDashboard } from "@/lib/dashboard";
import { mobileGuard } from "@/lib/mobile-api";

export const dynamic = "force-dynamic";

/** Everything the Today and Habits screens need, in one call. */
export async function GET(req: Request) {
  const denied = await mobileGuard(req);
  if (denied) return denied;
  const d = await loadDashboard();
  return NextResponse.json({
    name: d.name, greeting: d.greeting, today: d.today, todayLong: d.todayLong, nowMin: d.nowMin,
    overdue: d.overdue, todayTasks: d.todayTasks, tomorrowTasks: d.tomorrowTasks,
    week: d.week, habits: d.habits, habitsDoneToday: d.habitsDoneToday,
    habitsScheduledToday: d.habitsScheduledToday, topStreak: d.topStreak,
    goals: d.goals, agenda: d.agenda, tomorrowAgenda: d.tomorrowAgenda, calendar: d.calendar,
  });
}
