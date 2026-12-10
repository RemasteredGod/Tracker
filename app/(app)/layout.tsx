import { Onboarding } from "@/components/onboarding";
import { ToastProvider } from "@/components/toast";
import { BottomTabs, IconRail, Sidebar, type YearInfo } from "@/components/shell/nav";
import { displayName, requireSession } from "@/lib/auth";
import { appTimeZone, zoned } from "@/lib/dates";
import { db } from "@/lib/supabase";

async function openTaskCount(): Promise<number | null> {
  try {
    const today = zoned(new Date(), appTimeZone()).iso;
    const { count } = await db()
      .from("tasks")
      .select("id", { count: "exact", head: true })
      .is("parent_id", null)
      .neq("status", "done")
      .lte("due_date", today);
    return count ?? null;
  } catch {
    return null;
  }
}

/** Day of the year in the app time zone, for the year bar. */
function yearInfo(): YearInfo {
  const [y, m, d] = zoned(new Date(), appTimeZone()).iso.split("-").map(Number);
  const day = Math.round((Date.UTC(y, m - 1, d) - Date.UTC(y, 0, 1)) / 86_400_000) + 1;
  const total = (y % 4 === 0 && y % 100 !== 0) || y % 400 === 0 ? 366 : 365;
  return { year: y, day, total };
}

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const name = displayName();
  const openTasks = await openTaskCount();
  const year = yearInfo();

  return (
    <ToastProvider>
    <div className="flex min-h-dvh">
      <div className="shell-side"><Sidebar name={name} openTasks={openTasks} year={year} /></div>
      <div className="shell-rail"><IconRail name={name} year={year} /></div>
      <main className="min-w-0 flex-1">{children}</main>
      <div className="lay-phone"><BottomTabs /></div>
      <Onboarding />
    </div>
    </ToastProvider>
  );
}
