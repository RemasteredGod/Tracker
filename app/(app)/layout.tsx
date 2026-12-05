import { ToastProvider } from "@/components/toast";
import { BottomTabs, IconRail, Sidebar, TopBar } from "@/components/shell/nav";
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
      <div className="lay-wide"><Sidebar name={name} openTasks={openTasks} /></div>
      <div className="lay-vertical"><IconRail name={name} /></div>
      <div className="flex min-w-0 flex-1 flex-col">
        <div className="lay-tablet"><TopBar name={name} /></div>
        <main className="min-w-0 flex-1">{children}</main>
      </div>
      <div className="lay-phone"><BottomTabs /></div>
    </div>
    </ToastProvider>
  );
}
