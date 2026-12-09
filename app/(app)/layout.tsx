import { Onboarding } from "@/components/onboarding";
import { ToastProvider } from "@/components/toast";
import { BottomTabs, IconRail, Sidebar } from "@/components/shell/nav";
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

export default async function AppLayout({ children }: { children: React.ReactNode }) {
  await requireSession();
  const name = displayName();
  const openTasks = await openTaskCount();

  return (
    <ToastProvider>
    <div className="flex min-h-dvh">
      <div className="shell-side"><Sidebar name={name} openTasks={openTasks} /></div>
      <div className="shell-rail"><IconRail name={name} /></div>
      <main className="min-w-0 flex-1">{children}</main>
      <div className="lay-phone"><BottomTabs /></div>
      <Onboarding />
    </div>
    </ToastProvider>
  );
}
